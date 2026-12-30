# SOCward integrations

Start with the [installation steps](../LAB.md#helpers-and-sensors) for prerequisites and commands. See [sensor diagnostics](../LAB.md#check-sensor-delivery) for missing samples or HTTP errors.

## Manage an existing sender

Open **Integrations → Your sources → Sensors and data collection**. Look for the last sample time and connection. Click **Update sender** to keep an existing key. Wazuh manager is a separate API reader managed inside the container. A missing sample does not prove that the sender is new. Check the timer before provisioning a replacement.

For an [HTTP to HTTPS migration](../LAB.md#local-https), keep the old port open until the next two sender cycles have completed. A v3.3 refresh of an existing protected unit with no StateDirectory installs a small systemd drop-in for certificate storage. It leaves local overrides in place. If you have configured a different StateDirectory, inspect the unit before adapting it. Verify the newest journal line ends in `sample delivered https`.

## Proxmox host measurements

The host sender reads active thin-pool counters with `dmsetup status --target thin-pool`. Device-mapper names can differ from LVM names. It lists local container IDs from filenames in `/etc/pve/local/lxc` and queries the Proxmox snapshot API for each guest. Keep `ProtectSystem=strict` enabled.

For an existing, connected sender, use **Update existing sender** in the [host setup guide](../LAB.md#proxmox-host-sensor). Run the generated block on the Proxmox node. Check the latest service run for `pve sample delivered`. No VM sender update is required for this fix.

## Inventory and wireless clients

A manually drawn AP can share its inventory address with an observed record. Review this under IP addresses, then open the AP and select Edit inventory. Confirm the AP address independently of its controller. Keep manual and observed records separate. Switch inference does not supply radio metrics.

## Updating existing guest sensors

After updating the application, use the verified matching deploy/soc-sensor.py on Proxmox. Replace the placeholders with guest numbers. Existing installations only.

~~~sh
python3 soc-sensor.py refresh-ids IDS_VM_ID
python3 soc-sensor.py refresh-index INDEXER_VM_ID
~~~

Both refreshes check the guest role and preserve credentials. The rule counts need local suricatasc access. Missing statistics do not indicate an empty ruleset. EVE sampling covers up to 20 alerts per 2 MiB tail. The receiver deduplicates up to 100 hits for display over 24 hours. An inactive sensor can leave an older sample on disk until the next report. Use native logs for complete history.

Security separates the latest 15 OpenSearch monitor alerts from the latest 15 Wazuh findings. Missing monitor access does not imply zero alerts. Under Security, choose Run simulation, enter training.example.org and simulate a block. Repeat to undo. Preview links stay local in the exercise. [Live DNS actions](DNS.md) are optional.

## Read the dashboard

- **Guest resources** uses Proxmox inventory for CPU and memory. For VM disk usage, enable the QEMU guest agent in Proxmox, run it inside the guest and verify `qm guest cmd VM_ID get-fsinfo` on the host. An unknown disk has no usable measurement. A root disk forecast requires a reading for `/`.
- **Wazuh agents** uses a manager API reader with `agent:read`. Configure its HTTPS URL, account and trusted CA with `sudo /usr/local/sbin/socward-lab setup` inside the SOCward guest. Agent status and indexer totals have separate credentials.
- **SOC health** counts guest, agent, API, file system and available Suricata checks. Missing measurements can be excluded. A perfect score can coexist with an unavailable sensor.
- **Suricata and Wazuh totals** require the optional sensors below. If you already have working lab.4 sensors, upgrade them for the extra fields below. The dashboard translates their known error messages.

## History and forecasts

The service runs background checks once per minute even with the browser closed. History begins at installation and is stored in /var/lib/socward/soc-history.json. Each graph retains up to seven days or 2100 points. Only positive growth over at least a day produces an estimate. A gap longer than two hours suppresses it. Log growth measures the net size of the log directory, including rotation.

## Notifications

Under Alerts add one target per desired channel. Use the exact names soc-ntfy, soc-telegram and soc-discord with the corresponding service. Naming a target this way opts it into SOC messages immediately. Use a private authenticated topic or private chat and enter secrets via HTTPS or an SSH tunnel. Destinations receive names, mount paths and incident states. Use the built-in test for each channel. Avoid duplicate general health rules on those targets.

The SOC loop records transitions, including disconnected agents, API failures, stopped Suricata, disk at 80% and critical disk at 90%. It sends recoveries after a fresh healthy sample. Removing a target stops its sends. Existing conditions may predate a target. Delivery retries up to four attempts and requires network access. The separate Health page retains its configured thresholds.

## Optional Linux sensors

Open **Integrations → Tools and data collection → Wazuh** or **Suricata** for the setup commands. To add just one sender, run one of these from the verified deploy directory on Proxmox.

    python3 soc-sensor.py install-ids CT_ID SOCWARD_URL SURICATA_VM_ID
    python3 soc-sensor.py install-index CT_ID SOCWARD_URL WAZUH_VM_ID

To update an existing sender without rotating its key use `refresh-ids SURICATA_VM_ID` or `refresh-index WAZUH_VM_ID` with the same script. Refresh automatically migrates rackward-metrics to socward-metrics, preserving the key, receiver and index credentials. The host uses refresh-host. Manager agent status is configured separately via `sudo /usr/local/sbin/socward-lab setup` inside the SOCward container.

On both Debian or Ubuntu VMs verify that /usr/bin/python3 -c 'import cryptography' works. If missing, install python3-cryptography with apt. The sensors require synchronized clocks and reachability to SOCward's existing web port. Measurements can include internal addresses, agent names, log file names and alert metadata. Restrict access to SOCward and its data directory. The receiver accepts short, authenticated AES-GCM messages with per-VM keys. No listener is opened on either guest.

Download [soc-sensor.py](soc-sensor.py) from this directory. For the SOCward script with LF line endings, compare `sha256sum soc-sensor.py` with `d23e9c882340a95ce2aeba4c0972541bcd67acc720b83250fcd77ad8ddfb3ffd`. On the Proxmox host as root, substitute your own IDs and URL in the following command.

    python3 soc-sensor.py pve CT_ID SOCWARD_URL SURICATA_VM_ID WAZUH_VM_ID

The installer uses qm guest exec with stdin to install the script and systemd service and timer inside both guests. It generates fresh sensor keys and copies them into /etc/socward/soc-{ids,index}.key in the CT. Rerunning rotates keys. It does not reboot the guests or modify firewall rules. Logs are available with journalctl -u socward-metrics.service. After three minutes the sample is stale. Check its timestamp and sender logs.

Suricata reads systemctl status, /var/log/suricata/stats.log and directory size. Enable cumulative Total counters for capture.kernel_packets and capture.kernel_drops. An omitted zero counter appears as unknown.

Wait for the installer to print the configured VM, executable path and active timer. A silent exit can mean an outdated script. Follow the [verified installation steps](../LAB.md#vm-sensors). On the Wazuh indexer VM use the printed setup command. It uses sudo /usr/local/sbin/socward-metrics setup after installation or migration. Use the TLS name on the local indexer's certificate and its CA. This requires a separate indexer reader scoped to read wazuh-findings-v5-* and list alerts via the Alerting plugin. Avoid administrative credentials. The manager API reader cannot provide this access. Only the local VM holds the indexer credentials in /etc/socward-metrics/index.json (root 0600). Findings are matching documents over 24 hours. Alerts are distinct visible monitor alerts started in that window, grouped by severity, with a 10,000 row scan limit. Missing privileges, incomplete responses or unavailable plugins can result in unknown totals.

To stop a sensor run sudo systemctl disable --now socward-metrics.timer on its VM. Remove the corresponding receiver key in the container to revoke it. Local config and history persist until removed. Follow [recovery](../LAB.md#recovery) and check sensor compatibility before rolling back.

## Additional SOCward measurements

Update the server first. For working senders, use [refresh](../LAB.md#update-or-reconnect-a-sender) to preserve keys. Reconnect only the affected role when a receiver key is missing or needs rotation. The Wazuh sensor sends up to 15 finding summaries from the last day with selected timestamp, host, rule title and severity fields. Mappings vary by installation. The IDS sensor reads up to 20 alerts from the last 2 MiB of eve.json, including source and destination IPs, signature and severity. Last packet activity means the last observed increase. A Wazuh finding timestamp measures the latest matching document. Per-agent vulnerability totals require read access to wazuh-states-vulnerabilities-* and compatible fields.

For optional host storage and snapshot monitoring, verify python3-cryptography on the Proxmox host and review the script before running as root. The host needs access to SOCward's web port. The same timer and service names are used on the host. Revoke its key at /etc/socward/soc-pve.key inside the CT.

    python3 soc-sensor.py host CT_ID SOCWARD_URL

## Network and policy

Allow two successive scans for rates. Cisco station data requires a compatible controller and a separate read-only SNMPv3 source with a name beginning with `wlc-`. Missing counters or unsupported MIBs can leave fields empty. Observed duration starts when SOCward sees the station. Port-based groups remain estimates.

Optional settings go in /etc/socward/lab.json on the SOCward guest. Keep the file readable by the service and writable only by root.

    {"Probe":"","IdleMinutes":10,"SnapshotDays":7,"IgnoreAgents":[],"Expected":{"guest>management":"none","primary>security":"limited"}}

Use your own zone names. The expected values none, limited and open describe explicit forwarding and accept rules. The comparison omits custom chains, rule ordering and defaults. It cannot verify effective reachability. Leave Probe empty to disable ping or supply one approved IP and ensure the service can run ping. Backup status does not establish restore success.

## Alert investigation

Update SOCward first. On the Proxmox host, use the matching deploy/soc-sensor.py from the verified source archive. For an existing IDS sensor run **python3 soc-sensor.py refresh-ids VM_ID**, replacing VM_ID with the Suricata guest number. This requires the QEMU guest agent. The guest saves the previous script alongside the new one and retains its receiver, key and timer. It attempts to restore the previous script on service failure. Check socward-metrics.service in the guest if delivery fails.

The sensor reads the latest 2 MiB of eve.json. It sends at most 20 alerts and drops older ones to stay within the encrypted payload budget. For TLS enrichment, enable EVE extended TLS logging. Separate TLS records must match the flow ID, protocol and endpoints in either direction. A certificate subject alone does not establish a requested hostname. DNS queries must match the SNI and an endpoint in the five minutes before the alert. Encrypted DNS, missing logs and rotation can leave gaps.

Flow counts cover matching TLS records in the sample within a day of the alert. At most six observations, twelve client addresses and four DNS queries are shown. Client addresses use the source of each TLS record. The current inventory maps IPs to names. Wazuh summaries within 15 minutes on either side match endpoint IPs, device names or hostnames. Check timestamps and leases before attributing activity. Optional local ASN lookup requires the Python maxminddb module and /usr/share/GeoIP/GeoLite2-ASN.mmdb on the IDS guest.

Review sensitive fields before sharing screenshots. SOCward never submits alerts for scanning. Confirming a lookup opens the chosen provider with just the selected hostname or IPv4 address. A syntactically valid domain can still be private. ANY.RUN and Browserling open their home pages. A manual submission there may visit a target or publish information.

### Before using Update from GitHub

The [server helper](../LAB.md#server-helper) runs on request and replaces only the executable. It checks the local service at `http://127.0.0.1:8080/healthz`.
Keep that address reachable on the installation host if you use the helper.
A custom listen port or an address that excludes loopback can cause an otherwise healthy update to roll back.
Use a trusted HTTPS reverse proxy for browser access, configure the external HTTPS base URL and restrict direct access to the application port. Restrict access before creating the first account.
