<p align="center"><img src="web/public/socward.svg" width="82" alt="SOCward shield"></p>

# SOCward

**SOCward is a self-hosted dashboard for monitoring, documenting and securing a home lab.** It connects your device inventory and network map with Proxmox resource usage, Suricata alerts and Wazuh findings.

When a phone triggers a network alert, you can look up the device, check which domain it contacted and see whether other clients made the same request. When you need another VM, you can try different memory allocations before changing anything on the host.

**[Try the live demo](https://a22te.ch/socward)** · [Offline demo](#offline-demo) · [Watch the tour](docs/showcase/tour.gif) · [Install SOCward](LAB.md) · [Deploy with AI](#deploy-with-ai) · [Changelog](CHANGELOG.md) · [Code Assessment v3](https://a22te.ch/socward-code-assessment-v3)

## Deploy with AI

Copy this prompt into Codex or another assistant with access to your chosen host. For a manual install, start with [Linux](LAB.md#fresh-installation) or [Proxmox VE](LAB.md#new-proxmox-container). Already running SOCward? [Update in place](LAB.md#updating).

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

## What's new in v3.6.0

- **Security → Detections** reads one [Pi-hole sample](PIHOLE.md), shows its coverage and separates each account’s rules. Revisit your thresholds and exclusions after updating.
- **SOC health** shows how many checks reported. A missing Suricata reading or stale listed disk pauses the score. [Refresh your Suricata sender](LAB.md#update-or-reconnect-a-sender) to receive malformed-record warnings.
- **Home import** requires a fresh preview after edits and attempts to restore the previous version on a failed write. [See the changelog](CHANGELOG.md).

See the [v3.6 audit checklist](docs/audit-v3.6.md) for verification steps and remaining limits.

## Live demo

[Open SOCward v3.6.0](https://a22te.ch/socward) and open **Command center** from the dashboard. Why is the health score 94/100? All 17 checks reported, but only four of the five guests are running. Open **Health → Guests** to find the stopped VM, or jump straight to [Pi-hole detections](https://a22te.ch/socward#/security?tab=Detections).

## Offline demo

[Download SOCward-demo.html](https://github.com/a22tech/SOCward/raw/refs/heads/main/docs/showcase/SOCward-demo.html) and open it in a current browser. The website and download use the same standalone HTML. No account or network connection is required. You can explore the data, filter detections and simulate capacity changes. The demo cannot change lab systems. Your browser may remember preferences, detection rules and read markers.

## Showcases

These screenshots show the **v3.6.0** demo. It preserves the layout, device relationships and selected measurements of a home lab. Client names, addresses, switch and access point models, firewall rules, event history and DNS queries use example data.

![Dashboard showing four running guests, 98 priority signals and two active Wazuh agents](docs/showcase/dashboard.png)

### What did Pi-hole and Suricata see?

Open **Security → Detections** and select `training.example.org`. Two Pi-hole queries from `atlas-07` match five Suricata alerts by client IP and DNS name or TLS SNI within five minutes. The seven configurable rules check the last hour using up to 1,000 queries from a 24-hour sample. Here, only 1,000 of 26,287 queries were read, so SOCward pauses the newly observed domain check. A match is a lead to investigate. The rules never block traffic automatically. [Connect Pi-hole v6 and review the sampling limits](PIHOLE.md).

![Pi-hole detections showing two high-severity Suricata correlations, four traffic bursts and a partial sample warning](docs/showcase/detections.png)

### Which connection triggered the alert?

Open **Security → Investigate** and choose **Investigate** on *Suspicious certificate pattern*. Compare the client, DNS request and TLS server name, then review the five connections to the same hostname.

![Suricata investigation with TLS evidence, the preceding DNS query and five connections from atlas-07](docs/showcase/alert.png)

### Did the DNS block take effect?

Select the DNS notification to return to **Security → DNS controls**. Marking it as read leaves the rule in place.

![Notifications for a DNS rule, a configuration change and a storage check recovery](docs/showcase/notifications.png)

On a live system, [OpenWrt DNS actions](deploy/DNS.md) require a restricted account. “Router DNS responding” means the router answered a local query after applying the rule. Verify the target domain separately on a client using that resolver.

### What depends on the switch?

Open **Map** and follow the links from **fabric-01** to the OpenWrt router, the access point, `atlas-07` and the Proxmox host. Expand the group below the access point to see nine clients. **Network → Wi-Fi** distinguishes inferred links from confirmed associations.

![Network map showing the switch, router, access point, nine grouped clients, atlas-07 and the Proxmox host](docs/showcase/map.png)

### Can the Wazuh VM use 12 GiB?

Open **Health → Capacity advisor** and select **Wazuh**. Increasing its allocation from 9.78 to 12 GiB requires 2.22 GiB. With 1.62 GiB left after the host reserve, the plan falls short by 0.60 GiB. The simulation leaves Proxmox unchanged.

![Capacity advisor showing a 0.6 GiB shortfall after increasing the Wazuh allocation to 12 GiB](docs/showcase/planner.png)

## Set up your own lab

1. [Verify the package](LAB.md#get-the-package), then [install on Linux](LAB.md#fresh-installation), [create a Proxmox LXC](LAB.md#new-proxmox-container) or [migrate an existing Rackward service](LAB.md#first-upgrade-from-the-rackward-service). Sign in with a password to use **Command center** and **Notifications**.
2. [Enable local HTTPS](LAB.md#local-https) if you use a private IPv4 address. Keep the original HTTP port reachable by older senders until migration is verified.
3. Follow the [home lab guide](HOME-LAB.md) to map devices, document VLANs and plan changes. Connect your sources under **Integrations**.
4. [Set up optional helpers and sensors](LAB.md#helpers-and-sensors) for Suricata, Wazuh and Proxmox. Review the [investigation and privacy notes](deploy/SOC.md#alert-investigation) before enabling additional evidence collection.

**Already installed?** [Update the server](LAB.md#updating), then [check each sender](LAB.md#update-or-reconnect-a-sender) and the [OpenWrt helper](LAB.md#openwrt-dns-helper) if used. [Troubleshooting](LAB.md#troubleshooting) covers missing samples and failed updates.

**Maintaining SOCward?** Follow [Publishing a version](RELEASING.md) to prepare a change, test it, merge to main and verify what users can install.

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

Derived from [Bestbow35/Rackward v1.20.0](https://github.com/Bestbow35/rackward/tree/v1.20.0) via [a22tech/rackward lab.6](https://github.com/a22tech/rackward/commit/bf9cc3cd5635bc2a174ef059b47573b270712272). Maintained by a22tech since 2026-12-27. SOCward is independent of the upstream maintainers. Upstream names remain in compatibility paths, notices and historical documentation.

Distributed under the [GNU Affero General Public License](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.txt). Provide users of a modified network deployment with the corresponding source.
