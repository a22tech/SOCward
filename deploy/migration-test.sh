#!/bin/bash
# Test only in the throwaway build stage, without systemd or host mounts.
set -euo pipefail
[[ ${SOCWARD_BUILD_TEST:-} == disposable && -e /out/socward && ! -e /run/systemd/system && ! -e /etc/rackward && ! -e /etc/socward && ! -e /var/lib/rackward && ! -e /var/lib/socward ]]
work=$(mktemp -d)
export PATH="$work:$PATH"
mkdir -p /etc/systemd/system /etc/rackward /var/lib/rackward
cat >"$work/systemctl" <<'STUB'
#!/bin/bash
case "$1" in
is-active|is-enabled) test -f "/tmp/${!#}.on";;
stop|disable) rm -f "/tmp/${!#}.on";;
enable|start|restart) touch "/tmp/${!#}.on";;
esac
STUB
chmod +x "$work/systemctl"
touch /tmp/rackward.service.on /etc/systemd/system/rackward.service
cp /out/socward /usr/local/bin/rackward
printf 'storage:\n  path: /var/lib/rackward/rackward.db\n' >/etc/rackward/config.yaml
echo RACKWARD_SERVER_LISTEN=127.0.0.1:8080 >/etc/rackward/rackward.env
for f in secret.key rackward.db rackward.db-wal rackward.db-shm soc-ids.key; do echo "$f" >"/var/lib/rackward/$f"; done
echo receiver >/etc/rackward/soc-ids.key
# A conflict cannot stop the original service.
mkdir /etc/socward
if bash deploy/install.sh --binary /out/socward; then exit 1; fi
test -e /tmp/rackward.service.on
rmdir /etc/socward
# Failed validation must recover the previous service without merging data.
echo 'invalid: [' >>/etc/rackward/config.yaml
if bash deploy/install.sh --binary /out/socward; then exit 1; fi
test -e /tmp/rackward.service.on
test ! -e /var/lib/socward
test ! -e /etc/socward
sed -i '$d' /etc/rackward/config.yaml
# Exercise the exact copy, path rewrite and owner transition with a fixture.
(
  set -e
  START=1 BINARY=/out/socward CONFIG_SRC='' ENV_SRC='' PASSWORD='' ALLOW_UPGRADES=''
  BIN=/usr/local/bin/socward ETC=/etc/socward DATA=/var/lib/socward UNIT=/etc/systemd/system/socward.service
  DROPIN_DIR=$UNIT.d HELPER=/usr/local/lib/socward/install.sh UP_PATH=/etc/systemd/system/socward-upgrade.path UP_SERVICE=/etc/systemd/system/socward-upgrade.service
  TMP=$(mktemp -d)
  die() { echo "$*"; exit 1; }
  say() { echo "$*"; }
  warn() { echo "$*"; }
  source deploy/migrate.sh
  migrate_legacy
  test ! -e /tmp/rackward.service.on
  for ext in '' -wal -shm; do cmp /var/lib/rackward/rackward.db"$ext" "$DATA/socward.db$ext"; done
  cmp "$DATA/secret.key" /var/lib/rackward/secret.key
  cmp "$ETC/socward.env" /etc/rackward/rackward.env
  cmp "$ETC/soc-ids.key" /etc/rackward/soc-ids.key
  test "$(stat -c %U "$DATA/socward.db")" = socward
  grep -Fq /var/lib/socward/socward.db "$ETC/config.yaml"
  test -s "$BACKUP/legacy.tar"
)
