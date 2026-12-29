# SOCward security policy

## Report a vulnerability

Use **Report a vulnerability** on the [SOCward security page](https://github.com/a22tech/SOCward/security) when available. If the button is missing, open a public issue asking for a private reporting channel. Keep the issue free of technical details.

In the private report, include the SOCward version from **About**, the affected component, expected and observed behavior, impact and steps using synthetic data. Mention whether the issue involves the dashboard, an integration, the update helper or a sensor.

Never attach a live database, secret.key, credentials, raw captures, configuration exports or an unredacted topology. Replace identifying addresses and device names with examples.

## Supported versions

Fixes target the latest SOCward release on main. See the [changelog](CHANGELOG.md) for version history. The [v3 code assessment](https://a22te.ch/socward-code-assessment-v3) describes the tested scope, outstanding deployment checks and earlier v2.9 findings.

## Deployment checklist

- Keep the dashboard on a trusted network. Create the administrator account before allowing other clients to connect. Use verified HTTPS or a trusted tunnel for credentials.
- Give each [integration](docs/setup-guide.md) only the read permissions it needs. Keep optional write actions disabled unless explicitly required.
- Protect the database, encryption key, sensor keys and backups. Access to both the database and key can expose stored credentials.
- Review [sensor payloads](deploy/SOC.md) and alert destinations before enabling them. Findings and topology exports may contain private addresses, hostnames and rule names.
- Follow the [SOCward installation guide](LAB.md). Restrict the update token to read-only Actions access for a22tech/SOCward. Keep a recoverable backup before upgrading.
