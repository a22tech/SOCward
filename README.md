<p align="center"><img src="web/public/socward.svg" width="82" alt="SOCward shield"></p>

# SOCward v2.6

Try **Command center / Security / Run simulation** to explore synthetic TLS, DNS and host evidence without contacting third parties. Search release history under **Settings / Changelog**. [Refresh both guest sensors](deploy/SOC.md) after upgrading.

**Plan, document and monitor a home lab in one place.** Follow an IDS alert to an asset, its switch port and the firewall policies around it.

[Home lab guide](HOME-LAB.md) · [Installation and migration](LAB.md) · [Sensor guide](deploy/SOC.md) · [Changelog](CHANGELOG.md) · [Linux builds](https://github.com/a22tech/SOCward/actions/workflows/lab.yml)

[Security policy](SECURITY.md) | [Roadmap](ROADMAP.md) | [Contributing](CONTRIBUTING.md)

## Review changes and capacity

Documentation shows observed configuration revisions, previous masked files, diffs and a filtered timeline export. Infrastructure shows guest RAM and CPU percentiles and local database usage. [Optional OpenWrt DNS actions](deploy/DNS.md) require a separate restricted account. All existing network collectors remain read-only.

## Investigate a Suricata alert

Choose **Investigate** on an alert to inspect the packet, TLS server name, certificate, DNS queries, other clients and nearby Wazuh findings. Read the [sensor update and privacy notes](deploy/SOC.md#alert-investigation) before enabling the extra data. Third-party lookups are optional.

## Start with the Command center

| View | What you can investigate |
| --- | --- |
| Overview | Lab status, tool shortcuts, digital rack, applications and integration health |
| Topology | Generate an SVG or PNG architecture sheet from Map, with optional dashed plans |
| Documentation | IP assignments, change journal, versioned inventory, network timeline and configuration exports |
| Wi-Fi | Controller clients by SSID, signal and rates when available |
| Investigate | Search recent signals by host, IP, source or rule, then inspect matching inventory and configurations |
| Security | Suricata capture, Wazuh agent status, findings, alert totals and vulnerability counts |
| Network | OpenWrt zone rules, changes, Cisco MAC tables by VLAN, port rates, PoE and wireless station data where available |
| Infrastructure | Proxmox guests, filesystem capacity and forecasts, backups, TLS, optional storage and snapshots |
| Devices | Asset context, sensor matches, services, rack position and network paths |
| Dependencies | Interactive outage impact for devices and services |
| Integrations | Reporting status, errors, setup instructions and connection management |
| Wallboard | Full-screen operations view |

The original discovery, inventory, topology, racks, service checks, logs and configuration history remain available. Existing start pages and navigation choices are preserved.

## Data boundaries

Keep the dashboard on a trusted network behind authenticated access. Command center requires a password session. Use read-only credentials and verified TLS. Sensors send selected metadata, including private IPs and rule names, to your own server. External notification destinations are optional.

The investigation queue is a sampled 24-hour view, not an archive. Priorities are display hints. IP and name matches can be ambiguous. Check the original logs and firewall evaluation before responding. SOCward does not isolate endpoints or change firewall rules.

## Provenance

Derived from [Bestbow35/Rackward v1.20.0](https://github.com/Bestbow35/rackward/tree/v1.20.0) via [a22tech/rackward lab.6](https://github.com/a22tech/rackward/commit/bf9cc3cd5635bc2a174ef059b47573b270712272). Modified by a22tech on 2026-12-27. SOCward is independent of the upstream maintainers. Upstream names remain in compatibility paths, notices and historical documentation.

Distributed under the [GNU Affero General Public License](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.txt). Provide users of a modified network deployment with the corresponding source.
