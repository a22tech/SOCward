# Deploy SOCward

Use the [Linux installation and migration guide](../LAB.md) for a new server or a migration. Download the matching SOCward build and use install.sh with an explicit local binary. Existing installations use **Settings > Update from GitHub** after the helper has been configured.

See [sensor setup](SOC.md) for Wazuh, Suricata and Proxmox. Keep credentials and sensor keys outside the repository.

The executable, service and storage paths retain their original names for compatibility. Legacy lab bootstrap and upstream deployment scripts target older distributions. Do not use them to install or upgrade SOCward.
