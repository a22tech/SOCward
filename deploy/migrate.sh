# Called by install.sh only for a first transition from the default Linux layout.
# Keep the old tree offline and intact. Never merge independent installations.
migrate_legacy() {
    local here old=/var/lib/rackward cfg=/etc/rackward f unit
    here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
    [ "$START" = 1 ] && [ -n "$BINARY" ] || die "Migration requires --binary and a health check"
    [ -z "$CONFIG_SRC$ENV_SRC$PASSWORD" ] || die "Migrate before overriding credentials or configuration"
    [ -f "$cfg/config.yaml" ] && [ -f "$old/rackward.db" ] && [ -s "$old/secret.key" ] &&
        [ -x /usr/local/bin/rackward ] && [ -f /etc/systemd/system/rackward.service ] ||
        die "Incomplete legacy installation. Restore configuration, database and key before retrying"
    for f in "$BIN" "$ETC" "$DATA" "$UNIT" "$DROPIN_DIR" "$HELPER" "$UP_PATH" "$UP_SERVICE" /etc/socward-lab /var/lib/socward-updater /usr/local/sbin/socward-lab /etc/systemd/system/socward-{lab*,sensor*}; do
        [[ ! -e "$f" && ! -L "$f" ]] || die "Refusing to overwrite $f"
    done
    [[ ! -d /etc/systemd/system/rackward.service.d ]] || die "Review custom service drop-ins before migration"
    [[ ! -L "$old" && ! -L "$cfg" && ! -L /etc/rackward-lab && ! -L /var/lib/rackward-updater ]] || die "Review linked storage before migration"
    [ -z "$(find "$old" "$cfg" -type l -print -quit)" ] || die "Review symlinks before migration"
    grep -Eq '^[[:space:]]*path:[[:space:]]*["'\'']?/var/lib/rackward/rackward\.db["'\'']?[[:space:]]*(#.*)?$' "$cfg/config.yaml" ||
        die "Review custom storage.path before migration"
    if [[ -f "$cfg/rackward.env" ]] && grep -Eq '^[[:space:]]*(export +)?(RACKWARD|SOCWARD)_STORAGE_PATH=' "$cfg/rackward.env"; then
        die "Review storage override before migration"
    fi
    if [[ -f "$cfg/rackward.env" && $(stat -c %u "$cfg/rackward.env") != 0 ]]; then die "Legacy environment must belong to root"; fi
    if [[ -x /usr/local/sbin/rackward-lab || -d /etc/rackward-lab ]]; then
        [[ -f "$here/lab-install.sh" && -f "$here/lab.py" ]] || die "Use the full verified deploy directory"
        LAB_INSTALL="$here/lab-install.sh"
    fi
    if [[ -f /usr/local/lib/rackward/install.sh && -z "$ALLOW_UPGRADES" ]]; then ALLOW_UPGRADES=1; fi
    for unit in rackward-lab.service rackward-upgrade.service; do
        if systemctl is-active --quiet "$unit"; then die "Wait for $unit to finish"; fi
    done
    if ! id socward >/dev/null 2>&1; then
        useradd --system --home-dir "$DATA" --no-create-home --shell /usr/sbin/nologin socward
    fi
    BACKUP=$(mktemp -d /root/socward-migration.XXXXXXXX)
    say "Legacy backup and unit state: $BACKUP"
    local units=(rackward-lab.path rackward-upgrade.path rackward-sensor.timer rackward-sensor.service rackward-lab-init.service rackward.service)
    for unit in "${units[@]}"; do
        if systemctl is-active --quiet "$unit"; then echo "$unit" >>"$BACKUP/active"; fi
        if systemctl is-enabled --quiet "$unit"; then echo "$unit" >>"$BACKUP/enabled"; fi
    done
    trap 'migration_exit $?' EXIT
    for unit in "${units[@]}"; do
        if [[ -e /etc/systemd/system/$unit ]]; then
            systemctl stop "$unit"
            if systemctl is-enabled --quiet "$unit"; then systemctl disable "$unit"; fi
        fi
    done
    if systemctl is-active --quiet rackward.service; then die "Legacy service still active"; fi
    local files=(etc/rackward var/lib/rackward usr/local/bin/rackward etc/systemd/system/rackward.service)
    for f in etc/rackward-lab var/lib/rackward-updater usr/local/sbin/rackward-lab /etc/systemd/system/rackward-*; do
        if [[ -e /$f ]]; then files+=("${f#/}"); fi
    done
    tar -C / -cpf "$BACKUP/legacy.tar" "${files[@]}"
    tar -tf "$BACKUP/legacy.tar" >"$BACKUP/contents"
    grep -Fxq var/lib/rackward/secret.key "$BACKUP/contents"
    cp -a "$cfg" "$ETC"
    cp -a "$old" "$DATA"
    if [[ -f "$ETC/rackward.env" ]]; then
        [[ ! -e "$ETC/socward.env" ]] || die "Conflicting environment files"
        mv "$ETC/rackward.env" "$ETC/socward.env"
    fi
    for f in "$DATA"/rackward.db{,-wal,-shm,-journal}; do
        if [[ -e "$f" ]]; then
            [[ ! -e "${f/rackward.db/socward.db}" ]] || die "Conflicting database files"
            mv "$f" "${f/rackward.db/socward.db}"
        fi
    done
    cmp "$old/rackward.db" "$DATA/socward.db"
    cmp "$old/secret.key" "$DATA/secret.key"
    sed -i -e 's|/var/lib/rackward/rackward\.db|/var/lib/socward/socward.db|g' -e 's|/var/lib/rackward/|/var/lib/socward/|g' -e 's|/etc/rackward/|/etc/socward/|g' "$ETC/config.yaml"
    rm -f "$DATA/.lab-request" "$DATA/upgrade.request"
    chown -R socward:socward "$DATA"
    chown -R root:socward "$ETC"
    for f in /etc/rackward-lab /var/lib/rackward-updater; do
        if [[ -d "$f" ]]; then cp -a "$f" "${f/rackward/socward}"; fi
    done
}

migration_exit() {
    local rc=$1 unit f
    trap - EXIT
    set +e
    if [[ "$rc" != 0 ]]; then
        warn "Migration failed. Backup: $BACKUP"
        for unit in socward-lab.path socward-sensor.timer socward-sensor.service socward-lab-init.service socward-upgrade.path socward.service; do
            if [[ -e /etc/systemd/system/$unit ]]; then systemctl disable --now "$unit" || systemctl stop "$unit"; fi
        done
        if systemctl is-active --quiet socward.service; then
            warn "New service still active. Refusing to start a second writer"
        else
            for f in "$UNIT" "$DROPIN_DIR" "$BIN" "$HELPER" "$UP_PATH" "$UP_SERVICE" /etc/systemd/system/socward-{lab*,sensor*} /usr/local/sbin/socward-lab /etc/socward-lab /var/lib/socward-updater "$ETC" "$DATA"; do
                [[ -e "$f" ]] || continue
                mkdir -p "$BACKUP/failed$(dirname "$f")" && mv "$f" "$BACKUP/failed$f"
            done
            systemctl daemon-reload
            if [[ -s "$BACKUP/enabled" ]]; then xargs systemctl enable <"$BACKUP/enabled"; fi
            if [[ -s "$BACKUP/active" ]]; then xargs systemctl start <"$BACKUP/active"; fi
        fi
    fi
    rm -rf "$TMP"
    exit "$rc"
}
