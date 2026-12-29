# Install and update SOCward

SOCward v3.1.2 runs on **Linux amd64 with systemd**, including a Debian container on Proxmox VE. GitHub Actions publishes one package with the executable, matching source, checksums and notices. The service and paths still use `rackward` so existing installations keep their data.

[Deploy with AI](#deploy-with-ai) · [Get the package](#get-the-package) · [Linux](#fresh-installation) · [Proxmox](#new-proxmox-container) · [First login](#first-login) · [Updating](#updating) · [Recovery](#recovery) · [Source build](#build-from-source) · [Lab.6 migration](#moving-from-rackward-lab6)

## Deploy with AI

Paste this into Codex or a similar assistant. Give it access only to the intended target. Review the proposed changes before allowing privileged commands.

```text
Deploy SOCward from https://github.com/a22tech/SOCward using LAB.md.
Ask which host to use and whether this is a fresh Linux install, a new
Proxmox LXC or an upgrade. Inspect only the agreed target. Check amd64,
systemd, disk, port 8080 and any existing rackward service and data.
For a new LXC, confirm the free ID, storage, network and resource limits.

Show me the plan and recovery steps before making changes. Use the latest
successful main push of lab.yml from a22tech/SOCward. Report the run ID,
commit and version. Verify the package, checksums and matching source.
Read the install scripts before running them. Stop on any mismatch.
Back up an existing install before upgrading. Keep access private.
Do not change other guests, firewall rules or DNS. Never request secrets
in chat. Let me enter credentials locally and create the first admin.

After approval, install with --binary, verify the version, service and
/healthz database status. Give me the private URL, changes, backup location
and rollback steps. If you have no host access, give me commands instead.
```

## Choose your path

| Your environment | Start here |
| --- | --- |
| New Debian or Ubuntu host, VM or existing empty LXC | [Verify the package](#get-the-package), then [install inside that system](#fresh-installation). |
| Proxmox host, new guest | [Verify the package](#get-the-package) on the host, then [create one LXC](#new-proxmox-container). |
| Existing SOCward install | [Back up and update in place](#updating). An existing helper can fetch the build for you. |
| Rackward lab.6 | Use the [migration steps](#moving-from-rackward-lab6) inside the current guest. |
| Developer checkout | [Build the executable](#build-from-source) with Docker Buildx. |

This project distributes **GitHub Actions artifacts**. There is no official SOCward v3.1.2 GHCR runtime image, Compose stack, arm64 package or GitHub Releases installer in this workflow. The upstream Rackward commands install a different product. Avoid the old lab bootstrap scripts, which assume a specific lab.

## Get the package

### 1. Find a trusted run

Open [SOCward Linux amd64](https://github.com/a22tech/SOCward/actions/workflows/lab.yml). Choose a successful **push** to **main** in **a22tech/SOCward**. Check the commit against the version you intend to run. Record its full 40-character SHA and run ID. Review branches and pull requests are for testing. The workflow retains artifacts for up to 90 days.

Use a clean working directory on a trusted Linux machine. If downloading elsewhere, transfer the package and matching source together. Keep the GitHub login on the download machine. The following commands assume Bash. On Debian or Ubuntu, install any missing tools, using root in place of `sudo` where appropriate.

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl unzip tar coreutils
uname -m
umask 077
WORK=$(mktemp -d)
cd "$WORK"
pwd
```

Expect `x86_64` on the target. Pick **one** download method.

**Browser** — Sign in to GitHub and download the **socward-linux-amd64** artifact from the selected run. Copy the ZIP to the working directory. If the run shows an artifact digest, compare it with the ZIP checksum before unpacking.

```bash
sha256sum socward-linux-amd64.zip
unzip socward-linux-amd64.zip
read -r -p "Full commit SHA from the selected run: " EXPECTED
```

**GitHub CLI** — With an authenticated `gh` account that can read Actions, list recent successful builds. Choose the run you reviewed. The CLI extracts the ZIP for you.

```bash
REPO=a22tech/SOCward
gh auth status
gh run list --repo "$REPO" --workflow lab.yml --branch main --event push \
  --status success --limit 5 --json databaseId,headSha,displayTitle
read -r -p "Reviewed run ID: " RUN
EXPECTED=''
if [[ "$RUN" =~ ^[0-9]+$ ]]; then
  EXPECTED=$(gh run list --repo "$REPO" --workflow lab.yml --branch main \
  --event push --status success --limit 100 --json databaseId,headSha \
  --jq ".[] | select(.databaseId == $RUN) | .headSha")
fi
if [[ "$EXPECTED" =~ ^[0-9a-f]{40}$ ]]; then
  gh run download "$RUN" --repo "$REPO" -n socward-linux-amd64 -D .
else
  echo "Stop. No matching successful main push in the last 100 builds."
fi
```

### 2. Verify and extract

Stay in the same shell and working directory. The outer ZIP digest and the checksums inside the package cover different files. The inner manifest detects damage. Trust in the build comes from selecting the correct repository, workflow and commit.

```bash
(
  set -eu
  [[ "$EXPECTED" =~ ^[0-9a-f]{40}$ ]]
  tar -xzf socward-linux-amd64.tar.gz
  test "$(cat COMMIT)" = "$EXPECTED"
  sha256sum --check SHA256SUMS
  tar -xzf source.tar.gz
  test -f socward/deploy/install.sh
  test -f socward/deploy/proxmox-lxc.sh
  cat socward/VERSION
  chmod 0755 rackward
  ./rackward version
  echo "Verified build $EXPECTED"
)
```

**Stop unless you see the verified build line**, all six files report OK and the version is the one you selected. For v3.1.2 expect `SOCward v3.1.2` and database schema 64. Read the matching scripts before running them as root. The remaining package examples assume you are in the directory containing `rackward` and `socward/`.

## Fresh installation

Run these commands **inside** the intended Linux host, VM or existing empty container. Check that systemd is running and TCP port 8080 is free. If you already have the service or files in the locations below, follow [Updating](#updating).

```bash
ps -p 1 -o comm=
ss -ltn 'sport = :8080'
systemctl status rackward.service --no-pager
bash socward/deploy/install.sh --help
```

A missing service is expected on a new host. Restrict access to your management network before starting. The first visitor can create the admin account. Use a protected private connection for setup.

```bash
sudo bash socward/deploy/install.sh --binary "$PWD/rackward"
```

The installer creates the service account, writes a starter configuration, enables the unit and starts the server. On a first install you can supply `--config /absolute/path/config.yaml` and `--env /absolute/path/rackward.env`. Keep secrets out of shell arguments. For local-only access add `--listen 127.0.0.1:8080` on the new installation and use a tunnel from your workstation. Remote sensors need a reachable listener.

| Default location | Purpose |
| --- | --- |
| `/usr/local/bin/rackward` | SOCward executable |
| `/etc/systemd/system/rackward.service` | Service running as the rackward user |
| `/etc/rackward/config.yaml` | Listener, storage and optional sources |
| `/etc/rackward/rackward.env` | Service environment and referenced secrets |
| `/var/lib/rackward/rackward.db` | SQLite database |
| `/var/lib/rackward/secret.key` | Key required to read saved credentials |

Continue with [First login](#first-login).

## New Proxmox container

Run **only on the Proxmox host as root**. Use this path once per new guest. Check available resources, the template store, bridge, VLAN policy and management access first.

```bash
pct list
qm list
pvesm status
ip -br link
bash socward/deploy/proxmox-lxc.sh --help
```

The default is an unprivileged Debian LXC named `socward` with the next free ID, 1 core, 512 MiB RAM, 256 MiB swap, 4 GiB disk, DHCP on vmbr0, nesting enabled and start on boot. Allow extra space for growth. The script can download a Debian template. It needs a default route in the guest.

```bash
bash socward/deploy/proxmox-lxc.sh --binary "$PWD/rackward"
```

Alternatively, adapt this example **instead of running both commands**. Check that ID 230 is free and the bridge, storage and tag exist. Replace the documentation addresses with your own unused address and gateway.

```bash
bash socward/deploy/proxmox-lxc.sh --binary "$PWD/rackward" \
  --id 230 --hostname socward --storage local-lvm --template-storage local \
  --cores 2 --memory 1024 --disk 12 --bridge vmbr0 --vlan 20 \
  --ip 192.0.2.30/24 --gw 192.0.2.1
```

For DHCP omit `--ip` and `--gw`. Omit `--vlan` on an untagged network. The script uses the adjacent `install.sh`. Keep the two files together. If setup fails, inspect the existing guest before retrying. Record the ID printed by the script.

```bash
read -r -p "Created CT ID: " CT
pct exec "$CT" -- hostname -I
pct enter "$CT"
```

Run the next checks inside the guest. Type `exit` afterwards to return to the host.

## First login

On the machine running SOCward, use the configured listener if you changed the default.

```bash
/usr/local/bin/rackward version
systemctl is-active rackward.service
curl -fsS http://127.0.0.1:8080/healthz
```

Look for `active` and both `"database":"ok"` and `"status":"ok"`. If the guest lacks curl, install it there first. The default private address is `http://<server-ip>:8080/`. For a loopback-only setup, run the following from the workstation and open `http://127.0.0.1:18080/` while the tunnel is connected.

```bash
ssh -N -L 18080:127.0.0.1:8080 user@your-server
```

1. Create your admin account immediately. Sign in with a password to use the full dashboard, Command center and Notifications.
2. Connect one source at a time under **Integrations**. Start with read-only credentials. See the [home lab guide](HOME-LAB.md) and [config example](config.example.yaml).
3. Open **Map → Scan now** and check a known device and port. Add [optional sensors](deploy/SOC.md) for Suricata, Wazuh and Proxmox. Check timestamps and host identity before relying on the charts.
4. Open **Dashboard → Edit**. Try moving an app above the briefing. Select **Add hidden panels** to add capacity or posture cards. Review **Settings → Changelog** after updates.
5. Keep [OpenWrt DNS actions](deploy/DNS.md) disabled until you have configured the separate restricted account and tested the resolver. The [Orion Lab demo](https://a22te.ch/socward) lets you rehearse the workflow locally.

## Updating

**OpenWrt DNS controls** · After the server update, [replace the router helper separately](deploy/DNS.md#updating-an-existing-router-helper) before blocking or unblocking domains. Keep the existing account and certificate.

On Proxmox, find the existing ID with `pct list`, then use `pct enter <ID>` to work **inside that container**. No second guest is needed. From v2.10 through v3.1.2 the database stays on schema 64. A compatible sensor continues to send samples. Temperature history begins when the new app sees a fresh reading for a uniquely matched node.

### Before either update path

Check the installed version, service and health as above. Record your current version and package. Review the [changelog](CHANGELOG.md) and plan a short interruption. Keep a tested backup of the database, secret key, configuration, executable and any helper credentials. Include custom paths and systemd overrides when applicable.

For a **default installation**, this optional example runs as root in Bash. It stops the service for a consistent SQLite copy, uses separate source paths to avoid name collisions and starts the service on exit. Ensure enough space under `/root` first. Do not start an update during the copy.

```bash
(
  set -eu
  umask 077
  systemctl is-active --quiet rackward.service
  du -sh /var/lib/rackward
  df -h /root
  BACKUP=$(mktemp -d /root/socward-backup.XXXXXX)
  echo "$BACKUP"
  cd /
  files=(etc/rackward var/lib/rackward usr/local/bin/rackward etc/systemd/system/rackward.service)
  for item in etc/rackward-lab usr/local/sbin/rackward-lab var/lib/rackward-updater etc/systemd/system/rackward-*; do
    if [[ -e "$item" ]]; then files+=("$item"); fi
  done
  trap 'systemctl start rackward.service' EXIT
  systemctl stop rackward.service
  tar -czf "$BACKUP/installation.tar.gz" "${files[@]}"
  tar -tzf "$BACKUP/installation.tar.gz" > "$BACKUP/contents.txt"
  grep -Fx var/lib/rackward/rackward.db "$BACKUP/contents.txt"
  grep -Fx var/lib/rackward/secret.key "$BACKUP/contents.txt"
)
```

Check service health again and confirm both paths were printed. Keep the backup private and copy it to protected storage outside the host. A backup on the same disk will not survive disk loss.

### Option A · Settings and the GitHub Actions helper

If the helper already points to a22tech/SOCward, use **Settings → Update from GitHub**. It follows the latest successful main push. If you need a specific commit, use Option B.

For first-time setup, review [lab-install.sh](deploy/lab-install.sh) and [lab.py](deploy/lab.py) from the matching source. The helper expects the service to run as `rackward` and checks `127.0.0.1:8080/healthz`. Use the manual path for incompatible listeners. Prepare a fine-grained GitHub token restricted to this repository with **Actions read** access. Enter it privately at setup. Leave the optional Wazuh URL blank to skip or retain that configuration.

```bash
sudo bash socward/deploy/lab-install.sh
sudo /usr/local/sbin/rackward-lab setup
```

When ready, use the Settings button **or** trigger the update from the shell.

```bash
sudo systemctl start rackward-lab.service
sudo cat /run/rackward-lab/update.json
sudo journalctl -u rackward-lab.service -n 25 --no-pager
```

The helper checks the workflow, repository, branch, successful push, artifact identity, digest and binary checksum. It records the installed run ID and restarts the service when the executable changes. It updates the executable only. To change the helper itself, review and install the new helper scripts separately.

### Option B · Manual update or a specific build

[Download and verify](#get-the-package) the desired successful main build in a new directory. Check database compatibility before using an older release. Run the matching installer inside the existing machine.

```bash
sudo bash socward/deploy/install.sh --binary "$PWD/rackward"
/usr/local/bin/rackward version
systemctl is-active rackward.service
curl -fsS http://127.0.0.1:8080/healthz
```

The installer reuses the existing configuration and data. Keep your service overrides separate from its generated unit. A manual install does not synchronize the helper's recorded run ID. Avoid switching methods while trying to keep a particular build pinned.

### After either path

Refresh the browser and compare the reported version with the selected build. Check a known map link, recent sensor time, guest chart and existing app layout. If anything is missing, check service logs and credentials before repeating setup.

## Recovery

- **GitHub helper** — When replacing a binary it saves the previous one in `/var/lib/rackward-updater/previous`. If startup verification fails, it attempts to restore the previous executable and restart. This covers the binary only. Check the update status and service logs first.
- **Manual installer** — A replaced executable is retained as `/usr/local/bin/rackward.prev`. The installer tries rollback on a failed start. Check the version before intervening. For an intentional rollback after a manual upgrade, verify the previous binary and make a fresh backup first. The rollback can restore an older database and discard later changes.

```bash
sudo /usr/local/bin/rackward.prev version
sudo /usr/local/bin/rackward rollback -config /etc/rackward/config.yaml
```

If the old binary cannot read the database, stop and recover the matched application, database, key and configuration from the same backup. Extract to a private staging directory and verify the contents before replacing anything. Keep the failed installation for diagnosis. Run `systemctl daemon-reload` after restoring systemd units, start the service and repeat the health checks.

## Build from source

On a Linux amd64 builder with Git and Docker Buildx, use a fresh checkout and the reviewed commit. Keep live configs, secrets and databases outside the build context.

```bash
git clone https://github.com/a22tech/SOCward.git
cd SOCward
git log -1 --oneline
read -r -p "Reviewed full commit SHA: " REV
(
  set -eu
  [[ "$REV" =~ ^[0-9a-f]{40}$ ]]
  git checkout --detach "$REV"
  docker buildx build --file Dockerfile.lab --output type=local,dest=./lab-out .
  (cd lab-out && sha256sum --check SHA256SUMS && ./rackward version)
)
```

After a successful build, choose one target. For a Linux machine run `sudo bash deploy/install.sh --binary "$PWD/lab-out/rackward"`. For a new LXC, copy the matching deploy directory and executable to the host and use `bash deploy/proxmox-lxc.sh --binary "$PWD/lab-out/rackward"` with your chosen options. Docker exports files here. The runtime is a systemd service. For subsequent updates, build the next reviewed commit in a clean checkout and follow the manual update checks.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Artifact missing | Confirm you are signed in, the run completed on main and the artifact has not expired. Use a reviewed source build if needed. |
| Checksum or commit mismatch | Stop. Discard the suspect download and verify the original run in the correct repository. |
| Service fails or port is busy | Run `sudo journalctl -u rackward.service -n 50 --no-pager` and `ss -ltn 'sport = :8080'`. Check the configured listener and file ownership. |
| Local health succeeds but browser cannot connect | Check the private address, bridge, VLAN, routing and management access rules. Keep the dashboard off the public internet. |
| Helper reports 403 | Verify the token scope, expiry and repository selection using the local setup prompt. Never share the token or environment file. |
| Temperature unavailable | Check that the host sensor is fresh, reports a CPU value and matches exactly one node name. Wait for new samples after upgrading. |

## Moving from Rackward lab.6

1. Back up the container and keep a copy of the previous helper and binary. The update restarts the service. Run these steps as root **inside the Rackward container**.
2. Obtain the source from a reviewed SOCward commit or extract source.tar.gz from its matching GitHub Actions artifact. In the source root, review deploy/lab-install.sh and deploy/lab.py.
3. Create a fine-grained GitHub token with read-only Actions access to a22tech/SOCward. Enter it at the private setup prompt. Leave the existing Wazuh URL blank to keep its settings.

    ```sh
    bash deploy/lab-install.sh
    /usr/local/sbin/rackward-lab setup
    systemctl start rackward-lab.service
    /usr/local/bin/rackward version
    cat /run/rackward-lab/update.json
    ```

4. Refresh the browser. Choose Command center as your start page if you have an existing preference. Use **Settings → Update from GitHub** for subsequent binary updates. The helper accepts successful main push builds from this repository's lab.yml workflow and checks the artifact digest, run identity and executable checksum. A helper change requires manual installation.
5. Existing sensors keep working. To enable finding summaries, follow [the sensor guide](deploy/SOC.md) after the upgrade. This rotates sensor keys while preserving indexer credentials.

If migration fails, inspect journalctl -u rackward-lab.service and restore the saved helper and executable together or recover your container backup.

## Earlier sensor upgrades

These notes describe older transitions. Use only the steps relevant to the installed sensors.

### SOCward v2.5

Update the application in Settings. On a Proxmox host with a sensor already installed, verify the matching script from the release source, then run **python3 soc-sensor.py refresh-host** as root. No guest sensor refresh is required from v2.4. The fallback reads kernel counters for active thin pools using dmsetup status. Its pool names can differ from LVM names. Review service logs if both methods fail.

A manually drawn AP can share its inventory address with an observed record. Review this under IP addresses, then open the AP and select Edit inventory. Confirm the AP address independently of its controller. Keep manual and observed records separate. Switch inference does not supply radio metrics.

### SOCward v2.4

After updating the application, use the verified matching deploy/soc-sensor.py on Proxmox. Replace the placeholders with guest numbers. Existing installations only.

~~~sh
python3 soc-sensor.py refresh-ids IDS_VM_ID
python3 soc-sensor.py refresh-index INDEXER_VM_ID
~~~

Both refreshes check the guest role and preserve credentials. The rule counts need local suricatasc access. Missing statistics do not indicate an empty ruleset. EVE sampling covers up to 20 alerts per 2 MiB tail. The receiver deduplicates up to 100 hits for display over 24 hours. An inactive sensor can leave an older sample on disk until the next report. Use native logs for complete history.

Security separates the latest 15 OpenSearch monitor alerts from the latest 15 Wazuh findings. Missing monitor access does not imply zero alerts. Under Security → Investigation lab, choose Run simulation, enter training.example.org and simulate a block. Repeat to undo. Preview links stay local in the exercise. [Live DNS actions](deploy/DNS.md) are optional.

Use this repository's main branch. The system service, executable and data paths still use rackward for compatibility. Avoid upstream update commands and legacy lab bootstrap scripts.

### SOCward v2.2

Update through Settings. For richer alert details, [refresh only the IDS sensor](deploy/SOC.md#alert-investigation).

### SOCward v2.1

From v2 (originally v1.20.0-socward.2), choose **Settings > Update from GitHub**. Keep the existing service and data paths. Use the current sensor script for future sensor installations. Running sensors require no changes for this update.
