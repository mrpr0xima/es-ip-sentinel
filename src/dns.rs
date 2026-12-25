use anyhow::{anyhow, bail, Result};
use hickory_resolver::{
    config::{NameServerConfigGroup, ResolverConfig, ResolverOpts},
    error::ResolveErrorKind,
    proto::op::ResponseCode,
    TokioAsyncResolver,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::FromRow;
use std::{collections::{BTreeSet, HashMap}, net::IpAddr, time::Duration};

#[derive(Clone, Debug, Serialize, Deserialize, FromRow)]
pub struct Rule {
    pub id: i64,
    pub response_type: String,
    pub code: String,
    pub name: String,
    pub description: String,
    pub result_type: String,
    pub severity: String,
    pub notify: bool,
}

#[derive(Clone, Debug, Serialize)]
pub struct Code {
    pub rule_id: Option<i64>,
    pub response_type: String,
    pub code: String,
    pub name: String,
    pub description: String,
    pub result_type: String,
    pub severity: String,
    pub notify: bool,
}

#[derive(Clone, Debug)]
pub enum DnsReply {
    Records(Vec<String>),
    NxDomain,
    NoData,
    Failure,
}

#[derive(Debug, Serialize)]
pub struct Outcome {
    pub result_type: String,
    pub codes: Vec<Code>,
    pub raw_response: Value,
    pub error_message: Option<String>,
}
impl Outcome {
    pub fn error(kind: &str, message: &str) -> Self {
        Self { result_type: kind.to_owned(), codes: vec![], raw_response: json!({}), error_message: Some(message.to_owned()) }
    }
    pub fn is_success(&self) -> bool {
        matches!(self.result_type.as_str(), "listed" | "not_listed")
    }
    pub fn should_retry(&self) -> bool {
        self.result_type == "transport_error"
    }
}

pub fn reverse_ip(ip: IpAddr) -> String {
    match ip {
        IpAddr::V4(v4) => v4.octets().iter().rev().map(u8::to_string).collect::<Vec<_>>().join("."),
        IpAddr::V6(v6) => {
            let hex = format!("{:032x}", u128::from(v6));
            hex.chars().rev().map(|c| c.to_string()).collect::<Vec<_>>().join(".")
        }
    }
}

fn valid_label(s: &str) -> bool {
    !s.is_empty() && s.len() <= 63 && s.as_bytes()[0].is_ascii_alphanumeric()
        && s.as_bytes()[s.len()-1].is_ascii_alphanumeric()
        && s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
}
pub fn valid_key(s: &str) -> bool {
    !s.is_empty() && s.len() <= 64 && s.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'_')
}

/// Supports a complete label placeholder, e.g. {dqs_key}.zen.dq.spamhaus.net.
/// Settings may not inject dots, delimiters, or full names.
pub fn resolve_zone(endpoint: &str, settings: &HashMap<String, Value>) -> Result<String> {
    let mut labels = Vec::new();
    for token in endpoint.trim().trim_end_matches('.').split('.') {
        let label = if let Some(key) = token.strip_prefix('{').and_then(|s| s.strip_suffix('}')) {
            if !valid_key(key) { bail!("Invalid provider setting placeholder"); }
            settings.get(key).and_then(Value::as_str).ok_or_else(|| anyhow!("Required provider setting is missing"))?
        } else { token };
        if !valid_label(label) { bail!("Invalid DNS zone label"); }
        labels.push(label.to_ascii_lowercase());
    }
    let zone = labels.join(".");
    if labels.len() < 2 || zone.len() > 253 { bail!("Invalid DNSBL zone"); }
    Ok(zone)
}
pub fn make_qname(ip: IpAddr, zone: &str) -> Result<String> {
    let name = format!("{}.{}.", reverse_ip(ip), zone);
    if name.len() > 254 { bail!("DNSBL query name exceeds DNS limits"); }
    Ok(name)
}
pub fn validate_endpoint(endpoint: &str) -> Result<()> {
    let mut placeholders = HashMap::new();
    for token in endpoint.trim().trim_end_matches('.').split('.') {
        if let Some(key) = token.strip_prefix('{').and_then(|s| s.strip_suffix('}')) {
            if !valid_key(key) { bail!("Invalid provider setting placeholder"); }
            placeholders.insert(key.to_owned(), json!("placeholder"));
        }
    }
    resolve_zone(endpoint, &placeholders)?;
    Ok(())
}

pub async fn lookup(resolver_addr: &str, name: &str, timeout_ms: i32) -> DnsReply {
    let timeout = Duration::from_millis(timeout_ms.max(500) as u64);
    let future = async {
        let addr = match tokio::net::lookup_host(resolver_addr).await {
            Ok(mut addresses) => match addresses.next() { Some(addr) => addr, None => return DnsReply::Failure },
            Err(_) => return DnsReply::Failure,
        };
        let config = ResolverConfig::from_parts(
            None, vec![],
            NameServerConfigGroup::from_ips_clear(&[addr.ip()], addr.port(), true)
        );
        let mut opts = ResolverOpts::default();
        opts.timeout = timeout;
        opts.attempts = 1;
        opts.cache_size = 0;
        opts.use_hosts_file = false;
        opts.try_tcp_on_error = true;
        let resolver = TokioAsyncResolver::tokio(config, opts);
        match resolver.ipv4_lookup(name).await {
            Ok(answer) => {
                let records = answer.iter().map(|a| a.to_string()).collect::<Vec<_>>();
                if records.is_empty() { DnsReply::NoData } else { DnsReply::Records(records) }
            }
            Err(e) => match e.kind() {
                ResolveErrorKind::NoRecordsFound { response_code: ResponseCode::NXDomain, .. } => DnsReply::NxDomain,
                ResolveErrorKind::NoRecordsFound { response_code: ResponseCode::NoError, .. } => DnsReply::NoData,
                _ => DnsReply::Failure,
            }
        }
    };
    tokio::time::timeout(timeout + Duration::from_millis(500), future).await.unwrap_or(DnsReply::Failure)
}

/// PTR lookup through the dedicated recursive Unbound, never through a public resolver.
pub async fn lookup_ptr(resolver_addr: &str, ip: IpAddr) -> Option<String> {
    let timeout=Duration::from_millis(2500);
    let future=async {
        let addr=tokio::net::lookup_host(resolver_addr).await.ok()?.next()?;
        let config=ResolverConfig::from_parts(None,vec![],
            NameServerConfigGroup::from_ips_clear(&[addr.ip()],addr.port(),true));
        let mut opts=ResolverOpts::default();
        opts.timeout=timeout;
        opts.attempts=1;
        opts.cache_size=0;
        opts.use_hosts_file=false;
        opts.try_tcp_on_error=true;
        let resolver=TokioAsyncResolver::tokio(config,opts);
        let answer=resolver.reverse_lookup(ip).await.ok()?;
        // Deterministic selection if the provider publishes multiple PTR names.
        answer.iter().map(|p| p.to_string().trim_end_matches('.').to_ascii_lowercase())
            .filter(|name| name.len()<=253 && name.split('.').all(valid_label))
            .min()
    };
    tokio::time::timeout(timeout+Duration::from_millis(500),future).await.ok().flatten()
}

pub fn interpret(reply: DnsReply, rules: &[Rule]) -> Outcome {
    let (kind, codes): (&str, Vec<String>) = match reply {
        DnsReply::Records(records) => ("a", records.into_iter().collect::<BTreeSet<_>>().into_iter().collect()),
        DnsReply::NxDomain => ("dns", vec!["NXDOMAIN".into()]),
        DnsReply::NoData => ("dns", vec!["NODATA".into()]),
        DnsReply::Failure => return Outcome::error("transport_error", "DNS query failed (timeout, resolver unavailable or DNS error)"),
    };
    let mut matched = Vec::new();
    for code in &codes {
        if let Some(rule) = rules.iter().find(|r| r.response_type == kind && &r.code == code) {
            matched.push(Code { rule_id: Some(rule.id), response_type: kind.into(), code: code.clone(),
                name: rule.name.clone(), description: rule.description.clone(), result_type: rule.result_type.clone(),
                severity: rule.severity.clone(), notify: rule.notify });
        } else {
            matched.push(Code { rule_id: None, response_type: kind.into(), code: code.clone(),
                name: "Unrecognized response".into(), description: "No enabled interpretation rule configured.".into(),
                result_type: "unknown".into(), severity: "warning".into(), notify: true });
        }
    }
    // Any unknown/error invalidates a reputation conclusion, even in a mixed response.
    let result = if matched.iter().any(|c| c.result_type == "provider_error") { "provider_error" }
        else if matched.iter().any(|c| c.result_type == "unknown") || matched.is_empty() { "unknown" }
        else if matched.iter().any(|c| c.result_type == "listed") && matched.iter().any(|c| c.result_type == "not_listed") { "unknown" }
        else if matched.iter().any(|c| c.result_type == "listed") { "listed" }
        else if matched.iter().all(|c| c.result_type == "not_listed") { "not_listed" }
        else { "unknown" };
    let error_message = match result {
        "unknown" => Some("Unknown or contradictory DNSBL response; reputation was not updated.".into()),
        "provider_error" => Some("Provider returned an error code; reputation was not updated.".into()),
        _ => None,
    };
    Outcome { result_type: result.into(), codes: matched, raw_response: json!({"type":kind,"codes":codes}), error_message }
}

pub async fn positive_test(resolver: &str, zone: &str, options: &Value, timeout_ms: i32) -> Result<Option<bool>> {
    let Some(test_ip) = options.get("test_positive_ip").and_then(Value::as_str) else { return Ok(None); };
    let ip: IpAddr = test_ip.parse().map_err(|_| anyhow!("Invalid test_positive_ip"))?;
    let expected = options.get("test_expected_codes").and_then(Value::as_array)
        .ok_or_else(|| anyhow!("test_expected_codes must be an array"))?;
    if expected.is_empty() || expected.iter().any(|v| v.as_str().and_then(|x| x.parse::<std::net::Ipv4Addr>().ok()).is_none()) {
        bail!("test_expected_codes must contain valid IPv4 response codes");
    }
    let qname = make_qname(ip, zone)?;
    match lookup(resolver, &qname, timeout_ms).await {
        DnsReply::Records(records) => Ok(Some(expected.iter().all(|e| records.iter().any(|r| Some(r.as_str()) == e.as_str()))
          && records.iter().all(|r| !r.starts_with("127.255.255.")))),
        _ => Ok(Some(false)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn rule(kind: &str, code: &str, result: &str) -> Rule {
        Rule { id:1, response_type:kind.into(), code:code.into(), name:code.into(), description:"".into(),
            result_type:result.into(), severity:"warning".into(), notify:true }
    }
    #[test] fn v4() { assert_eq!(reverse_ip("192.0.2.15".parse().unwrap()), "15.2.0.192"); }
    #[test] fn v6() { let result=reverse_ip("2001:db8::1".parse().unwrap()); assert_eq!(result.split('.').count(),32); assert!(result.starts_with("1.0.0.")); assert!(result.ends_with("8.b.d.0.1.0.0.2")); }
    #[test] fn placeholder() {
        let settings=HashMap::from([("dqs_key".into(),json!("abc123"))]);
        assert_eq!(resolve_zone("{dqs_key}.zen.dq.spamhaus.net",&settings).unwrap(),"abc123.zen.dq.spamhaus.net");
        assert!(resolve_zone("{missing}.example.net",&settings).is_err());
        assert!(resolve_zone("x..example.net",&settings).is_err());
        assert!(resolve_zone("{dqs_key}.example.net",&HashMap::from([("dqs_key".into(),json!("a.b"))])).is_err());
    }
    #[test] fn multiple_listings() {
        let result=interpret(DnsReply::Records(vec!["127.0.0.2".into(),"127.0.0.4".into(),"127.0.0.2".into()]),
            &[rule("a","127.0.0.2","listed"),rule("a","127.0.0.4","listed")]);
        assert_eq!(result.result_type,"listed"); assert_eq!(result.codes.len(),2);
    }
    #[test] fn provider_error_overrides_listing() {
        let result=interpret(DnsReply::Records(vec!["127.0.0.2".into(),"127.255.255.254".into()]),
            &[rule("a","127.0.0.2","listed"),rule("a","127.255.255.254","provider_error")]);
        assert_eq!(result.result_type,"provider_error");
    }
    #[test] fn unknown_and_transport_never_clean() {
        assert_eq!(interpret(DnsReply::Records(vec!["127.1.2.3".into()]),&[]).result_type,"unknown");
        assert_eq!(interpret(DnsReply::Failure,&[]).result_type,"transport_error");
        assert_eq!(interpret(DnsReply::NoData,&[]).result_type,"unknown");
        assert_eq!(interpret(DnsReply::NxDomain,&[]).result_type,"unknown");
        assert_eq!(interpret(DnsReply::NxDomain,&[rule("dns","NXDOMAIN","not_listed")]).result_type,"not_listed");
    }
}
