<p align="center"><img src="web/public/socward.svg" width="82" alt="SOCward shield"></p>

# SOCward

**SOCward is a self-hosted dashboard for monitoring, documenting and securing a home lab.** It connects your device inventory and network map with Proxmox resource usage, Suricata alerts and Wazuh findings.

When a phone triggers a network alert, you can look up the device, check which domain it contacted and see whether other clients made the same request. When you need another VM, you can try different memory allocations before changing anything on the host.

**[Try the live demo](https://a22te.ch/socward)** · [Offline demo](#offline-demo) · [Watch the tour](docs/showcase/tour.gif) · [Install SOCward](LAB.md#fresh-installation) · [Changelog](CHANGELOG.md) · [Code assessment](#v29-code-assessment)

![Dashboard with a daily briefing, device count, security posture, free memory and host performance](docs/showcase/dashboard.png)

## v2.9 code assessment

Reversing two Wazuh records used to change the critical finding count for the same device. We reproduced the error and tested the fix. The assessment also walks through incomplete security scores, missed Suricata drops and conflicting capacity advice.

**[Download the HTML assessment](https://github.com/a22tech/SOCward/raw/refs/heads/main/docs/code-assessment-v2.9.html)** and open it locally. It works offline. The evidence links open GitHub.

[HTML source](docs/code-assessment-v2.9.html) · [Reviewed changes](https://github.com/a22tech/SOCward/compare/c7d3e2db98e69fc3aad8f5fcde5f4c48f4174c5d...d2553870f648510a6f8d16c6d4ab056478183dd9) · [Test run](https://github.com/a22tech/SOCward/actions/runs/52403854879)

## Live demo

[Open SOCward in your browser](https://a22te.ch/socward) and explore **Orion Lab**, a fictional network with sample devices and events. No download or sign-in required.

## Offline demo

Prefer to run it locally? [Download SOCward-demo.html](https://github.com/a22tech/SOCward/raw/refs/heads/main/docs/showcase/SOCward-demo.html) and open the file in your browser. The offline demo simulates changes and resets on reload.

## Showcases

### Why did a guest phone trigger an alert?

![Suricata investigation linking a guest phone to a DNS query, TLS connection and Wazuh finding](docs/showcase/alert.png)

Open **Security** and select **Suspicious certificate pattern**. The phone queried `training.example.org` and used the same name in a TLS connection. Check the six observations and the related Wazuh finding before deciding whether the device needs further investigation.

### Did the DNS block take effect?

![Notifications showing a confirmed dnsmasq block, a disk warning and a router configuration change](docs/showcase/notifications.png)

Select **Simulate block** in the investigation, then open **Notifications**. Choose **Blocked via dnsmasq** to review the rule under **DNS controls**. Marking the notification as read leaves the rule in place.

On a live system, [OpenWrt DNS actions](deploy/DNS.md) require a separate restricted account. In v2.9, a notification confirms a saved rule. Verify the DNS response separately on a client using that resolver. If the result is uncertain, check the router before retrying.

### What would go offline if the switch went down?

![Network map connecting an OpenWrt router to a Cisco switch, an access point, a Proxmox host and a desktop](docs/showcase/map.png)

Open **Map** and follow the three links from **CORE-01**. The access point, Studio PC and Proxmox host share that switch. The host also runs the lab’s monitoring tools. Use **Topology** to include planned devices and export a diagram as SVG or PNG.

### Can the Wazuh VM use another 2 GiB?

![Capacity advisor showing a proposed increase from 8 to 10 GiB that exceeds the host budget by 1 GiB](docs/showcase/planner.png)

Open **Health → Capacity advisor**, select **Wazuh** and change RAM from 8 to 10 GiB. The dashboard shows 4 GiB available right now, but existing allocations and the host reserve leave just 1 GiB to assign. The simulation flags the shortfall without changing Proxmox.

## Set up your own lab

1. [Install on Linux](LAB.md#fresh-installation) or [migrate from Rackward](LAB.md#moving-from-rackward-lab6). Sign in with a password to use **Command center** and **Notifications**.
2. Follow the [home lab guide](HOME-LAB.md) to map devices, document VLANs and plan changes. Connect your sources under **Integrations**.
3. [Set up optional sensors](deploy/SOC.md) for Suricata, Wazuh and Proxmox. Review the [investigation and privacy notes](deploy/SOC.md#alert-investigation) before enabling additional evidence collection.

**Upgrading?** Check the [release notes](CHANGELOG.md) for your version or search **Settings → Changelog** for sensor and migration steps.

<details>
<summary>Explore more features</summary>

| Area | What you can do |
| --- | --- |
| Notifications | Filter unread events and follow alerts, recoveries and DNS changes back to their source. Read status stays in the current browser for your account. |
| Network | Review OpenWrt zone rules, Cisco switch ports, VLANs, PoE and Wi-Fi clients where available. |
| Inventory and racks | Locate hardware, inspect services and trace device dependencies. |
| Health and services | Review guest history, storage forecasts, backups, uptime and TLS checks. |
| Documentation | Compare masked configuration revisions and export a filtered timeline of changes. |
| Security | Search recent events, review agent coverage and record incident notes. |

</details>

[Linux builds](https://github.com/a22tech/SOCward/actions/workflows/lab.yml) · [Security policy](SECURITY.md) · [Roadmap](ROADMAP.md) · [Contributing](CONTRIBUTING.md)

## Data boundaries

Keep the dashboard on a trusted network behind authenticated access. Command center requires a password session. Use read-only credentials and verified TLS. Sensors send selected metadata, including private IPs and rule names, to your own server. External notification destinations are optional.

The investigation queue is a sampled 24-hour view, not an archive. Priorities are display hints. IP and name matches can be ambiguous. Check the original logs and firewall evaluation before responding. SOCward does not isolate endpoints or change firewall rules.

## Provenance

Derived from [Bestbow35/Rackward v1.20.0](https://github.com/Bestbow35/rackward/tree/v1.20.0) via [a22tech/rackward lab.6](https://github.com/a22tech/rackward/commit/bf9cc3cd5635bc2a174ef059b47573b270712272). Modified by a22tech on 2026-12-27. SOCward is independent of the upstream maintainers. Upstream names remain in compatibility paths, notices and historical documentation.

Distributed under the [GNU Affero General Public License](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.txt). Provide users of a modified network deployment with the corresponding source.
