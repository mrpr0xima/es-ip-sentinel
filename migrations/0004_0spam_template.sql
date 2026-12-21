-- Optional MVP source. Provider and list remain disabled until the operator
-- confirms permitted query volume and validates the observed responses.
INSERT INTO providers(name,slug,description,website_url,documentation_url)
VALUES ('0spam','0spam','0spam main IP DNSBL.','https://0spam.org/','https://0spam.org/services');
INSERT INTO blocklists(provider_id,name,endpoint,target_type,description)
SELECT id,'Main DNSBL','bl.0spam.org','ipv4','Primary IPv4 blacklist. Confirm a suitable positive control before production monitoring.'
FROM providers WHERE slug='0spam';
INSERT INTO response_codes(blocklist_id,response_type,code,name,description,result_type,severity,notify)
SELECT b.id,'dns','NXDOMAIN','Not listed','No DNSBL listing returned.','not_listed','info',false
FROM blocklists b JOIN providers p ON p.id=b.provider_id WHERE p.slug='0spam';
INSERT INTO response_codes(blocklist_id,response_type,code,name,description,result_type,severity,notify)
SELECT b.id,'a','127.0.0.'||c.num,c.name,c.description,'listed','warning',true
FROM blocklists b JOIN providers p ON p.id=b.provider_id
CROSS JOIN (VALUES
    (1,'Spam','Spam trap reports.'),
    (2,'Removal request incomplete','Removal request lacked required information.'),
    (3,'Newsletter compliance','List or newsletter compliance issue.'),
    (4,'Configuration','Mail server configuration or protocol compliance issue.'),
    (5,'Repeated listing','Repeated listings after previous removals.'),
    (6,'Misrouted bounce','Mail bounce routing or protocol compliance issue.'),
    (7,'Relay','Relay reported as associated with spam.'),
    (8,'Backscatter','Bounces involving spoofed mail.'),
    (9,'Abuse','Fraud, abusive content or malware reports.')
) c(num,name,description)
WHERE p.slug='0spam';
-- Class C/network codes documented as 127.0.N.0, distinct from individual IP codes.
INSERT INTO response_codes(blocklist_id,response_type,code,name,description,result_type,severity,notify)
SELECT b.id,'a','127.0.'||c.num||'.0','Network: '||c.name,'Potential network-wide listing; verify the scope.','listed','warning',true
FROM blocklists b JOIN providers p ON p.id=b.provider_id
CROSS JOIN (VALUES (1,'Spam'),(2,'Removal incomplete'),(3,'Compliance'),(4,'Configuration'),
    (5,'Repeated listing'),(6,'Misrouted bounce'),(7,'Relay'),(8,'Backscatter'),(9,'Abuse')) c(num,name)
WHERE p.slug='0spam';
