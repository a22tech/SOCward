# Install and update SOCward

SOCward v3.6.0 runs on **Linux amd64 with systemd**, including a Debian container on Proxmox VE. GitHub Actions publishes one package with the executable, matching source, checksums and notices. The installer migrates standard legacy installations on the first update.

[Deploy with AI](#deploy-with-ai) · [Get the package](#get-the-package) · [Linux](#fresh-installation) · [Proxmox](#new-proxmox-container) · [First login](#first-login) · [Helpers and sensors](#helpers-and-sensors) · [Updating](#updating) · [Recovery](#recovery) · [Source build](#build-from-source) · [Lab.6 migration](#moving-from-rackward-lab6)

**First install?** [Verify the package](#get-the-package) before running the Linux or Proxmox installer. Create the first account, connect inventory, then choose optional helpers. **Replacing a deleted CT?** Check [receiver keys](#update-or-reconnect-a-sender) before refreshing old senders. **Publishing a build?** See [RELEASING.md](RELEASING.md) in the source tree.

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
Ask which optional helpers and sensors I want. Explain where each runs.
Do not change other guests, firewall rules or DNS without explicit approval. Never request secrets
in chat. Let me enter credentials locally and create the first admin.

After approval, install with --binary, verify the version, service and
/healthz database status. Give me the private URL, changes, backup location
and rollback steps. If you have no host access, give me commands instead.
```

## First installation checklist

1. Choose Linux or Proxmox below. [Download and verify the package](#get-the-package) before running an installer.
2. Install on the intended machine. Restrict the setup port to your management network and [create the administrator](#first-login) immediately.
3. For a static private IP, [enable HTTPS](#local-https) below the version in Settings. Use the confirmed HTTPS address for new senders.
4. Add inventory in **Integrations**. [Install the server helper](#server-helper) for updates or Wazuh manager. For host, indexer and Suricata measurements, open **Your sources → Sensors and data collection**. These components are optional.
5. [Check each delivery](#check-sensor-delivery). Then [limit HTTP to localhost](#disable-external-http-access). Configure the optional [OpenWrt DNS helper](#openwrt-dns-helper) only if you need DNS changes.

Already running SOCward? [Update in place](#updating) and follow [Local HTTPS](#local-https). Keep working sensor keys.

## Choose your path

| Your environment | Start here |
| --- | --- |
| New Debian or Ubuntu host, VM or existing empty LXC | [Verify the package](#get-the-package), then [install inside that system](#fresh-installation). |
| Proxmox host, new guest | [Verify the package](#get-the-package) on the host, then [create one LXC](#new-proxmox-container). |
| Existing SOCward install | [Back up and update in place](#updating). Use the full installer for the first upgrade from rackward. |
| Rackward lab.6 | Use the [migration steps](#moving-from-rackward-lab6) inside the current guest. |
| Developer checkout | [Build the executable](#build-from-source) with Docker Buildx. |

This project distributes **GitHub Actions artifacts**. There is no official SOCward v3.6.0 GHCR runtime image, Compose stack, arm64 package or GitHub Releases installer in this workflow. The upstream Rackward commands install a different product. Avoid the old lab bootstrap scripts, which assume a specific lab.

## Get the package

### 1. Find a trusted run

Open [SOCward Linux amd64](https://github.com/a22tech/SOCward/actions/workflows/lab.yml). Choose a successful **push** to **main** in **a22tech/SOCward**. Check the commit against the version you intend to run. Record its full 40-character SHA and run ID. Review branches and pull requests are for testing. The workflow retains artifacts for up to 90 days.

Use a clean working directory on a trusted Linux machine. If downloading elsewhere, transfer the package and matching source together. Keep the GitHub login on the download machine. The following commands assume Bash. On Debian or Ubuntu, install any missing tools. If your prompt is already root (common on Proxmox and in a Debian CT), omit `sudo` throughout. From Windows, first connect with `ssh user@host` in PowerShell. Paste Bash commands only after the Linux prompt appears. Commands with `read` ask for a value on the next line. Run each prompt in a terminal and wait for it before pasting the answer.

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

**Browser** — Sign in to GitHub and download the **socward-linux-amd64** artifact from the selected run. From the workstation's Downloads directory, use `scp socward-linux-amd64.zip user@server:/path/printed/by/pwd/` with your own SSH login, host and working directory. Return to the target shell. Open the run's build log and copy the SHA-256 digest from the upload step. Use the full 40-character commit from the run's linked commit page.

```bash
read -r -p "Artifact SHA-256 (64 hex digits): " DIGEST
[[ "$DIGEST" =~ ^[0-9a-fA-F]{64}$ ]] &&
  echo "$DIGEST  socward-linux-amd64.zip" | sha256sum -c - &&
  unzip socward-linux-amd64.zip
read -r -p "Full commit SHA from the selected run: " EXPECTED
```

Stop if the ZIP check fails. If you have extracted it, skip the CLI block and continue to verification.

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
  test -f source/deploy/lab.py
  test -f source/deploy/lab-install.sh
  test -f source/deploy/soc-sensor.py
  test -f source/deploy/socward.dns
  test -f source/deploy/proxmox-lxc.sh
  cat source/VERSION
  chmod 0755 socward
  ./socward version
  echo "Verified build $EXPECTED"
)
```

**Stop unless you see the verified build line**, all six files report OK and the version is the one you selected. For v3.6.0 expect `SOCward v3.6.0` and database schema 64. Read the matching scripts before running them as root. The remaining package examples assume you are in the directory containing `socward` and `source/`.

## Upgrading from 3.5

The database stays on schema 64. Use the existing updater for the server. Refresh the Suricata sender to validate alert timestamps before sampling. The other senders and OpenWrt helper remain compatible. Review DNS rule preferences after upgrading. Version 3.6 stores them separately per user and starts with defaults to avoid copying another account’s exclusions.

## Fresh installation

Run these commands **inside** the intended Linux host, VM or existing empty container. Check that systemd is running and TCP port 8080 is free. If you already have the service or files in the locations below, follow [Updating](#updating).

```bash
ps -p 1 -o comm=
ss -ltn 'sport = :8080'
systemctl status socward.service rackward.service --no-pager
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

Restrict the guest's web port to trusted administrators before starting. The first visitor sets the admin password. Keep a private record of the CT ID, bridge, VLAN, IP/prefix, gateway, MAC, storage and resource limits. A new CT receives a new MAC by default. Check DHCP reservations and firewall rules if replacing a guest.

The default is an unprivileged Debian LXC named `socward` with the next free ID, 1 core, 512 MiB RAM, 256 MiB swap, 4 GiB disk, DHCP on vmbr0, nesting enabled and start on boot. Allow extra space for growth. The script can download a Debian template. It needs a default route in the guest.

```bash
bash source/deploy/proxmox-lxc.sh --binary "$PWD/socward"
```

Alternatively, adapt this example **instead of running both commands**. Check that ID 230 is free and the bridge, storage and tag exist. Replace the documentation addresses with your own unused address and gateway.

```bash
bash source/deploy/proxmox-lxc.sh --binary "$PWD/socward" \
  --id 230 --hostname socward --storage local-lvm --template-storage local \
  --cores 2 --memory 1024 --disk 12 --bridge vmbr0 --vlan 20 \
  --ip 192.168.10.30/24 --gw 192.168.10.1
```

For DHCP omit `--ip` and `--gw`. Omit `--vlan` on an untagged network. The script uses the adjacent `install.sh`. Keep the two files together. If setup fails, inspect the existing guest before retrying. Record the ID printed by the script.

```bash
read -r -p "Created CT ID: " CT
pct exec "$CT" -- hostname -I
pct enter "$CT"
```

If the guest lacks curl, run `apt-get update && apt-get install -y curl ca-certificates` there first. Run the next checks inside the guest. Type `exit` afterwards to return to the host.

## First login

On the machine running SOCward, use the configured listener if you changed the default.

```bash
/usr/local/bin/socward version
systemctl is-active socward.service
python3 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8080/healthz',timeout=5).read().decode())"
```

Look for `active` and both `"database":"ok"` and `"status":"ok"`. The default private address is `http://<server-ip>:8080/`. For a loopback-only setup, run the following from the workstation and open `http://127.0.0.1:18080/` while the tunnel is connected.

```bash
ssh -N -L 18080:127.0.0.1:8080 user@your-server
```

1. Create your admin account immediately. Sign in with a password to use the full dashboard, Command center and Notifications.
2. Connect one source at a time under **Integrations**. Start with read-only credentials. See the [home lab guide](HOME-LAB.md) and [config example](config.example.yaml).
3. Open **Map → Scan now** and check a known device and port. Add [optional sensors](#helpers-and-sensors) for Suricata, Wazuh and Proxmox. Check timestamps and host identity before relying on the charts.
4. Open **Dashboard → Edit**. Try moving an app above the briefing. Select **Add hidden panels** to add capacity or posture cards. Review **Settings → Changelog** after updates.
5. Keep [OpenWrt DNS actions](deploy/DNS.md) disabled until you have configured the separate restricted account and tested the resolver. The [Orion Lab demo](https://a22te.ch/socward) lets you rehearse the workflow locally.

## Local HTTPS

For a password-protected server on a static private IPv4 address, use **Settings → Security · HTTPS → Enable HTTPS** below the version card. A separate proxy is optional. Leave an existing HTTPS proxy in place if you already use one. Keep first login on an isolated management network. The original HTTP connection is not encrypted.

1. Allow TCP 443 from your workstation and sender hosts to SOCward only. Keep the existing port available during migration. Do not forward it from the internet.
2. Open the private IP with its HTTP port, for example `http://192.168.10.30:8080`. Tick **Enable HTTPS**. Only this IPv4 address will listen on 443. Trial mode expires after five minutes. An occupied port or a permissions error leaves HTTP in place.
3. Open **Certificate and sensors → Download public root.crt**. The server generates a private local issuer and renews its server certificate. To avoid a browser warning, copy **only** `/var/lib/socward/local-https/root.crt` from the server through a trusted channel. Compare its file SHA-256 with `sha256sum /var/lib/socward/local-https/root.crt` at the server console. Do not rely solely on a fingerprint shown over HTTP. Never copy or publish the private .pem file. The directory is beside the database if you changed its path.
4. On Windows, open PowerShell in the download folder. After securely copying the public file and verifying `Get-FileHash .\root.crt`, you can trust this issuer for your user with `Import-Certificate -FilePath .\root.crt -CertStoreLocation Cert:\CurrentUser\Root`. Trusting a root affects other applications too. Only do this on devices you manage. Repeat on each client as needed.
5. Open the displayed HTTPS link (for example `https://192.168.10.30` without `:8080`), check the address and certificate, then choose **Keep HTTPS**. Sign in again. All existing login sessions are ended. Check the dashboard and refresh your bookmarks. HTTP page visits now redirect to the saved IP. HTTP API writes are refused. Update external API clients, alert links and any explicit server.base_url accordingly.

If Firefox reports `SSL_ERROR_RX_RECORD_TOO_LONG`, check for `https://` combined with port 8080. Remove that port and use the exact link shown by SOCward. Do not ignore certificate errors.

**Existing installations.** A binary-only update does not replace the systemd unit. If port 443 reports permission denied, inspect `systemctl cat socward`. For the standard unit only, run the following as root inside the server once. Keep any custom hardening under review.

```bash
install -d /etc/systemd/system/socward.service.d
printf '%s\n' '[Service]' 'AmbientCapabilities=CAP_NET_RAW CAP_NET_BIND_SERVICE' 'CapabilityBoundingSet=CAP_NET_RAW CAP_NET_BIND_SERVICE' > /etc/systemd/system/socward.service.d/https.conf
systemctl daemon-reload && systemctl restart socward
```

**Senders.** Legacy encrypted sample POSTs still work on the original port. Refresh each existing sender using the commands below. The updated sender checks the receiver's signed response against its existing shared secret, verifies HTTPS on the same host, then uses its service-local certificate store on subsequent runs. Check for `sample delivered https` on all three hosts before restricting the original port. The local updater still checks HTTP on loopback. Keep the sensor state directory across reboots. For a new installation, use the HTTPS origin with the default container layout. The installer copies the public root via pct. For curl checks on other machines use `curl --cacert /path/to/verified/root.crt -fsS "$URL/healthz"` instead of plain curl. Do not disable certificate verification.

### Disable external HTTP access

**Migrating from HTTP?** First open **Integrations → Your sources → Sensors and data collection**. For each existing sender, click **Update sender**, keep **Update existing sender**, enter the VM ID if requested, and run the generated block as root on the Proxmox node. Do this for Proxmox host, Suricata and Wazuh indexer as applicable. Manager polling is separate. A first `sample delivered http` followed by `sample delivered https` is expected. Allow two timer cycles. An upgrade from a build that did not record transport needs a new sample. If the old sender reports a missing `/var/lib/socward-metrics` directory, rerun the v3.3 refresh block. It adds the missing systemd state directory without disabling service protection.

**On the confirmed HTTPS address** open Settings, then **Disable external HTTP access**. The control checks each provisioned sender for an HTTPS delivery within three minutes. A stale sender or missing sample blocks this change. Check the timer and receiver key on the affected machine. Do not rotate working keys. Once restricted, HTTP bookmarks no longer redirect. A new sensor must use the HTTPS address. A server already listening on 127.0.0.1 shows the control as checked.

**Inside SOCward**, verify the default listeners and database. Expect 127.0.0.1 on 8080, the private IP on 443 and both health values equal to ok.

```bash
ss -lnt | grep -E ':(443|8080) '
python3 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8080/healthz',timeout=5).read().decode())"
```

Check the dashboard from your workstation and verify another delivery from every sender. You can now restrict inbound firewall rules to TCP 443 from authorized clients. Leave loopback intact. For a reverse proxy, keep its upstream reachable and manage exposure at the proxy instead.

**Console recovery.** To restore external redirects and encrypted HTTP sensor delivery, restrict firewall access first. Move the `loopback-only` marker out of the database's `local-https` directory, restore the previous server.listen if you changed it manually and restart socward. The UI never overwrites your YAML. If the IP changes, 443 becomes unavailable or the issuer expires (ten years), use a trusted server console. Restrict HTTP access to your workstation first. Move `/var/lib/socward/local-https/enabled` outside that directory and restart socward to restore HTTP. Keep the old issuer private. Reconfigure senders if their address or issuer changes. Remove unused trusted roots from clients. Do the same preparation before rolling back to a build without HTTPS.

## Helpers and sensors

### Which machine runs each command?

Example only. Substitute your own IDs and addresses. Use `hostname` to check the shell before running commands.

| Machine | Example | What runs here |
| --- | --- | --- |
| Proxmox VE node | `root@pve` | `pct list`, `qm list`, the LXC installer and every `soc-sensor.py host`, `install-*` or `refresh-*` command |
| SOCward server | CT 230, `https://192.168.10.30` | Web app, receiver keys, GitHub updater and Wazuh manager poller. Enter with `pct enter 230` from the node. |
| Suricata | VM 231 | QEMU guest agent, local EVE and stats logs, IDS sender |
| Wazuh indexer | VM 232 | QEMU guest agent, indexer sender and its local reader credentials |
| Wazuh manager | `https://manager.example.net:55000` | Manager API. Its reader is configured **inside SOCward** even if manager and indexer share a VM. |
| OpenWrt | Router shell | Optional DNS plugin and dedicated RPC account |

The **receiver origin** is the base web address of SOCward including the port. Omit the trailing slash, `/#/...` and `/healthz`. Do not enter the Proxmox console address, the Wazuh API or a workstation tunnel address. Check network access from each sender. Reserve plain HTTP for an isolated, trusted management network.

**Inventory first.** In **Integrations → Proxmox VE**, enter the node HTTPS address (normally port 8006), token ID and secret from the read-only setup guide. Check the certificate, use **Test**, then **Save** and verify a known guest. The inventory API and the optional host sender have separate status. Connect OpenWrt inventory with a read-only account. DNS changes require the separate account described below.

The server works on its own. Install only the rows you need. These steps assume an existing Proxmox host, running sensor VMs and working Suricata or Wazuh installations. The senders report selected measurements and alerts, not a complete log archive.

| What you want | Where to run setup | What to check |
| --- | --- | --- |
| [Update from GitHub](#server-helper) | SOCward server | Update button and enabled marker |
| [Wazuh agent status](#server-helper) | Same server helper, separate Wazuh API reader | Fresh agent list |
| [Host disks, snapshots and temperatures](#proxmox-host-sensor) | Proxmox host | Recent host sample |
| [Suricata alerts and Wazuh findings](#vm-sensors) | Proxmox host, then indexer VM | Recent samples in Security |
| [DNS blocking](#openwrt-dns-helper) | OpenWrt and SOCward server | Both RPC methods and DNS response |

Use the same verified package throughout. Commands below assume a root shell on the named machine. On Debian or Ubuntu use `sudo -i` if needed. Type `exit` to leave a guest shell. Changing machines does not transfer files or shell variables.

### Server helper

**Proxmox host with a SOCward CT** — Start in the verified package directory on the host. The LXC installer removes its temporary files, so the helper scripts must be copied separately. Run these commands on the node that owns the CT. Check the name and address before continuing.

```bash
pct list
read -r -p "SOCward container ID: " CT
pct exec "$CT" -- hostname -I
pct exec "$CT" -- /usr/local/bin/socward version
```

```bash
(
  set -eu
  cd source/deploy
  pct exec "$CT" -- install -d -m 0700 /root/socward-helper
  for f in lab-install.sh lab.py; do
    pct push "$CT" "$f" "/root/socward-helper/$f" --perms 0600
    sha256sum "$f"
    pct exec "$CT" -- sha256sum "/root/socward-helper/$f"
  done
)
```

Each pair of hashes must match. Run `pct enter "$CT"` and then `cd /root/socward-helper`. For **standalone Linux**, skip the CT commands and change into the verified package's `source/deploy` directory on the server instead. For a source checkout use `deploy`.

**Inside the server** — Review the scripts. The helper requires the standard service account and a healthy local listener. The updater can install a new executable as root. Enable this only if you trust the repository and its main workflow. Allow outbound HTTPS to GitHub and its artifact storage. Do not expose a new inbound port.

```bash
apt-get update && apt-get install -y python3 ca-certificates curl
systemctl show socward.service -p User --value
python3 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8080/healthz',timeout=5).read().decode())"
```

Expect `socward` and two OK values. Stop if they differ. Check the listener and service before proceeding. Use manual upgrades for a custom listener.

```bash
bash lab-install.sh
systemctl is-active socward-lab-init.service socward-lab.path socward-sensor.timer
```

Expect three active units. The update service itself runs only on demand. The timer checks Wazuh manager status each minute and reports an unconfigured manager until you add one.

**For GitHub updates** — In the GitHub account that owns the repository, open [Fine-grained tokens](https://github.com/settings/personal-access-tokens), choose **Generate new token**, select the repository owner, set an expiry and select **Only select repositories → SOCward**. Give **Actions** read-only access. Keep the required metadata access and leave write permissions off. If you cannot select this repository, use the manual update path. Keep the token private. Use a trusted interactive console, never a chat message or a command argument.

**For Wazuh manager status** — Have a separate API user with `agent:read` on the intended agents. Verify the manager certificate name resolves from the SOCward server. For a private CA, copy the public CA PEM to the server and make it readable by `socward-sensor`. For example, from a trusted local copy run `install -m 0644 manager-ca.pem /usr/local/share/manager-ca.pem` and test `runuser -u socward-sensor -- test -r /usr/local/share/manager-ca.pem`. Never copy a private key.

```bash
/usr/local/sbin/socward-lab setup
```

1. At **GitHub Actions read token**, paste the token and press Enter. Nothing echoes. Press Enter without typing for Wazuh-only setup.
2. At **Wazuh API**, press Enter for GitHub-only setup. Otherwise enter a URL such as `https://manager.example.net:55000`, then the API username, password and absolute CA file path. Leave CA blank only for a certificate trusted by the system.
3. Blank answers for the token or URL retain any existing settings. To rotate credentials, repeat setup. Do not print the files under `/etc/socward-lab`.

If you use a Proxmox web console, run setup inside `pct enter` so the password prompt has a terminal. For GitHub, check the following before refreshing **Settings → Update from GitHub** in a password-authenticated admin session.

```bash
test -s /etc/socward-lab/github && test -f /run/socward-lab/socward-enabled && echo "Token configured"
systemctl is-active socward-lab.path
```

The marker confirms a saved token, not its permissions. The button **installs** the latest successful main build and can restart SOCward. Follow [Updating](#updating) before testing a real update. For a missing button, repeat setup and check the marker. For a failed update inspect `journalctl -u socward-lab.service -n 25 --no-pager` and check expiry, repository selection, Actions read access, DNS and HTTPS. For Wazuh, check `journalctl -u socward-sensor.service -n 20 --no-pager` and **Security → Agents & sensors**. Agent status is separate from indexer alerts.

### Proxmox host sensor

**Proxmox host** — If you entered the CT, type `exit` once to return to the node. Return to the verified package directory (`cd "$WORK"` in the original host shell). The following preparation applies to both the host sensor and VM sensors. Use the private server origin, including its scheme and port, without a path or trailing slash. Use a stable address that the senders can reach. The URL must not be localhost.

```bash
cd "$WORK/source/deploy" &&
pct list &&
qm list &&
read -r -p "SOCward CT ID: " CT &&
read -r -p "Receiver origin, e.g. https://192.168.10.30: " URL &&
pct exec "$CT" -- /usr/local/bin/socward version &&
(
  if [[ "$URL" == https://* ]] && pct exec "$CT" -- test -f /var/lib/socward/local-https/enabled; then
    root=$(mktemp) || exit 1
    trap 'rm -f "$root"' EXIT
    pct exec "$CT" -- cat /var/lib/socward/local-https/root.crt > "$root" &&
    curl --cacert "$root" -fsS "$URL/healthz"
  else
    curl -fsS "$URL/healthz"
  fi
) &&
echo "757a534afae53004553a23b7ed1e2e9f917feea93d0cc7df7045bd1750ece6dc  soc-sensor.py" | sha256sum -c -
```

Expect v3.6.0, a healthy database and `soc-sensor.py: OK`. Stop on any failure. Earlier builds can have the same version but a different script. Use the guide and package from the same commit. The supplied automation uses local `pct` and `qm` commands and requires a SOCward CT on this node. A standalone server can use the server helper but cannot use these Proxmox commands directly.

**Optional host sender** — Skip these commands if you only want VM sensors. “No sample” means SOCward has no host measurement. Proxmox API inventory works independently. Alternatively use **Integrations → Your sources → Proxmox host** for a generated command. The sender reads local infrastructure data as root. Add the Proxmox inventory source under Integrations too, with a matching node name.

**Already reporting?** To update the host without changing its key, choose **Update existing sender** in the host guide or run `python3 soc-sensor.py refresh-host` from the verified deploy directory on the Proxmox node. Check `journalctl -u socward-metrics.service -n 8 --no-pager` for a new `pve sample delivered`. This version uses device-mapper counters and local LXC filenames to avoid lock errors under systemd. Leave the service protections enabled.

**First installation or missing receiver key after rebuilding the CT** — Use **Install or reconnect** or the block below once. It replaces the host key.

```bash
apt-get update && apt-get install -y python3-cryptography &&
/usr/bin/python3 -c 'import cryptography' &&
python3 soc-sensor.py host "$CT" "$URL" &&
systemctl is-active socward-metrics.timer
```

Wait for a new [host sample](#check-sensor-delivery) before diagnosing errors from earlier runs.

### VM sensors

Use the host preparation above first. Install at most one role per VM and one sender per role per SOCward server. A new installation replaces that role's receiver key. For existing senders use the refresh commands below.

**In Proxmox** — Enable QEMU Guest Agent in each sensor VM's Options. If the guest channel is missing, schedule a full stop and start of that VM.

**Inside each Debian or Ubuntu sensor VM** — Use the following block as a user with sudo access. If logged in as root, omit `sudo`. Verify the receiver from each VM. With native HTTPS, copy the verified public root.crt to the current directory on each VM using a trusted channel first. Compare `sha256sum root.crt` with the server console. No global trust change is needed.

```bash
sudo apt-get update && sudo apt-get install -y qemu-guest-agent python3-cryptography ca-certificates curl &&
sudo systemctl start qemu-guest-agent &&
systemctl is-active qemu-guest-agent &&
/usr/bin/python3 -c 'import cryptography' &&
read -r -p "SOCward receiver origin: " RECEIVER &&
if [[ "$RECEIVER" == https://* && -f root.crt ]]; then
  curl --cacert root.crt -fsS "$RECEIVER/healthz"
else
  curl -fsS "$RECEIVER/healthz"
fi
```

- **Suricata VM** — Check `systemctl is-active suricata` and `sudo ls -l /var/log/suricata/{eve.json,stats.log}`. Enable EVE alerts and cumulative capture counters in Suricata if absent.
- **Indexer VM** — Check `/etc/wazuh-indexer` exists. Prepare a restricted indexer account with read access to `wazuh-findings-v5-*` and permission to list Alerting plugin alerts. For per-agent vulnerabilities also allow reading `wazuh-states-vulnerabilities-*`. Missing indices or unsupported mappings can leave totals unavailable. The manager account is separate.

Expect `active`, no Python error and two `ok` values. Stop if a command fails. A successful health check alone only verifies connectivity.

**Back on Proxmox** — Open **Integrations → Tools and data collection → Wazuh** or **Suricata** and use its generated block once per role, or use the manual commands below. Do not run both paths. The server updater does not replace scripts saved in your home directory.

### Download the sensor installer

**Manual path** — In the host Bash session with `CT` and `URL` set above, download this guide's exact installer into a unique file. This works from any directory. Review the [pinned code](https://github.com/a22tech/SOCward/blob/9e764908a95ccc148538ae6be3120b0a6f11edbd/deploy/soc-sensor.py) before running as root.

```bash
file=$(mktemp /root/soc-sensor.XXXXXXXX.py) &&
curl -fsSL --proto '=https' https://raw.githubusercontent.com/a22tech/SOCward/9e764908a95ccc148538ae6be3120b0a6f11edbd/deploy/soc-sensor.py -o "$file" &&
echo "757a534afae53004553a23b7ed1e2e9f917feea93d0cc7df7045bd1750ece6dc  $file" | sha256sum -c - &&
python3 "$file" --help
```

Look for `OK` and help listing both `install-ids` and `install-index`. Stop if either is missing. For an existing sender, skip to [update or reconnect](#update-or-reconnect-a-sender). For new VM installations, in the same shell choose one or both roles. Check IDs with `qm list`. Each guest agent ping must succeed. The installer sends the script and key through the guest agent and stores the corresponding key inside the CT.

```bash
read -r -p "Suricata VM ID: " IDS
echo "757a534afae53004553a23b7ed1e2e9f917feea93d0cc7df7045bd1750ece6dc  $file" | sha256sum -c - &&
qm agent "$IDS" ping && python3 "$file" install-ids "$CT" "$URL" "$IDS"
```

```bash
read -r -p "Wazuh indexer VM ID: " INDEX
echo "757a534afae53004553a23b7ed1e2e9f917feea93d0cc7df7045bd1750ece6dc  $file" | sha256sum -c - &&
qm agent "$INDEX" ping && python3 "$file" install-index "$CT" "$URL" "$INDEX"
```

**Check the result before changing machines.** Expect `Configured ids on VM …` or `Configured index on VM …`, then the installed path and `timer active`. A silent return is not success. Older scripts ignore unknown commands even with exit code zero. Use the verified download above. If you see `command not found` on a guest, check `ls -l /usr/local/sbin/{socward,rackward}-metrics`. If neither exists, check the selected VM and the host output. Reinstalling rotates keys.

**Inside the indexer VM only** — For first-time credentials, use the exact setup command printed on Proxmox. After installation or migration use `sudo /usr/local/sbin/socward-metrics setup`. Enter the local TLS hostname without scheme or port (the sender uses HTTPS on 9200), CA path (default `/etc/wazuh-indexer/certs/root-ca.pem`), restricted username and password. Credentials stay on this VM.

[Check delivery on each sender](#check-sensor-delivery) and confirm a fresh timestamp before adding another role.

### Update or reconnect a sender

Use this decision for each role independently. A rebuilt CT can have the same ID and IP but new credentials.

| Situation | Action on the Proxmox node |
| --- | --- |
| Working sender, code update or legacy name | **Update existing sender**. Run the matching refresh command below. |
| New sender, lost receiver key, new receiver URL or intentional key rotation | **Install or reconnect** for just that role. A refresh cannot recreate missing receiver keys. |
| Same receiver and same working sender after a server update | Check the changelog and current timestamps. Leave it running unless an update is needed. |
| Manager API error | Check the [server helper](#server-helper) inside SOCward. None of the three commands below configure the manager. |

For a switch to native HTTPS on the same host, use **Update existing sender** while the original HTTP port is reachable. If that port is already closed and the sender has no certificate stored, use the HTTPS reconnect path for that role.

**Before reconnecting**, confirm the CT with `pct list` and VM IDs with `qm list`. On the node, [download and verify the installer](#download-the-sensor-installer) to set `file` in this shell. If you have disconnected, repeat the download. Never use an unverified copy left in your home directory.

For example, with the IDs above, **choose one command** from the appropriate column. Replace all example values. The last column changes that role's key on the sender and in the CT. Wait for the next timer run after installation.

| Role | Update existing sender | Install or reconnect |
| --- | --- | --- |
| Host | `python3 "$file" refresh-host` | `python3 "$file" host 230 https://192.168.10.30` |
| Suricata | `python3 "$file" refresh-ids 231` | `python3 "$file" install-ids 230 https://192.168.10.30 231` |
| Wazuh indexer | `python3 "$file" refresh-index 232` | `python3 "$file" install-index 230 https://192.168.10.30 232` |

Refresh migrates the standard `rackward-metrics` executable, configuration and systemd units to `socward-metrics`. It preserves the key, destination and index credentials. Protect `/etc/socward-metrics/previous-install` as it contains the old secrets. If both layouts exist, inspect them before continuing. Updating only the web server leaves remote senders unchanged. In Integrations choose **Update existing sender** for a verified refresh command. To stop a sender, disable its timer on that machine with `systemctl disable --now socward-metrics.timer` using its installed name.

### Check sensor delivery

On **each sender** (host, Suricata VM or indexer VM), run as root. If using a normal account, prefix the journal command with `sudo`.

```bash
systemctl is-active socward-metrics.timer
journalctl -u socward-metrics.service --since "5 minutes ago" -n 25 --no-pager
```

Look at the **newest** run after two minutes. Confirm the final word is `https` for a native HTTPS receiver. Expect `pve sample delivered`, `ids sample delivered` or `index sample delivered` respectively. The one-shot service normally prints `Deactivated successfully` between runs. On an older installation check `rackward-metrics.timer` and `rackward-metrics.service` until migration succeeds. For manager status, check `socward-sensor.timer` and `journalctl -u socward-sensor.service -n 20 --no-pager` inside the CT.

Open **Command center** or **Security**. Click a status card for details on the same page. **Reporting** means a recent measurement arrived. Check a known counter or agent as well. **No sample** means no measurement is available, even if the Proxmox API inventory works. **Stale** means a reading is no longer fresh (about three minutes). **Review** signals an error or stopped engine. Use the troubleshooting link when offered. Zero alerts and no data are different states.

For receiver errors, run this **inside the SOCward CT as root**. It checks access without showing secrets. Ignore roles you never installed.

```bash
for role in pve ids index; do
  key="/etc/socward/soc-$role.key"
  if [ ! -e "$key" ]; then echo "$role missing"
  elif runuser -u socward -- test -r "$key" && [ "$(stat -c %s "$key")" = 32 ]; then echo "$role readable"
  else echo "$role check permissions or length"
  fi
done
```

| Symptom | Next check |
| --- | --- |
| `apt-get` permission denied | Use sudo for **both** package commands or run as root. A healthy web response does not confirm package installation. |
| No installer output or missing `socward-metrics` | Check the pinned download, `--help`, VM role and `qm agent VM_ID ping` on Proxmox. Check the old service name on the VM. |
| Sender HTTP 404 | Verify the origin and forwarding of `/lab-sample/<role>`, password authentication, and the role file above. If missing after a rebuild, reconnect only that role. |
| Sender HTTP 403 or 409 | Check clock sync and duplicate senders first. 403 can mean a mismatched key or an invalid timestamp. 409 means the receiver already has an equal or newer timestamp. |
| Manager unavailable | Verify the URL on 55000, API permissions, TLS name and CA access by `socward-sensor`. Indexer access on 9200 uses a separate reader. |
| `lxc-info` read-only lock error or `File locking initialisation failed` | Refresh the host sender. Keep `ProtectSystem=strict`. Inspect the next run. Check access to `/etc/pve/local/lxc` and `dmsetup status --target thin-pool` if warnings remain. |

Never paste a key, token, password, signed artifact URL or the contents of credential files into a support request.

### OpenWrt DNS helper

This optional feature can change DNS for all clients using the router. Skip it for read-only discovery. Keep a separate restricted account, management access and router backup. Pause other edits. The helper shipped in v3.6.0 is unchanged from v3.1.1.

**Already installed?** On OpenWrt run `sha256sum /usr/libexec/rpcd/socward.dns` and `ubus -v list socward.dns`. If the digest is `3a9c98d5f377664063f143386b381d760704ae01b7af7355fb609d4b6946734d` and both methods appear, skip router installation. Keep your existing account and pin. For an older file, use the update block below.

**New installation** — From the verified package directory on a machine with SSH access to the router, transfer the helper. Confirm the SSH host key independently.

```bash
read -r -p "OpenWrt management IP: " ROUTER
sha256sum source/deploy/socward.dns
scp -O source/deploy/socward.dns "root@$ROUTER:/tmp/socward.dns"
ssh "root@$ROUTER"
```

**On OpenWrt** — Run `sha256sum /tmp/socward.dns` and compare both hashes to the digest above. Stop on mismatch. Confirm `uci show dhcp | grep '=dnsmasq$'` shows exactly one instance. Require HTTPS /ubus, rpcd, UCI, jsonfilter, dnsmasq, flock, mktemp, nslookup and uhttpd. Restarting rpcd may sign you out of LuCI.

Run once in an interactive root shell on the router. This creates a separate account whose only custom write permissions are the two plugin methods. Use a unique random password and store it privately. Use a separate terminal for the application setup.

~~~sh
(
set -e
test -s /tmp/socward.dns
command -v flock
/etc/init.d/dnsmasq running
nslookup -type=A -retry=1 -timeout=1 localhost. 127.0.0.1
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

**Existing router with an older helper only** — Skip this block for a fresh installation. Keep the existing login. This updates only the plugin file.

Pause DNS actions and let any earlier requests finish. Run this as root on OpenWrt with console access. It checks the v3.1.1 file, a local DNS lookup and the required commands, then saves a temporary backup and replaces only the helper. It does not reload DNS or change your block list. If the hash does not match, stop and check the version.

~~~sh
(
set -e
p=/usr/libexec/rpcd/socward.dns
test -x "$p"
command -v flock
command -v jsonfilter
/etc/init.d/dnsmasq running
nslookup -type=A -retry=1 -timeout=1 localhost. 127.0.0.1 | grep -E '^Name:[[:space:]]+localhost\.?[[:space:]]*$'
changes=$(uci changes dhcp)
test -z "$changes"
for f in /proc/[0-9]*/cmdline; do
  cmd=$(tr '\000' ' ' 2>/dev/null < "$f") || continue
  case "$cmd" in *socward.dns*) echo "Helper active. Wait for it to finish."; exit 1 ;; esac
done
backup=$(mktemp -d)
wget -O "$backup/helper" https://raw.githubusercontent.com/a22tech/SOCward/12efcecab40d8fa50666423f9b7e5f7812737c85/deploy/socward.dns
echo "3a9c98d5f377664063f143386b381d760704ae01b7af7355fb609d4b6946734d  $backup/helper" | sha256sum -c -
sh -n "$backup/helper"
cp -p "$p" "$backup/original"
echo "Temporary backup in $backup/original"
cp "$backup/helper" "$p.new"
chmod 755 "$p.new"
mv "$p.new" "$p"
sha256sum "$p"
ubus -v list socward.dns
)
~~~

The old /tmp/socward-dns.lock directory may remain after a timeout. Leave it alone. The new helper uses a kernel lock in /var/lock and a fresh UCI staging directory per request. A leftover lock file does not mean a process still holds the lock. Never delete an active lock file.

**Inside the SOCward server** — For a new connection, have Python 3 installed and enter the router IP, SHA-256 fingerprint (hex digits with optional colons, without the label) and dedicated password. A migrated `/etc/socward/dns-action.json` needs no replacement unless the credentials or pin changed.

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
fd=os.open("/etc/socward/dns-action.json",os.O_CREAT|os.O_EXCL|os.O_WRONLY,0o600)
with os.fdopen(fd,"w") as f:
    json.dump(dict(Router=router,User="socward-dns",Password=pw,Pin=pin),f)
    f.flush()
    os.fchown(fd,0,grp.getgrnam("socward").gr_gid)
    os.fchmod(fd,0o640)
PY
~~~

Sign in with a password and open **Security → DNS controls** or a live investigation. Choose Block or Unblock, check the exact hostname and scope, and retype it. If the panel says Disabled, check that the service can read the configuration file above.

Use an unimportant test hostname that you control. Compare the configured resolver's A and AAAA responses before and after the operation. Check the exact hostname and a child name. A successful configuration change does not prove a client used that resolver. Cached answers, established connections and alternate resolvers can bypass the block.

**Security → DNS controls → Unblock** removes a matching address entry only if its socward_block marker exists. Leave manually managed rules outside this mechanism. If changing a managed rule manually, remove its ownership marker as well. If a timeout or unknown outcome occurs, inspect UCI and DNS before retrying. Check for pending edits and compare the prior masked version in Configs. The action log keeps the newest 500 requests, including unknown outcomes. It is local and mutable. Move dns-action.json out of the service directory to disable new requests, then revoke the dedicated router login. Existing rules remain until explicitly removed.

## Updating

**What updates together?** The GitHub button installs a server executable on request. The [server helper](#server-helper) itself needs the matching `lab.py` and `lab-install.sh` if those change. Reinstall them together inside the server. [Host and VM senders](#update-or-reconnect-a-sender) and the [router plugin](#openwrt-dns-helper) have separate update paths. A push to GitHub does not restart your lab.

**OpenWrt DNS controls** · After the server update, [check the router helper separately](#openwrt-dns-helper) before blocking or unblocking domains. Keep the existing account and certificate.

On Proxmox, find the existing ID with `pct list`, then use `pct enter <ID>` to work **inside that container**. No second guest is needed. From v2.10 through v3.6.0 the database stays on schema 64. A compatible sensor continues to send samples. Temperature history begins when the new app sees a fresh reading for a uniquely matched node.

### First upgrade from the rackward service

Take a guest snapshot and allow space for two additional copies of the data. Use the [verified v3.6.0 package](#get-the-package) inside the existing guest. The previous binary-only updater cannot migrate service names. From the extracted directory run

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

For first-time setup, follow [Server helper](#server-helper), including the file transfer if using a CT. When ready, use the Settings button **or** trigger the update from the shell.

```bash
sudo systemctl start socward-lab.service
sudo cat /run/socward-lab/update.json
sudo journalctl -u socward-lab.service -n 25 --no-pager
```

To check which build was installed by the helper, run `sudo cat /var/lib/socward-updater/run` and compare the number to the GitHub Actions run ID. The file appears after the first successful helper installation. Multiple builds can report the same version. **Already current** refers to the saved run ID. A successful review build, tag or manual workflow run does not qualify.

The helper checks the workflow, repository, branch, successful push, artifact identity, digest and binary checksum. It records the installed run ID and restarts the service when the executable changes. It updates the executable only. To change the helper itself, review and install the new helper scripts separately.

### Option B · Manual update or a specific build

[Download and verify](#get-the-package) the desired successful main build in a new directory. Check database compatibility before using an older release. Run the matching installer inside the existing machine.

```bash
sudo bash source/deploy/install.sh --binary "$PWD/socward"
/usr/local/bin/socward version
systemctl is-active socward.service
python3 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:8080/healthz',timeout=5).read().decode())"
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

For timers, missing samples, receiver keys and HTTP errors, see [Check sensor delivery](#check-sensor-delivery).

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
