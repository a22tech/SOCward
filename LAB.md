# SOCward on Linux AMD64

Use this repository's main branch. The system service, executable and data paths still use rackward for compatibility. Avoid upstream update commands and legacy lab bootstrap scripts.

## SOCward v2.2

Update through Settings. For richer alert details, [refresh only the IDS sensor](deploy/SOC.md#alert-investigation).

## SOCward v2.1

From v2 (originally v1.20.0-socward.2), choose **Settings > Update from GitHub**. Keep the existing service and data paths. Use the current sensor script for future sensor installations. Running sensors require no changes for this update.

Migrate directly from lab.6 to the latest successful SOCward main build. No intermediate release is needed. If already running SOCward 1 with its helper, use Settings → Update from GitHub. Sensor formats are unchanged from SOCward 1. See the [home lab guide](HOME-LAB.md) for private exports, planning and backups.

## Moving from Rackward lab.6

1. Back up the container and keep a copy of the previous helper and binary. The update restarts the service. Run these steps as root **inside the Rackward container**.
2. Obtain the source from a reviewed SOCward commit or extract source.tar.gz from its matching GitHub Actions artifact. In the source root, review deploy/lab-install.sh and deploy/lab.py.
3. Create a fine-grained GitHub token with read-only Actions access to a22tech/SOCward. Enter it at the private setup prompt. Leave the existing Wazuh URL blank to keep its settings.

    ```sh
    bash deploy/lab-install.sh
    /usr/local/sbin/rackward-lab setup
    systemctl start rackward-lab.service
    /usr/local/bin/rackward version
    cat /run/rackward-lab/update.json
    ```

4. Refresh the browser. Choose Command center as your start page if you have an existing preference. Use **Settings → Update from GitHub** for subsequent binary updates. The helper accepts successful main push builds from this repository's lab.yml workflow and checks the artifact digest, run identity and executable checksum. A helper change requires manual installation.
5. Existing sensors keep working. To enable finding summaries, follow [the sensor guide](deploy/SOC.md) after the upgrade. This rotates sensor keys while preserving indexer credentials.

If migration fails, inspect journalctl -u rackward-lab.service and restore the saved helper and executable together or recover your container backup.

## Fresh installation

Download socward-linux-amd64 from a successful main push under Actions. Unzip it, extract the tarball and run sha256sum -c SHA256SUMS in the extracted directory. From a matching source tree use sudo bash deploy/install.sh --binary /absolute/path/to/rackward. Restrict access before creating the first account. For optional updates follow steps 2 and 3 above.

## Build from source

    docker buildx build --file Dockerfile.lab --output type=local,dest=./lab-out .

The binary is lab-out/rackward. CI also packages notices, checksums and the corresponding source. Avoid committing keys, live configuration, captures or databases.
