#!/usr/bin/env bash
# SOCward on Proxmox VE. Review LAB.md and verify the Actions package first.
# Run on the host as root, keeping the matching install.sh beside this file.
#   bash deploy/proxmox-lxc.sh --binary /absolute/path/to/rackward
#   bash deploy/proxmox-lxc.sh --help
#
# The container: unprivileged, nesting on (for the service's sandboxing), 1 core, 512 MB,
# 4 GB disk, DHCP on vmbr0, starts on boot. Everything can be changed with the options.
set -euo pipefail

REPO="a22tech/SOCward"
CTID=""
HOSTNAME_="socward"
STORAGE=""
TEMPLATE_STORAGE=""
DISK=4
CORES=1
MEMORY=512
BRIDGE=vmbr0
VLAN=""
IP=dhcp
GW=""
BINARY=""
CONFIG=""
ENVFILE=""
PASSWORD=""
INSTALL_ARGS=()

usage() {
	cat <<'EOF'
Usage: proxmox-lxc.sh --binary PATH [options]

Container:
  --id N                container ID (default: the next free one)
  --hostname NAME       default socward
  --storage NAME        storage for the root disk (default: local-lvm, else the first that holds containers)
  --template-storage N  storage for the Debian template (default: local, else the first that holds templates)
  --disk GB             root disk size (default 4)
  --cores N             default 1
  --memory MB           default 512
  --bridge NAME         default vmbr0
  --vlan TAG            VLAN tag on the container's NIC
  --ip CIDR|dhcp        default dhcp; with a CIDR also give --gw
  --gw IP               gateway for a static --ip

SOCward (passed to install.sh inside the container):
  --binary PATH         required, verified SOCward Linux amd64 executable from LAB.md
  --config FILE         config.yaml to use (default: a new one; add sources in the app)
  --env FILE            RACKWARD_* secrets file for the config
  --password PW         preset the admin password (user "admin"); default: the first
                        visit to the web page creates the admin account

  -h, --help            this help
EOF
}

say() { printf '\033[1m==>\033[0m %s\n' "$*"; }
die() {
	printf '\033[31merror:\033[0m %s\n' "$*" >&2
	exit 1
}

while [ $# -gt 0 ]; do
	case "$1" in
	--id) CTID="${2:?}"; shift 2 ;;
	--hostname) HOSTNAME_="${2:?}"; shift 2 ;;
	--storage) STORAGE="${2:?}"; shift 2 ;;
	--template-storage) TEMPLATE_STORAGE="${2:?}"; shift 2 ;;
	--disk) DISK="${2:?}"; shift 2 ;;
	--cores) CORES="${2:?}"; shift 2 ;;
	--memory) MEMORY="${2:?}"; shift 2 ;;
	--bridge) BRIDGE="${2:?}"; shift 2 ;;
	--vlan) VLAN="${2:?}"; shift 2 ;;
	--ip) IP="${2:?}"; shift 2 ;;
	--gw) GW="${2:?}"; shift 2 ;;
	--binary) BINARY="${2:?}"; shift 2 ;;
	--version) die "Select a successful SOCward build and pass --binary instead. See LAB.md." ;;
	--config) CONFIG="${2:?}"; shift 2 ;;
	--env) ENVFILE="${2:?}"; shift 2 ;;
	--password) PASSWORD="${2:?}"; shift 2 ;;
	-h | --help) usage; exit 0 ;;
	*) usage >&2; die "unknown option: $1" ;;
	esac
done

[ -n "$BINARY" ] || die "Missing --binary. Verify the SOCward package first. See LAB.md."
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[ -f "$HERE/install.sh" ] || die "Keep the matching install.sh beside proxmox-lxc.sh."
START_TS=$(date +%s)
[ "$(id -u)" -eq 0 ] || die "run as root on the Proxmox host"
for c in pct pveam pvesh pvesm; do
	command -v "$c" >/dev/null || die "$c not found: run this on a Proxmox VE host"
done
for f in "$BINARY" "$CONFIG" "$ENVFILE"; do
	[ -z "$f" ] || [ -f "$f" ] || die "$f: no such file"
done
if [ "$IP" != dhcp ] && [ -z "$GW" ]; then
	die "--ip $IP needs --gw"
fi

# Use the local installer from the same package as this script.
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cp "$HERE/install.sh" "$WORK/install.sh"

# --- 2. storages and template ---------------------------------------------------------
first_storage() { # content type → first active storage that holds it
	pvesm status -content "$1" 2>/dev/null | awk 'NR > 1 && $3 == "active" { print $1; exit }'
}
has_storage() { pvesm status -content "$2" 2>/dev/null | awk -v s="$1" 'NR > 1 && $1 == s { f = 1 } END { exit !f }'; }
if [ -z "$STORAGE" ]; then
	if has_storage local-lvm rootdir; then STORAGE=local-lvm; else STORAGE="$(first_storage rootdir)"; fi
fi
[ -n "$STORAGE" ] || die "no storage holds containers; pass --storage"
if [ -z "$TEMPLATE_STORAGE" ]; then
	if has_storage local vztmpl; then TEMPLATE_STORAGE=local; else TEMPLATE_STORAGE="$(first_storage vztmpl)"; fi
fi
[ -n "$TEMPLATE_STORAGE" ] || die "no storage holds container templates; pass --template-storage"

TEMPLATE_RE='^debian-(1[3-9]|12)-standard_.*_amd64\.tar\.(zst|gz|xz)$'
pick_template() { # newest Debian standard template available for download
	pveam available --section system 2>/dev/null | awk '{ print $2 }' | grep -E "$TEMPLATE_RE" | sort -V | tail -1
}
TEMPLATE="$(pveam list "$TEMPLATE_STORAGE" 2>/dev/null | awk 'NR > 1 { print $1 }' | sed 's|^.*vztmpl/||' |
	grep -E "$TEMPLATE_RE" | sort -V | tail -1 || true)"
NEWEST="$(pick_template || true)"
if [ -z "$NEWEST" ]; then
	say "Updating the template list"
	pveam update >/dev/null
	NEWEST="$(pick_template || true)"
fi
if [ -n "$NEWEST" ] && [ "$NEWEST" != "$TEMPLATE" ]; then
	say "Downloading template $NEWEST to $TEMPLATE_STORAGE"
	pveam download "$TEMPLATE_STORAGE" "$NEWEST" >/dev/null
	TEMPLATE="$NEWEST"
fi
[ -n "$TEMPLATE" ] || die "no Debian template found (pveam available --section system)"

# --- 3. the container -----------------------------------------------------------------
[ -n "$CTID" ] || CTID="$(pvesh get /cluster/nextid)"
if pct status "$CTID" >/dev/null 2>&1; then
	die "container $CTID already exists; pass another --id"
fi
NET="name=eth0,bridge=$BRIDGE,ip=$IP,type=veth"
[ -z "$GW" ] || NET="$NET,gw=$GW"
[ -z "$VLAN" ] || NET="$NET,tag=$VLAN"

say "Creating container $CTID ($HOSTNAME_) on $STORAGE from $TEMPLATE"
pct create "$CTID" "$TEMPLATE_STORAGE:vztmpl/$TEMPLATE" \
	--hostname "$HOSTNAME_" --cores "$CORES" --memory "$MEMORY" --swap 256 \
	--rootfs "$STORAGE:$DISK" --net0 "$NET" \
	--unprivileged 1 --features nesting=1 --onboot 1 --ostype debian \
	--tags socward --description "SOCward — homelab discovery and topology (https://github.com/$REPO)" >/dev/null
pct start "$CTID"

say "Waiting for the container's network"
ok=0
for _ in $(seq 1 60); do
	if pct exec "$CTID" -- sh -c 'ip -4 route show default | grep -q default' 2>/dev/null; then
		ok=1
		break
	fi
	sleep 1
done
[ "$ok" -eq 1 ] || die "container $CTID got no IPv4 default route in 60 s (check --bridge / --vlan / DHCP)"

# --- 4. install SOCward inside it ----------------------------------------------------
pct exec "$CTID" -- install -d -m 0700 /root/rackward-install
pct push "$CTID" "$WORK/install.sh" /root/rackward-install/install.sh --perms 0700
pct push "$CTID" "$BINARY" /root/rackward-install/rackward --perms 0755
INSTALL_ARGS+=(--binary /root/rackward-install/rackward)
[ -z "$CONFIG" ] || { pct push "$CTID" "$CONFIG" /root/rackward-install/config.yaml --perms 0600; INSTALL_ARGS+=(--config /root/rackward-install/config.yaml); }
[ -z "$ENVFILE" ] || { pct push "$CTID" "$ENVFILE" /root/rackward-install/rackward.env --perms 0600; INSTALL_ARGS+=(--env /root/rackward-install/rackward.env); }
[ -z "$PASSWORD" ] || INSTALL_ARGS+=(--password "$PASSWORD")

say "Installing SOCward in container $CTID"
status=0
pct exec "$CTID" -- env RACKWARD_REPO="$REPO" bash /root/rackward-install/install.sh "${INSTALL_ARGS[@]}" || status=$?
pct exec "$CTID" -- rm -rf /root/rackward-install # it may hold secrets
[ "$status" -eq 0 ] || die "install.sh failed in container $CTID (status $status); the container is kept for a look: pct enter $CTID"

echo
say "Done in $(($(date +%s) - START_TS)) s: container $CTID ($HOSTNAME_). Shell: pct enter $CTID"
echo "    Update inside this container. See LAB.md in a22tech/SOCward."
