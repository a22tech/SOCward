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
