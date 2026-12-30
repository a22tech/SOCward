# Install and update SOCward

SOCward v3.2.0 runs on **Linux amd64 with systemd**, including a Debian container on Proxmox VE. GitHub Actions publishes one package with the executable, matching source, checksums and notices. The installer migrates standard legacy installations on the first update.

[Deploy with AI](#deploy-with-ai) · [Get the package](#get-the-package) · [Linux](#fresh-installation) · [Proxmox](#new-proxmox-container) · [First login](#first-login) · [Updating](#updating) · [Recovery](#recovery) · [Source build](#build-from-source) · [Lab.6 migration](#moving-from-rackward-lab6)

## Deploy with AI

Paste this into Codex or a similar assistant. Give it access only to the intended target. Review the proposed changes before allowing privileged commands.

```text
Deploy SOCward from https://github.com/a22tech/SOCward using LAB.md.
Ask which host to use and whether this is a fresh Linux install, a new
Proxmox LXC or an upgrade. Inspect only the agreed target. Check amd64,
systemd, disk, port 8080 and existing socward or rackward services and data.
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
| Existing SOCward install | [Back up and update in place](#updating). Use the full installer for the first upgrade from rackward. |
| Rackward lab.6 | Use the [migration steps](#moving-from-rackward-lab6) inside the current guest. |
| Developer checkout | [Build the executable](#build-from-source) with Docker Buildx. |

This project distributes **GitHub Actions artifacts**. There is no official SOCward v3.2.0 GHCR runtime image, Compose stack, arm64 package or GitHub Releases installer in this workflow. The upstream Rackward commands install a different product. Avoid the old lab bootstrap scripts, which assume a specific lab.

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
  test -f source/deploy/install.sh
  test -f source/deploy/proxmox-lxc.sh
  cat source/VERSION
  chmod 0755 socward
  ./socward version
  echo "Verified build $EXPECTED"
)
```

**Stop unless you see the verified build line**, all six files report OK and the version is the one you selected. For v3.2.0 expect `SOCward v3.2.0` and database schema 64. Read the matching scripts before running them as root. The remaining package examples assume you are in the directory containing `socward` and `socward/`.

## Fresh installation

Run these commands **inside** the intended Linux host, VM or existing empty container. Check that systemd is running and TCP port 8080 is free. If you already have the service or files in the locations below, follow [Updating](#updating).

```bash
ps -p 1 -o comm=
ss -ltn 'sport = :8080'
systemctl status socward.service --no-pager
bash source/deploy/install.sh --help
```

A missing service is expected on a new host. Restrict access to your management network before starting. The first visitor can create the admin account. Use a protected private connection for setup.

```bash
sudo bash source/deploy/install.sh --binary "$PWD/socward"
```

The installer creates the service account, writes a starter configuration, enables the unit and starts the server. On a first install you can supply `--config /absolute/path/config.yaml` and `--env /absolute/path/socward.env`. Keep secrets out of shell arguments. For local-only access add `--listen 127.0.0.1:8080` on the new installation and use a tunnel from your workstation. Remote sensors need a reachable listener.

| Default location | Purpose |
| --- | --- |
| `/usr/local/bin/socward` | SOCward executable |
| `/etc/systemd/system/socward.service` | Service running as the socward user |
| `/etc/socward/config.yaml` | Listener, storage and optional sources |
| `/etc/socward/socward.env` | Service environment and referenced secrets |
| `/var/lib/socward/socward.db` | SQLite database |
| `/var/lib/socward/secret.key` | Key required to read saved credentials |

Continue with [First login](#first-login).

## New Proxmox container

Run **only on the Proxmox host as root**. Use this path once per new guest. Check available resources, the template store, bridge, VLAN policy and management access first.

```bash
pct list
qm list
pvesm status
ip -br link
bash source/deploy/proxmox-lxc.sh --help
```

The default is an unprivileged Debian LXC named `socward` with the next free ID, 1 core, 512 MiB RAM, 256 MiB swap, 4 GiB disk, DHCP on vmbr0, nesting enabled and start on boot. Allow extra space for growth. The script can download a Debian template. It needs a default route in the guest.

```bash
bash source/deploy/proxmox-lxc.sh --binary "$PWD/socward"
```

Alternatively, adapt this example **instead of running both commands**. Check that ID 230 is free and the bridge, storage and tag exist. Replace the documentation addresses with your own unused address and gateway.

```bash
bash source/deploy/proxmox-lxc.sh --binary "$PWD/socward" \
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
/usr/local/bin/socward version
systemctl is-active socward.service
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

On Proxmox, find the existing ID with `pct list`, then use `pct enter <ID>` to work **inside that container**. No second guest is needed. From v2.10 through v3.2.0 the database stays on schema 64. A compatible sensor continues to send samples. Temperature history begins when the new app sees a fresh reading for a uniquely matched node.

### First upgrade from the rackward service

Take a guest snapshot and allow space for two additional copies of the data. Use the [verified v3.2.0 package](#get-the-package) inside the existing guest. The previous binary-only updater cannot migrate service names. From the extracted directory run

```bash
sudo bash source/deploy/install.sh --binary "$PWD/socward"
systemctl is-active socward.service
/usr/local/bin/socward version
```

The installer stops the old units, archives the original files under `/root/socward-migration.*/legacy.tar`, copies the database including SQLite sidecars, encryption key, configuration and receiver keys, then checks the new service. Existing lab helpers are reinstalled. The original data remains offline. Protect backups like passwords. Verify login, inventory, integrations and fresh sensor timestamps before discarding any backup.

Automatic migration targets the standard systemd layout with `/var/lib/rackward/rackward.db`. Stop and review custom storage, service overrides, symlinks, missing keys or conflicting installations. Never start both services. On an installation error the script attempts to restore the previous unit state. If interrupted, inspect both services and restore the guest snapshot if needed. A binary rollback alone cannot undo a layout change.

Once migrated, use the normal update options below. Existing external sensors can keep their timers and credentials.

### Before either update path

Check the installed version, service and health as above. Record your current version and package. Review the [changelog](CHANGELOG.md) and plan a short interruption. Keep a tested backup of the database, secret key, configuration, executable and any helper credentials. Include custom paths and systemd overrides when applicable.

For a **default installation**, this optional example runs as root in Bash. It stops the service for a consistent SQLite copy, uses separate source paths to avoid name collisions and starts the service on exit. Ensure enough space under `/root` first. Do not start an update during the copy.

```bash
(
  set -eu
  umask 077
  systemctl is-active --quiet socward.service
  du -sh /var/lib/socward
  df -h /root
  BACKUP=$(mktemp -d /root/socward-backup.XXXXXX)
  echo "$BACKUP"
  cd /
  files=(etc/socward var/lib/socward usr/local/bin/socward etc/systemd/system/socward.service)
  for item in etc/socward-lab usr/local/sbin/socward-lab var/lib/socward-updater etc/systemd/system/socward-*; do
    if [[ -e "$item" ]]; then files+=("$item"); fi
  done
  trap 'systemctl start socward.service' EXIT
  systemctl stop socward.service
  tar -czf "$BACKUP/installation.tar.gz" "${files[@]}"
  tar -tzf "$BACKUP/installation.tar.gz" > "$BACKUP/contents.txt"
  grep -Fx var/lib/socward/socward.db "$BACKUP/contents.txt"
  grep -Fx var/lib/socward/secret.key "$BACKUP/contents.txt"
)
```

Check service health again and confirm both paths were printed. Keep the backup private and copy it to protected storage outside the host. A backup on the same disk will not survive disk loss.

### Option A · Settings and the GitHub Actions helper

If the helper already points to a22tech/SOCward, use **Settings → Update from GitHub**. It follows the latest successful main push. If you need a specific commit, use Option B.

For first-time setup, review [lab-install.sh](deploy/lab-install.sh) and [lab.py](deploy/lab.py) from the matching source. The helper expects the service to run as `socward` and checks `127.0.0.1:8080/healthz`. Use the manual path for incompatible listeners. Prepare a fine-grained GitHub token restricted to this repository with **Actions read** access. Enter it privately at setup. Leave the optional Wazuh URL blank to skip or retain that configuration.

```bash
sudo bash source/deploy/lab-install.sh
sudo /usr/local/sbin/socward-lab setup
```

When ready, use the Settings button **or** trigger the update from the shell.

```bash
sudo systemctl start socward-lab.service
sudo cat /run/socward-lab/update.json
sudo journalctl -u socward-lab.service -n 25 --no-pager
```

The helper checks the workflow, repository, branch, successful push, artifact identity, digest and binary checksum. It records the installed run ID and restarts the service when the executable changes. It updates the executable only. To change the helper itself, review and install the new helper scripts separately.

### Option B · Manual update or a specific build

[Download and verify](#get-the-package) the desired successful main build in a new directory. Check database compatibility before using an older release. Run the matching installer inside the existing machine.

```bash
sudo bash source/deploy/install.sh --binary "$PWD/socward"
/usr/local/bin/socward version
systemctl is-active socward.service
curl -fsS http://127.0.0.1:8080/healthz
```

The installer reuses the existing configuration and data. Keep your service overrides separate from its generated unit. A manual install does not synchronize the helper's recorded run ID. Avoid switching methods while trying to keep a particular build pinned.

### After either path

Refresh the browser and compare the reported version with the selected build. Check a known map link, recent sensor time, guest chart and existing app layout. If anything is missing, check service logs and credentials before repeating setup.

## Recovery

- **GitHub helper** — When replacing a binary it saves the previous one in `/var/lib/socward-updater/previous`. If startup verification fails, it attempts to restore the previous executable and restart. This covers the binary only. Check the update status and service logs first.
- **Manual installer** — A replaced executable is retained as `/usr/local/bin/socward.prev`. The installer tries rollback on a failed start. Check the version before intervening. For an intentional rollback after a manual upgrade, verify the previous binary and make a fresh backup first. The rollback can restore an older database and discard later changes.

```bash
sudo /usr/local/bin/socward.prev version
sudo /usr/local/bin/socward rollback -config /etc/socward/config.yaml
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
  (cd lab-out && sha256sum --check SHA256SUMS && ./socward version)
)
```

After a successful build, choose one target. For a Linux machine run `sudo bash deploy/install.sh --binary "$PWD/lab-out/socward"`. For a new LXC, copy the matching deploy directory and executable to the host and use `bash deploy/proxmox-lxc.sh --binary "$PWD/lab-out/socward"` with your chosen options. Docker exports files here. The runtime is a systemd service. For subsequent updates, build the next reviewed commit in a clean checkout and follow the manual update checks.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Artifact missing | Confirm you are signed in, the run completed on main and the artifact has not expired. Use a reviewed source build if needed. |
| Checksum or commit mismatch | Stop. Discard the suspect download and verify the original run in the correct repository. |
| Service fails or port is busy | Run `sudo journalctl -u socward.service -n 50 --no-pager` and `ss -ltn 'sport = :8080'`. Check the configured listener and file ownership. |
| Local health succeeds but browser cannot connect | Check the private address, bridge, VLAN, routing and management access rules. Keep the dashboard off the public internet. |
| Helper reports 403 | Verify the token scope, expiry and repository selection using the local setup prompt. Never share the token or environment file. |
| Temperature unavailable | Check that the host sensor is fresh, reports a CPU value and matches exactly one node name. Wait for new samples after upgrading. |

## Moving from Rackward lab.6

For older releases, review the [historical upgrade and sensor notes](https://github.com/a22tech/SOCward/blob/ff25dca2b62236f0d5a9da640ac84bda4e7f65b8/LAB.md#moving-from-rackward-lab6) before planning a staged upgrade. Test on a restored copy first. Use the matching installer for the final transition to SOCward.
