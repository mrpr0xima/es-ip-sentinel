-- Disabled by default: enable only after checking eligibility and DNS access.
INSERT INTO providers (name,slug,description,website_url,documentation_url,terms_url)
VALUES ('Spamhaus','spamhaus','ZEN and DQS templates (disabled until configured).',
        'https://www.spamhaus.org/',
        'https://docs.spamhaus.com/datasets/',
        'https://www.spamhaus.org/blocklists/dnsbl-fair-use-policy/');
INSERT INTO blocklists (provider_id,name,endpoint,description,settings)
SELECT id,'ZEN public','zen.spamhaus.org','Public mirror: subject to fair-use terms.',
       '{"test_positive_ip":"127.0.0.2","test_expected_codes":["127.0.0.2","127.0.0.4","127.0.0.10"]}'::jsonb
FROM providers WHERE slug='spamhaus';
INSERT INTO blocklists (provider_id,name,endpoint,description,settings)
SELECT id,'ZEN DQS','{dqs_key}.zen.dq.spamhaus.net','Authorized DQS account required. Set dqs_key in provider settings.',
       '{"test_positive_ip":"127.0.0.2","test_expected_codes":["127.0.0.2","127.0.0.4","127.0.0.10"]}'::jsonb
FROM providers WHERE slug='spamhaus';
INSERT INTO response_codes (blocklist_id,response_type,code,name,description,result_type,severity,notify)
SELECT b.id, c.kind, c.code, c.name, c.description, c.result_type, c.severity, c.notify
FROM blocklists b JOIN providers p ON p.id=b.provider_id
CROSS JOIN (VALUES
    ('dns','NXDOMAIN','Not listed','No DNSBL listing returned.','not_listed','info',false),
    ('a','127.0.0.2','SBL','Spamhaus Blocklist.','listed','critical',true),
    ('a','127.0.0.3','CSS','Spamhaus CSS.','listed','critical',true),
    ('a','127.0.0.4','XBL','Exploits Blocklist.','listed','critical',true),
    ('a','127.0.0.9','DROP','Dont Route Or Peer.','listed','critical',true),
    ('a','127.0.0.10','PBL','Policy Blocklist.','listed','warning',true),
    ('a','127.0.0.11','PBL','Policy Blocklist.','listed','warning',true),
    ('a','127.0.0.30','BCL','Botnet Controller List.','listed','critical',true),
    ('a','127.255.255.250','DQS disabled','DQS key disabled.','provider_error','warning',true),
    ('a','127.255.255.251','DQS key error','DQS key error.','provider_error','warning',true),
    ('a','127.255.255.252','Invalid zone','Incorrect DNSBL name.','provider_error','warning',true),
    ('a','127.255.255.254','Resolver blocked','Resolver or rDNS not accepted.','provider_error','warning',true),
    ('a','127.255.255.255','Query limit','Query volume limit reached.','provider_error','warning',true)
) AS c(kind,code,name,description,result_type,severity,notify)
WHERE p.slug='spamhaus';
