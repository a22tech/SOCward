#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
[[ $(id -u) == 0 ]]
if ! command -v python3 >/dev/null; then
  apt-get update
  apt-get install -y --no-install-recommends python3 ca-certificates
fi
getent passwd socward >/dev/null
test "$(systemctl show socward -p User --value)" = socward
install -d -m 700 /etc/socward-lab /var/lib/socward-updater
install -m 755 lab.py /usr/local/sbin/socward-lab
if ! id socward-sensor >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin socward-sensor
fi
cd /etc/systemd/system
cat >socward-lab-init.service <<'UNIT'
[Unit]
Description=Prepare SOCward runtime
Before=socward-lab.path socward-sensor.service
[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/bin/install -d -o root -g socward -m 0751 /run/socward-lab
ExecStart=/usr/bin/install -d -o socward-sensor -g socward -m 2750 /run/socward-lab/sensor
ExecStart=/usr/bin/ln -sfn sensor/wazuh.json /run/socward-lab/wazuh.json
ExecStart=/bin/sh -c 'if test -s /etc/socward-lab/github; then touch /run/socward-lab/socward-enabled; else rm -f /run/socward-lab/socward-enabled; fi'
[Install]
WantedBy=multi-user.target
UNIT
cat >socward-lab.path <<'UNIT'
[Unit]
Description=Watch for a SOCward admin update request
Wants=socward-lab-init.service
After=socward-lab-init.service
[Path]
PathExists=/var/lib/socward/.lab-request
Unit=socward-lab.service
[Install]
WantedBy=multi-user.target
UNIT
cat >socward-lab.service <<'UNIT'
[Unit]
Description=Install verified SOCward binary
After=network-online.target socward-lab-init.service
StartLimitIntervalSec=60
StartLimitBurst=5
[Service]
Type=oneshot
Group=socward
UMask=0027
TimeoutStartSec=300
ExecStart=/usr/bin/python3 -I /usr/local/sbin/socward-lab update
UNIT
cat >socward-sensor.timer <<'UNIT'
[Unit]
Description=Read Wazuh agent status every minute
[Timer]
OnBootSec=15
OnUnitActiveSec=60
AccuracySec=5
[Install]
WantedBy=timers.target
UNIT
cat >socward-sensor.service <<'UNIT'
[Unit]
Description=Read Wazuh agent status

Wants=socward-lab-init.service
After=socward-lab-init.service network-online.target
[Service]
Type=oneshot
User=socward-sensor
LoadCredential=wazuh:/etc/socward-lab/wazuh
NoNewPrivileges=yes
UMask=0027
TimeoutStartSec=55
ExecStart=/usr/bin/python3 -I /usr/local/sbin/socward-lab poll
UNIT
if ! test -e /etc/socward-lab/wazuh; then install -m 600 /dev/null /etc/socward-lab/wazuh; fi
systemctl daemon-reload
systemctl enable --now socward-lab-init.service socward-lab.path socward-sensor.timer

