# Home lab guide · SOCward 2

For installation, sensor setup and upgrades, start with [LAB.md](LAB.md). For publishing builds, see [RELEASING.md](RELEASING.md).

Open **Command center** in a password session. Existing start pages and sidebar choices are preserved. In Settings you can select the start page. All views use the same inventory and source configuration.

## Build a plan before buying or deploying

1. In **Map → Add → Planned device**, choose a role, enter a name and optionally record an address, VLAN, parent and port. The parent can be another plan.
2. Drag the dashed header to move it. Click its name to edit. Use the planned counter to hide, locate or remove plans. Removing a parent detaches its planned children.
3. When you deploy, wait for the real asset to appear and check its identity. Reassign child plans before removing the draft. There is no automatic merging by IP.
4. Choose **Map → Blueprint** or **Command center → Topology**. Toggle clients and plans, then export SVG for editing or PNG for a report. Layout is generated from topology relationships, independently of manual positions. The main tree draws a single parent per node, suppresses redundant paths and includes known guest relationships. The live map retains the full link graph. Large diagrams are scaled for PNG.

Plans persist on the SOCward server in /var/lib/socward/socward-plan.json. Include this file with application backups. Edits are checked against the version opened. Reload if another session changed the plan. There is a limit of 250 planned assets. Plans have no effect on discovery, address reservations, configuration, alerting or availability. They require a signed-in password session.

## Document the lab

- **Documentation** generates a Markdown inventory of assets, addresses, DHCP pools, VLANs, ports, cables, services, rack positions, plans, explicit zone permissions, configuration references and up to 200 recent network events. Check source availability before capturing a revision.
- **Save inventory revision** writes to the dedicated SOCward inventory note. Keep that title and use separate notes for your own text. Open Notes to compare previous versions. Use Markdown export if an inventory exceeds the note size limit.
- **Record a change** attaches an entry to an asset or the lab. Include the old value, assigned address, motivation, verification and rollback. Network timeline combines recent events, observed configuration changes and saved note updates. Notes and attachments can be exported separately.
- **Configuration backup** downloads masked snapshots for sources reporting configurations. Download a prior version or compare it in Configs. Switch history records stable SNMP fields such as labels, native VLANs, tagged VLANs and bonds. It cannot reconstruct an entire IOS running configuration. OpenWrt and Proxmox guest histories depend on their respective configuration sources. The network state export includes observed ports, VLANs and explicit firewall rules. Keep independent native backups for full recovery. You can attach sanitized manual configurations to device notes.

## Explore connections

- **Network** shows VLAN membership, switch paths and the OpenWrt zone matrix. Select a matrix cell to inspect the rule scope. SOCward associates a VLAN with a zone when an OpenWrt network in that zone reports a matching numeric interface suffix. Confirm the association on the router. The matrix describes explicit rules only. It cannot prove reachability.
- **Dependencies** lets you select a device or service and follow downstream dependencies. Select a child to explore it.
- **Devices** combines current addresses and VLANs, associated services, rack positions, direct exposure references, firewall IP matches, agent status, recent IDS activity and an impact view. Dependencies are inferred from available relationships. Shared-port traffic is not per-device traffic.
- **Wi-Fi** shows controller clients by SSID and access point, signal, VLANs and rates when available. Inferred clients on a trunk are not confirmed associations.
- **Infrastructure** contains guest usage, storage, backup coverage, certificates and forecasts. Open Digital rack for the existing interactive rack editor.
- **Integrations** lists supported connectors, recent runs and optional sensor status. Customize internal tool shortcuts here. They are browser-local links, not credentials. The command center and Device 360° reuse them.

All regular exports contain private network information. Review them before sharing. The separate Showcase feature handles anonymized map pictures. Avoid passwords, tokens and key material in plans, shortcuts or documentation.
