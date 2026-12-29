# SOCward · Section navigation and Dashboard Wallboard

These screenshots come from Chrome running the interface embedded in the Linux executable at [6c366b1d](https://github.com/a22tech/SOCward/commit/6c366b1d545da9f0743f9c671789c01d9ebdd114). The test starts a temporary installation with synthetic lab readings. Inventory, backup jobs and storage pools start empty, so some cards show zero or unknown. The screenshots contain no private lab data.

[Browser checks and full PNG set](https://github.com/a22tech/SOCward/actions/runs/52564592524) · [Linux build](https://github.com/a22tech/SOCward/actions/runs/52564592565)

## Network

Check WAN traffic, IP conflicts, links and VLANs at a glance. Map keeps its own sidebar shortcut. Switch ports and VLANs both lead to the port matrix.

![Network overview with upload and download history](network.jpg)

## Health

Choose CPU, RAM or temperature, then inspect a point on the graph. The example shows a guest above 85% memory usage. Capacity planning and detailed checks each have their own tab.

![Health overview with host metrics and a guest warning](health.jpg)

### Backups

An existing Backups link opens the original tool with Health selected in the sidebar.

![Backups inside Health](backups.jpg)

## Security

Check priority signals, operational health and agent coverage first. Open Config changes for the comparison tool, Policy matrix for zone rules or Investigation lab for indicator lookup.

![Security overview](security.jpg)

### Agents and sensors

![Wazuh agents, vulnerabilities and sensor history](agents.jpg)

## Dashboard Wallboard

Select Wallboard on Dashboard to fit the visible widgets to the screen. Exit wallboard returns to the same layout. A larger number of widgets makes text smaller. The browser check measures the boundaries at 1908 × 912 and 1280 × 720, and also checks the windowed fallback.

![Dashboard fitted to the display](wallboard.jpg)
