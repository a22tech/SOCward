# Optional OpenWrt DNS actions

Disabled by default. Existing collectors keep their read-only credentials. This feature changes DNS for all clients using a single dnsmasq instance. A restart can briefly interrupt resolution. Use a test router first. Keep a separate router backup and console access. Avoid concurrent edits in LuCI or UCI.

## Router preparation

Review [socward.dns](socward.dns) from the same commit as the application. It needs rpcd, jsonfilter, UCI, dnsmasq and HTTPS /ubus. Transfer the reviewed script to /tmp/socward.dns on OpenWrt. Verify the SHA256 against your source copy. Confirm there is only one dnsmasq instance, no uncommitted DHCP edits and no existing socward-dns login. Keep the web port restricted to your management network.

Run once in an interactive root shell on the router. This creates a separate account whose only custom write permissions are the two plugin methods. Use a unique random password and store it privately. Use a separate terminal for the application setup.

~~~sh
(
set -e
test -s /tmp/socward.dns
test ! -e /usr/libexec/rpcd/socward.dns
test ! -e /usr/share/rpcd/acl.d/socward-dns.json
test -z "$(uci changes rpcd)"
test -z "$(uci changes dhcp)"
if uci show rpcd | grep -q "username='socward-dns'"; then exit 1; fi
sh -n /tmp/socward.dns
printf 'New DNS-only password: '
read -rs pw
echo
test "${#pw}" -ge 20
hash=$(uhttpd -m "$pw")
unset pw
test -n "$hash"
mkdir -p /usr/libexec/rpcd
cp /tmp/socward.dns /usr/libexec/rpcd/socward.dns
chmod 755 /usr/libexec/rpcd/socward.dns
cat > /usr/share/rpcd/acl.d/socward-dns.json <<'ACL'
{"socward-dns":{"description":"SOCward DNS entries only","write":{"ubus":{"socward.dns":["block","unblock"]}}}}
ACL
id=$(uci add rpcd login)
uci set "rpcd.$id.username=socward-dns"
uci set "rpcd.$id.password=$hash"
uci add_list "rpcd.$id.write=socward-dns"
uci commit rpcd
/etc/init.d/rpcd restart
sleep 2
ubus -v list socward.dns
)
~~~

Check both methods are present. Verify the HTTPS certificate SHA-256 fingerprint independently on the router. For example, with OpenSSL use **openssl x509 -in /etc/uhttpd.crt -noout -fingerprint -sha256** on the active PEM certificate. Adjust the path or use -inform DER for a DER certificate. Use a trusted local copy if OpenSSL is unavailable. Certificate renewal requires a new pin.

## Updating an existing router helper

Updating the SOCward server leaves the separately installed OpenWrt helper in place. Older helpers used `uci -P`, which silently skipped the commit. The corrected helper uses `uci -t` and reads back both the address rule and SOCward ownership marker before restarting dnsmasq. A mismatch returns `conflict`. Inspect the router before retrying.

After verifying the new copy in /tmp/socward.dns as above, wait for any active request to finish and run these commands on OpenWrt. Keep the existing login, ACL, certificate and server configuration.

~~~sh
(
set -e
p=/usr/libexec/rpcd/socward.dns
test -x "$p"
test ! -e /tmp/socward-dns.lock
sh -n /tmp/socward.dns
backup=$(mktemp -d)
cp -p "$p" "$backup/original"
echo "Temporary backup in $backup/original"
cp /tmp/socward.dns "$p.new"
chmod 755 "$p.new"
mv "$p.new" "$p"
ubus -v list socward.dns
)
~~~

The method names are unchanged. Verify with a new request as described below. An older log entry will keep its original outcome.

## SOCward container

Run as root. The address must be the private router IPv4 address. The service uses HTTPS port 443, checks the exact pinned leaf certificate and validity dates, and refuses redirects. Protect this file and backups as sensitive credentials.

~~~sh
python3 -I - <<'PY'
import os, json, grp, getpass, ipaddress, re, sys
sys.stdin = open('/dev/tty')  # The heredoc supplies the script. Read prompts from the terminal.
router=str(ipaddress.IPv4Address(input("Router IPv4: ").strip()))
pin=input("Verified SHA256 fingerprint: ").replace(":","").strip().lower()
pw=getpass.getpass("DNS-only password: ")
if not re.fullmatch("[a-f0-9]{64}",pin) or not pw:
    raise SystemExit("Check fingerprint and password")
fd=os.open("/etc/rackward/dns-action.json",os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
with os.fdopen(fd,"w") as f:
    json.dump(dict(Router=router,User="socward-dns",Password=pw,Pin=pin),f)
    f.flush()
    os.fchown(fd,0,grp.getgrnam("rackward").gr_gid)
    os.fchmod(fd,0o640)
PY
~~~

## Use DNS controls

Sign in with a password and open **Security → DNS controls** or a live investigation. Choose Block or Unblock, check the exact hostname and scope, and retype it. If the panel says Disabled, check that the service can read the configuration file above.

SOCward accepts a matching browser origin over HTTPS, or over HTTP from a nearby client using the same network check as initial setup. For example, open `http://<server-ip>:8080/` on a trusted management LAN. HTTP leaves browser traffic and session cookies unencrypted. Keep the port private and use HTTPS or a loopback SSH tunnel on untrusted networks. If you use a proxy, restrict access there and pass the actual client address in X-Forwarded-For. The browser connection is separate from the pinned HTTPS connection to OpenWrt.

Never assume a parent domain should be blocked. Only users with the administrator session should have access. The router account can disrupt DNS and must be restricted independently. Treat its credentials as privileged.

## Verify and undo

Use an unimportant test hostname that you control. Compare the configured resolver's A and AAAA responses before and after the operation. Check the exact hostname and a child name. A successful configuration change does not prove a client used that resolver. Cached answers, established connections and alternate resolvers can bypass the block.

**Security → DNS controls → Unblock** removes a matching address entry only if its socward_block marker exists. Leave manually managed rules outside this mechanism. If changing a managed rule manually, remove its ownership marker as well. If a timeout or unknown outcome occurs, inspect UCI and DNS before retrying. Check for pending edits and compare the prior masked version in Configs. The action log keeps the newest 500 requests, including unknown outcomes. It is local and mutable. Move dns-action.json out of the service directory to disable new requests, then revoke the dedicated router login. Existing rules remain until explicitly removed.
