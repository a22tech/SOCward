# Pi-hole v6 in SOCward

Add a Pi-hole source under Integrations with the server base URL, a trusted TLS certificate and an app password. A Home widget alone does not provide query history. Permit only SOCward to reach the HTTPS API across VLANs. Use an authenticated SOCward session.

## Investigate

Open Security → DNS controls. Select a resolver and search by exact domain, client IP or both. The overview uses Pi-hole's summary window. Filters apply to the query log. Windows above 24 hours read Pi-hole's disk database and depend on its privacy and retention settings. Results are paged in batches of 100. New traffic can move page boundaries. Charts and client counts describe the current page. A separate two-second check requests the local pi.hole A record on port 53 for sources with a private IP literal. A proxy or custom local name can make the check inconclusive. The displayed API fetch time measures the HTTP requests.

Open a device address or a Suricata DNS/TLS alert to prefill a search. A match needs the same source IP, exact query name or SNI and a timestamp within five minutes. Check DHCP ownership and NAT before attribution. No match in the sampled alerts does not exclude other activity. Query logs are fetched on demand and are not copied into inventory. Treat the browser history, request URLs and any proxy logs as sensitive.

## Optional exact deny actions

OpenWrt controls are independent. Pi-hole writes are disabled unless an administrator provisions /etc/socward/pihole-action.json. Keep it root-owned, readable by the service account only besides root, outside the web root and source tree. Use a separate app password authorized to manage domains. Do not disable TLS validation.

```json
{"Source":"my-resolver","URL":"https://192.0.2.1","Password":"REPLACE","CAFile":"/etc/socward/resolver-ca.pem"}
```

Replace the example URL with the source's exact HTTPS base URL using a private IP covered by the certificate. No trailing slash. Omit CAFile for system trust. Remove the file to disable writes. Confirm the full domain. Changes affect only exact deny entries for group 0. No automatic changes are made to OpenWrt. SOCward checks the rule again after applying it. It refuses to delete entries without a matching ownership marker and default settings. Avoid concurrent edits from another console.

Inspect the same domain and client after a lookup. Check the returned decision and time after the last confirmed action. An empty log cannot verify filtering. Caches, other rules and client groups can alter outcomes. No test requests are sent to suspect domains.

The last 500 Pi-hole actions and active ownership markers are stored in /var/lib/socward/pihole-history.json. Protect this file in backups. Without ownership data, remove old rules manually in Pi-hole after verifying them.

## DNS detections

Open Security → Detections and choose an enabled Pi-hole v6 source. Opening the view or selecting Run again requests up to 1,000 queries in one fixed 24-hour window. Processing runs in the browser. There is no background notification service or automatic blocking for these findings.

The rules examine the last hour. The preceding 23 hours in the sample are the comparison period for newly observed names. Pi-hole retention, privacy settings and active traffic can affect coverage. The view reports the sample size. If the read is truncated, the returned count differs from the total, duplicate IDs or invalid records were removed or there are no earlier records, the new-domain rule skips evaluation. Missing findings do not rule out suspicious activity.

- Periodic DNS looks for at least 10 separate seconds of activity for the same client and domain. At least 85% of intervals must fall within 10% of the median, which must be between 10 and 900 seconds. Scheduled updates can produce this pattern.
- Retries use the most recent confirmed SOCward exact block or removal in the available Pi-hole audit log. A repeated query is not proof of a connection.
- Suricata correlation requires a matching source IP and exact DNS name or TLS SNI within five minutes. Shared domain findings indicate multiple clients looked up a name correlated with at least one alert.
- Volume and NXDOMAIN checks use rolling five-minute windows per client. The NXDOMAIN rule excludes recognized Pi-hole blocks and special-domain responses.

Use Rules to change thresholds, disable individual rules or exclude an exact name or IP. Preferences are stored per signed-in user and browser origin across sources. Sessions without a username use temporary rules. Earlier shared preferences are ignored. Reapply your exclusions after upgrading. They do not change Pi-hole. Select Reset defaults and Apply rules to restore the initial configuration.

### Understanding coverage

The on-demand sample is bounded. A busy resolver may return less than one hour of activity. Each enabled rule then describes only the observed rows. Newly observed names require an untruncated response and at least one earlier query. A complete response only describes what Pi-hole retained and exposed. Query IDs are used to reject duplicate deliveries where present. Without IDs, identical lookups remain separate because clients can repeat them legitimately. Confirm unusual results against the resolver before taking action.
