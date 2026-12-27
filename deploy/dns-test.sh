#!/bin/sh
# Exercise the exact RPC logic against disposable stubs, never the system resolver.
set -eu
cd "$(dirname "$0")"
sh -n socward.dns
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export tmp
sed -e 's|^PATH=.*|PATH="$tmp:$PATH"|' -e 's|^L=.*|L="$tmp/lock"|' -e 's|/etc/init.d/dnsmasq|mockdns|g' socward.dns > "$tmp/plugin"
echo '#!/bin/sh
echo "$DOMAIN"' > "$tmp/jsonfilter"
echo '#!/bin/sh
exit 0' > "$tmp/mockdns"
cat > "$tmp/uci" <<'STUB'
#!/bin/sh
if [ "$1" = "-P" ]; then shift 2; fi
if [ "$1" = "-q" ]; then shift; fi
case "$1" in
 changes) echo "$PENDING";;
 get) case "$2" in
   *.address) echo "$RULES";;
   *.socward_block) echo "$OWNED";;
   *0\]) echo dnsmasq;;
   *) exit 1;;
 esac;;
 *) echo "$*" >> "$tmp/calls";;
esac
STUB
chmod +x "$tmp/uci" "$tmp/jsonfilter" "$tmp/mockdns"
export DOMAIN=test.example.org OWNED="" RULES="" PENDING=""
rpc(){ sh "$tmp/plugin" call "$1"; }
rpc block | grep -q '"added"'
grep -Fq 'add_list dhcp.@dnsmasq[0].address=/test.example.org/' "$tmp/calls"
RULES=/test.example.org/
rpc block | grep -q '"existing"'
rpc unblock | grep -q '"unmanaged"'
OWNED=$DOMAIN
rpc unblock | grep -q '"removed"'
PENDING=dirty
rpc block | grep -q '"pending"'
DOMAIN='invalid/host'
if rpc block; then exit 1; fi
test "$(grep -c '^commit dhcp' "$tmp/calls")" = 2
