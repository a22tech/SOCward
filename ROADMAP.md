# SOCward roadmap

SOCward connects home lab inventory, documentation and monitoring. Investigations lead back to the original tools for detailed evidence and response.

## Version policy

The [VERSION](VERSION) file holds the numeric version. Builds add the v prefix. The v3 series starts at v3.0. Use v3.1, v3.2 and subsequent minor versions for routine changes. Reserve major versions for substantial changes in capability or architecture.

Keep the [changelog](CHANGELOG.md) current with every release. Publish a cumulative [code assessment](https://a22te.ch/socward-code-assessment-v3) at each major version and revisit it sooner for significant changes to authentication, network writes, secrets, upgrades or data integrity.

## Priorities for the v3 series

- Test dashboard editing with real touch input and existing layouts across browser sizes.
- Compare the public demo with the installed interface when changing shared workflows.

- Show the source and freshness of network observations, especially inferred Wi-Fi clients and VLAN membership.
- Keep planned topology separate from discovered infrastructure and compare the two as the lab changes.
- Make configuration history and documentation easier to review before sharing.
- Preserve existing databases, sensor installations and local update paths.

These priorities are proposals. See the [changelog](CHANGELOG.md) for shipped features and the [home lab guide](HOME-LAB.md) for current limits.
