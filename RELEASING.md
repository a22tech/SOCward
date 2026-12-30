# Publishing a SOCward version

Use this guide from a clean checkout of [a22tech/SOCward](https://github.com/a22tech/SOCward). For an installation, start with [LAB.md](LAB.md). Keep a private deployment record outside the repository. Never commit real tokens, CA keys, host addresses, customer data, logs, database files or screenshots of a live network.

## What becomes available to users?

[lab.yml](.github/workflows/lab.yml) builds the Linux amd64 package. [The installed updater](deploy/lab.py) asks GitHub for the newest **successful push** of that workflow on **main**. It compares the numeric run ID with its local record. It does not choose by version number.

| GitHub action | Result |
| --- | --- |
| Push to `review/...` | Tests and a downloadable candidate artifact. Existing installations will not select it. |
| Pull request targeting `main` | Tests and package verification. The upload step is skipped. |
| Merge or push to `main` | Starts a new build. Once successful, this run is eligible for **Settings → Update from GitHub**, including documentation-only pushes. |
| Manual workflow dispatch | Can produce an artifact. The updater filters for push events. |
| Create a tag or GitHub Release | Does not trigger this workflow or select an update. |

A merge changes the source immediately. The installed server changes only when someone triggers an update or installs the package manually. A failed build leaves the last successful push eligible. A rerun can keep the same run ID. For a corrected build that must reach already updated servers, publish a new commit on main.

## 1. Prepare the change

Examples use Bash on Linux or WSL with Git, Python 3, Docker Buildx and an authenticated GitHub CLI. Check `git status` first and keep unrelated work out of the release. Replace the sample version with the one you intend to publish.

```bash
git status --short
git remote -v
```

Continue only with the intended repository and a clean working tree.

```bash
git switch main
git pull --ff-only origin main
NEXT=3.3.1
git switch -c "review/v$NEXT"
```

- Follow the [version policy](ROADMAP.md#version-policy). For a numbered release, put the numeric value alone in [VERSION](VERSION), for example `printf '%s\n' "$NEXT" > VERSION`. The build adds the leading `v`. Keep the existing version for a documentation correction.
- Add a dated section at the top of [CHANGELOG.md](CHANGELOG.md) using the existing heading format. It is embedded in the binary. Explain visible changes, compatibility, required manual steps and recovery. Keep earlier sections in the changelog.
- Replace the single **What's new** section in [README.md](README.md). Link to the changelog. Keep older screenshots and demo versions accurately labeled.
- Update examples, expected versions, schema and migration steps in [LAB.md](LAB.md). Preserve historical version references where they describe an older migration. Check [sensor notes](deploy/SOC.md), [DNS instructions](deploy/DNS.md) and [the home lab guide](HOME-LAB.md).
- Review [CONTRIBUTING.md](CONTRIBUTING.md) for tests and notices. Use fictional data for examples. The package includes tracked source from `git archive`, so review every staged file.

### Compatibility review

| Changed component | What to check before merging |
| --- | --- |
| Web UI or Go server | Test a fresh install and an existing database. The build entry point is `./cmd/rackward` and the executable is `socward`. |
| Database, schema or service layout | [Dockerfile.lab](Dockerfile.lab) checks schema 64. A binary rollback cannot undo a schema change. Plan and test backup, migration, old-client behavior and recovery before changing this gate. Document when the full installer is required. |
| GitHub updater or manager poller | Check `deploy/lab.py`, `deploy/lab-install.sh`, unit names, stored credentials and existing installed helpers. State if administrators must reinstall the helper. |
| Host or VM sender | Keep old samples working during rollout. Test refresh with an existing key and first install with new keys. Check role names, payload fields, timer names, rollback and the generated commands. |
| OpenWrt plugin | Check rpcd methods, restricted ACL, DNS reload and recovery on an isolated router. Provide a pinned, independently verifiable router update. |
| Package or workflow | Preserve compatibility with deployed updaters. The workflow path, repository, branch, artifact name, archive members and checksum format matter. The current helper limits the ZIP to 80,000,000 bytes, the inner tarball to less than 80,000,000 bytes and the executable to 140,000,000 bytes. |

## 2. Pin helper downloads when their bytes change

Skip new pins for unchanged helpers. The two helpers have **independent** source commits. When a helper changes, commit the reviewed helper first on your review branch. For example, for the sensor only:

```bash
git add -- deploy/soc-sensor.py
git diff --cached --stat
git diff --cached --check
git commit -m "Update SOCward sensor implementation"
PIN=$(git rev-parse HEAD)
git push -u origin HEAD
git show "${PIN}:deploy/soc-sensor.py" | sha256sum
```

This intermediate review build may fail the old checksum test. Finish the pins before merging. Use the complete commit SHA in each raw URL and the SHA-256 of the file bytes in every matching check. A commit cannot contain its own final ID. Keep the pinned commit reachable when merging, for example with a merge commit that preserves branch history. Avoid rewriting the pinned commit.

| Source changed | Update together |
| --- | --- |
| `deploy/soc-sensor.py` | [LAB.md](LAB.md) including the source link and repeated checks, [deploy/SOC.md](deploy/SOC.md), [web/src/sensorCommand.ts](web/src/sensorCommand.ts) and relevant tests |
| `deploy/socward.dns` | [LAB.md](LAB.md) and [deploy/DNS.md](deploy/DNS.md), including the matching installed-file check and raw URL |

Use LF line endings. Run the following check from the repository root after updating the documents. It reads local files and checks that the public pinned bytes still match. If it fails, stop and inspect the failing document or download.

```bash
python3 - <<'PY'
import hashlib, pathlib, re, urllib.request
def read(name):
    return pathlib.Path(name).read_text(encoding="utf-8")
version = read("VERSION").strip()
assert re.fullmatch(r"[0-9]+(?:\.[0-9]+){1,2}", version), version
assert re.findall(r"^## What's new in v(.+)$", read("README.md"), re.M) == [version]
assert re.search(r"^## v(\S+) - ", read("CHANGELOG.md"), re.M)[1] == version
assert "SOCward v" + version + " runs on" in read("LAB.md")
base = "https://raw.githubusercontent.com/a22tech/SOCward/"
for name, docs in [
    ("soc-sensor.py", ["LAB.md", "deploy/SOC.md", "web/src/sensorCommand.ts"]),
    ("socward.dns", ["LAB.md", "deploy/DNS.md"]),
]:
    path = "deploy/" + name
    data = pathlib.Path(path).read_bytes()
    digest = hashlib.sha256(data).hexdigest()
    pins = set()
    for doc in docs:
        body = read(doc)
        assert digest in body, (name, doc, digest)
        if doc != "deploy/SOC.md":
            found = re.findall(re.escape(base) + r"([a-f0-9]{40})/" + re.escape(path), body)
            assert found, doc
            pins.update(found)
    assert len(pins) == 1, (name, pins)
    pin = pins.pop()
    with urllib.request.urlopen(base + pin + "/" + path, timeout=30) as response:
        assert response.read() == data, name
    print(name, pin, digest)
print("Release metadata and pinned helper files verified", version)
PY
```

## 3. Test the candidate

Use a clean Linux amd64 builder. Keep build output outside the checkout. The Docker build runs the web tests and production build, selected Go suites, DNS checks, migration tests and an executable version check. Run the additional contributor checks applicable to the change. Never run the disposable migration test directly on a live machine.

```bash
(
  set -eu
  git diff --check
  (cd deploy && python3 -m unittest lab_test socward_test)
  OUT=$(mktemp -d)
  docker buildx build --file Dockerfile.lab --output "type=local,dest=$OUT" .
  (cd "$OUT" && sha256sum --check SHA256SUMS && ./socward version)
)
```

A local Docker export contains the executable and its checksum. Actions also packages the source, commit and notices. Stage the intended paths explicitly and review the diff. For a version-only example:

```bash
git add -- VERSION CHANGELOG.md README.md LAB.md
git diff --cached --check
git diff --cached --stat
git diff --cached
git status --short
```

Include any other intended files, then commit and push. Check the branch's **latest** commit in [Actions](https://github.com/a22tech/SOCward/actions/workflows/lab.yml). Test its artifact on a disposable lab using the [package verification steps](LAB.md#get-the-package) and the reviewed candidate SHA. The normal main-only CLI filter intentionally excludes candidates. Use the browser download for this review.

```bash
git commit -m "Prepare SOCward v$NEXT"
git push -u origin HEAD
gh pr create --base main --web
```

Complete the pull request in the browser. Include test results, migration requirements, helper versions and known limitations. Review the final diff and wait for checks before merging.

## 4. Verify the main build

After merging, open the exact main push. Compare the SHA with the merged commit, especially if several changes landed close together.

```bash
REPO=a22tech/SOCward
gh run list --repo "$REPO" --workflow lab.yml --branch main --event push \
  --limit 5 --json databaseId,headSha,status,conclusion,displayTitle
read -r -p "Main push run ID: " RUN
gh run watch "$RUN" --repo "$REPO" --exit-status
gh run view "$RUN" --repo "$REPO" --json headSha,event,headBranch,conclusion,url
```

1. Confirm `push`, `main`, the intended commit and `success`. Download **socward-linux-amd64** and [verify it](LAB.md#get-the-package) in a new directory. Check `COMMIT`, all six manifest entries, `source/VERSION`, the executable version and schema. Verify both pinned downloads again after merge.
2. On a test installation, check `/healthz`, password login, map, saved integrations, Settings → Changelog and the latest sender timestamps. For a sensor change, [check delivery](LAB.md#check-sensor-delivery). Confirm green cards stay on the page and missing samples offer help. Test DNS changes only on a controlled test resolver and domain.
3. On an existing compatible test server, verify **Settings → Update from GitHub**. Compare the installed run ID (`sudo cat /var/lib/socward-updater/run`) with the intended run. Check the [update status and logs](LAB.md#updating). A manual installation does not set this record.
4. Record version, full commit, run URL, artifact digest, schema, helper pins and any required operator steps. Actions keeps the artifact for up to 90 days. Retain the verified archive and matching source privately for recovery.

## If something goes wrong

If the main build fails, check the failing job and resolve it in a new commit. If a successful build is faulty, warn users to pause updates, review a revert or fix on a branch and publish a new successful main push. A new run will not repair installed machines until administrators update them. For urgent recovery follow [LAB.md](LAB.md#recovery). Restore matching data and keys when a binary-only rollback is insufficient. Verify the recovered version, health and sender timestamps.

## HTTPS and sender smoke tests

Use a disposable systemd guest with a static private IPv4 address. Check the new unit and an older binary-only installation separately. Confirm the permission hint for a missing bind capability, an occupied port, a trial that expires and a confirmed trial. Verify root.crt from the server console. Test an existing socward-metrics unit without StateDirectory and a legacy rackward-metrics sender. Check the last delivery for each role in Your sources. A missing, stale or plaintext delivery with a configured receiver key must keep the external HTTP control disabled. Check loopback health, TLS, sender updates and persistence after a service restart. Exercise console recovery before distributing the build.
