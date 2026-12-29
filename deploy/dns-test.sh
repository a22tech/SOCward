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
echo restart >> "$tmp/restarts"
if [ -f "$tmp/fail-once" ]; then rm "$tmp/fail-once"; exit 1; fi' > "$tmp/mockdns"
cat > "$tmp/uci" <<'STUB'
#!/bin/sh
set -eu
mode=normal
case "$1" in -t|-P) mode=$1; stage=$2; shift 2;; esac
if [ "$1" = "-q" ]; then shift; fi
case "$1" in
 changes) echo "$PENDING";;
 get) case "$2" in
   *.address|*.socward_block) test -f "$tmp/${2##*.}" && cat "$tmp/${2##*.}";;
   *0\]) echo dnsmasq;;
   *) exit 1;;
 esac;;
 add_list|del_list)
  test "$stage" = "$tmp/lock"
  echo "$1 $2" >> "$stage/dhcp";;
 commit)
  test "$2" = dhcp
  # OpenWrt -P returns success without committing the staged changes.
  if [ "$mode" = -P ] || [ -f "$tmp/no-save" ]; then exit 0; fi
  test "$mode" = -t
  while read -r op item; do
   key=${item%%=*}
   case "$key" in
    'dhcp.@dnsmasq[0].address'|'dhcp.@dnsmasq[0].socward_block') ;;
    *) exit 1;;
   esac
   if [ "$op" = add_list ]; then
    echo "${item#*=}" > "$tmp/${key##*.}"
   else
    test "$(cat "$tmp/${key##*.}")" = "${item#*=}"
    rm "$tmp/${key##*.}"
   fi
  done < "$stage/dhcp"
  rm "$stage/dhcp";;
 *) exit 1;;
esac
STUB
chmod +x "$tmp/uci" "$tmp/jsonfilter" "$tmp/mockdns"
export DOMAIN=test.example.org PENDING=""
rpc(){ sh "$tmp/plugin" call "$1"; }
rpc block | grep -q '"added"'
test "$(cat "$tmp/address")" = /test.example.org/
test "$(cat "$tmp/socward_block")" = "$DOMAIN"
rpc block | grep -q '"existing"'
mv "$tmp/socward_block" "$tmp/marker"
rpc unblock | grep -q '"unmanaged"'
mv "$tmp/marker" "$tmp/socward_block"
touch "$tmp/no-save"
rpc unblock | grep -q '"conflict"'
rm "$tmp/no-save"
rpc unblock | grep -q '"removed"'
test ! -e "$tmp/address"
test ! -e "$tmp/socward_block"
touch "$tmp/no-save"
rpc block | grep -q '"conflict"'
rm "$tmp/no-save"
test "$(wc -l < "$tmp/restarts")" -eq 2
touch "$tmp/fail-once"
rpc block | grep -q '"reverted"'
test ! -e "$tmp/address"
test ! -e "$tmp/socward_block"
PENDING=dirty
rpc block | grep -q '"pending"'
DOMAIN='invalid/host'
if rpc block; then exit 1; fi
test "$(wc -l < "$tmp/restarts")" -eq 4
