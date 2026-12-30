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

## What's new in v3.2.0

- **Integrations → Connect Wazuh & Suricata** generates per-VM setup commands. Wazuh manager status and indexer findings have separate setup steps.
- **Map** suggests an access point for Aironet ports. Choose Access point or Unmanaged switch before accepting, or describe a custom Wi-Fi model.
- **Showcase** labels exported stats cards “Made with SOCward”.
- The Linux executable, service, account and default paths use `socward`. [Run the full installer once](LAB.md#first-upgrade-from-the-rackward-service) to migrate a standard legacy installation with a backup.

## What's new in v3.1.2

In **Security → DNS controls**, sort recent changes by time, user, domain or status. **View DNS changes** opens the history directly, including from an alert investigation. [See the changelog](CHANGELOG.md).

## What's new in v3.1.1

**Using DNS controls?** [Update SOCward](LAB.md#updating), then [update the OpenWrt helper](deploy/DNS.md#updating-an-existing-router-helper) before your next block or unblock. The new helper requests a reload, checks local DNS availability and releases its lock after an interrupted request. Keep your existing account and certificate. [Read the changelog](CHANGELOG.md).

## What's new in v3.1

- **Network, Health and Security** open with focused summaries. Use the tabs below each heading for the full tools. Map stays separate. [See the installed interface](docs/sections-review/README.md).
- **Dashboard → Wallboard** fits visible widgets to the screen. Choose your layout in Edit before opening Wallboard.
- **Security → DNS controls** supports local HTTP sessions when [OpenWrt DNS actions](deploy/DNS.md) are configured. Keep HTTP on a trusted management network. Access to the router still uses a pinned certificate.

The [demo](https://a22te.ch/socward) still shows v3.0. See the [changelog](CHANGELOG.md) for what moved.

## What's new in v3.0

- **Dashboard** · Arrange the briefing, activity, hosts, guests and apps on the same page. Move an entire group above the briefing or change a panel's width.
- **Priority signals** · Expand repeated alerts to see the individual observations, timestamps and available flow IDs.
- **Host performance** · Follow a CPU, memory or temperature spike to its recorded value and time.

[Code assessment v3](https://a22te.ch/socward-code-assessment-v3) · [HTML source](docs/code-assessment-v3.html) · [Application test run](https://github.com/a22tech/SOCward/actions/runs/52423615052) · [v2.9 archive](https://a22te.ch/socward-code-assessment-v2-9)

## Live demo

[Open SOCward in your browser](https://a22te.ch/socward) and explore **Orion Lab**, a fictional network with sample devices and events. Try **Health → Temp → 24h → Peak**, then open **Map** and select **Gi1/0/7** to follow the access point uplink. No sign-in required.

## Offline demo

Prefer to run it locally? [Download SOCward-demo.html](https://github.com/a22tech/SOCward/raw/refs/heads/main/docs/showcase/SOCward-demo.html) and open the file in your browser. The website and download use the same standalone file. Changes are simulated. The browser may remember your layout and read markers. The installed app uses real integrations and its own editor.

## Showcases

These screenshots come from the installed **SOCward v3.1.1** Linux build in Chrome. The lab devices, alerts and DNS actions are fictional. [See how the screenshots are captured](tools/showcase.cjs).

![Dashboard with daily briefing, priority signals, recent activity and Proxmox history](docs/showcase/dashboard.png)

### Why did a guest phone trigger an alert?

![Suricata investigation linking a guest phone to a DNS query, TLS connection and Wazuh finding](docs/showcase/alert.png)

Open **Security → Investigate** and choose **Investigate** on the suspicious certificate alert. The phone queried `training.example.org` and used the same name in a TLS connection. Check the six observations and the related Wazuh finding before deciding whether the device needs further investigation.

### Did the DNS block take effect?

![Notifications showing a saved DNS rule and a responsive router, a disk warning and a router configuration change](docs/showcase/notifications.png)

Select the DNS notification to return to **Security → DNS controls**. Marking it as read leaves the rule in place.

On a live system, [OpenWrt DNS actions](deploy/DNS.md) require a restricted account. “Router DNS responding” means the router answered a local query after applying the rule. Verify the target domain separately on a client using that resolver. If the result is uncertain, check the router before retrying.

### What would go offline if the switch went down?

![Network map connecting an OpenWrt router to a Cisco switch, an access point, a Proxmox host and a desktop](docs/showcase/map.png)

Open **Map** and trace links from **CORE-01**. The access point, Studio PC and Proxmox host share that switch. The host also runs the lab’s monitoring tools. Use **Network → Topology** to include planned devices and export a diagram as SVG or PNG.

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

Derived from [Bestbow35/Rackward v1.20.0](https://github.com/Bestbow35/rackward/tree/v1.20.0) via [a22tech/rackward lab.6](https://github.com/a22tech/rackward/commit/bf9cc3cd5635bc2a174ef059b47573b270712272). Maintained by a22tech since 2026-12-27. SOCward is independent of the upstream maintainers. Upstream names remain in compatibility paths, notices and historical documentation.

Distributed under the [GNU Affero General Public License](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.txt). Provide users of a modified network deployment with the corresponding source.
