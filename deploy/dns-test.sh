#!/bin/sh
# Exercise the exact RPC logic against disposable stubs, never the system resolver.
set -eu
cd "$(dirname "$0")"
sh -n socward.dns
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export tmp
sed -e 's|^PATH=.*|PATH="$tmp:$PATH"|' -e 's|/tmp/socward-uci|$tmp/socward-uci|g' -e 's|/var/lock/socward-dns.lock|$tmp/guard|g' -e 's|/etc/init.d/dnsmasq|mockdns|g' socward.dns > "$tmp/plugin"
echo '#!/bin/sh
echo "$DOMAIN"' > "$tmp/jsonfilter"
cat > "$tmp/mockdns" <<'STUB'
#!/bin/sh
case "$1" in
 running) test ! -f "$tmp/stopped";;
 reload)
  echo reload >> "$tmp/reloads"
  if [ -f "$tmp/fail-once" ]; then rm "$tmp/fail-once"; exit 1; fi
  if [ -f "$tmp/break-probe" ]; then
   rm "$tmp/break-probe"
   touch "$tmp/unready"
  else
   rm -f "$tmp/unready"
  fi
  test ! -f "$tmp/fail-all";;
 *) echo "$1" >> "$tmp/forbidden"; exit 1;;
esac
STUB
cat > "$tmp/nslookup" <<'STUB'
#!/bin/sh
test "$*" = "-type=A -retry=1 -timeout=1 localhost. 127.0.0.1" || exit 1
test ! -f "$tmp/unready" || exit 1
printf 'Name:\tlocalhost\nAddress: 127.0.0.1\n'
STUB
printf '#!/bin/sh\nexit 0\n' > "$tmp/sleep"
chmod +x "$tmp/nslookup" "$tmp/sleep"
cat > "$tmp/uci" <<'STUB'
#!/bin/sh
set -eu
mode=normal
case "$1" in -t|-P) mode=$1; stage=$2; shift 2;; esac
if [ "$1" = "-q" ]; then shift; fi
case "$1" in
 changes) echo "$PENDING";;
 show) cat "$tmp/address" "$tmp/socward_block" 2>/dev/null || true;;
 get) case "$2" in
   *.address|*.socward_block) test -f "$tmp/${2##*.}" && cat "$tmp/${2##*.}";;
   *0\]) echo dnsmasq;;
   *) exit 1;;
 esac;;
 add_list|del_list)
  case "$stage" in "$tmp"/socward-uci.*) ;; *) exit 1;; esac
  if [ -f "$tmp/kill-once" ]; then
   rm "$tmp/kill-once"
   echo interrupted > "$stage/dhcp"
   kill -9 "$PPID"
   exit 1
  fi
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
# No writes while stopped, without a DNS answer or under an active lock.
touch "$tmp/stopped"
rpc block | grep -q '"unavailable"'
rm "$tmp/stopped"
touch "$tmp/unready"
rpc block | grep -q '"unavailable"'
rm "$tmp/unready"
(
 exec 8>"$tmp/guard"
 flock -n 8
 rpc block | grep -q '"busy"'
)
test ! -e "$tmp/address"
test ! -e "$tmp/reloads"
# SIGKILL prevents the EXIT trap. The next operation must acquire a new lock
# and must never commit the abandoned stage.
touch "$tmp/kill-once"
if rpc block; then exit 1; fi
test ! -e "$tmp/kill-once"
test ! -e "$tmp/address"
rpc block | grep -q '"added_ready"'
test "$(cat "$tmp/address")" = /test.example.org/
test "$(cat "$tmp/socward_block")" = "$DOMAIN"
rpc block | grep -q '"existing"'
mv "$tmp/socward_block" "$tmp/marker"
rpc unblock | grep -q '"unmanaged"'
mv "$tmp/marker" "$tmp/socward_block"
touch "$tmp/no-save"
rpc unblock | grep -q '"conflict"'
rm "$tmp/no-save"
rpc unblock | grep -q '"removed_ready"'
test ! -e "$tmp/address"
test ! -e "$tmp/socward_block"
touch "$tmp/no-save"
rpc block | grep -q '"conflict"'
rm "$tmp/no-save"
test "$(wc -l < "$tmp/reloads")" -eq 2
touch "$tmp/fail-once"
rpc block | grep -q '"reverted"'
test ! -e "$tmp/address"
test ! -e "$tmp/socward_block"
PENDING=dirty
rpc block | grep -q '"pending"'
DOMAIN='invalid/host'
if rpc block; then exit 1; fi
test "$(wc -l < "$tmp/reloads")" -eq 4
DOMAIN=test.example.org
PENDING=""
touch "$tmp/break-probe"
rpc block | grep -q '"reverted"'
test ! -e "$tmp/address"
test ! -e "$tmp/socward_block"
rpc block | grep -q '"added_ready"'
touch "$tmp/fail-once"
rpc unblock | grep -q '"reverted"'
test "$(cat "$tmp/address")" = /test.example.org/
test "$(cat "$tmp/socward_block")" = "$DOMAIN"
touch "$tmp/fail-all"
rpc unblock | grep -q '"recovery_failed"'
test ! -e "$tmp/forbidden"
