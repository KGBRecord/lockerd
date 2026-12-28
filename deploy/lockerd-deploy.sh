#!/bin/bash
# Installed as /usr/local/sbin/lockerd-deploy and run as root. It takes no input, so the CI key
# that is forced to run it can only redeploy origin/main. Re-run setup.sh after editing it.
set -euo pipefail
APP=/opt/lockerd
exec 9>/run/lock/lockerd-deploy.lock
flock -w 600 9
as_app() { runuser -u lockerd -- env HOME="$APP" PATH="$APP/bin:/usr/bin:/bin" "$@"; }
port=$(sed -n 's/^PORT=//p' "$APP/.env")
healthy() {
  for _ in $(seq 20); do
    curl -fsS -o /dev/null "http://127.0.0.1:${port:-3000}/" && return 0
    sleep 1
  done
  return 1
}

cd "$APP"
as_app git -C repo fetch -q origin main
sha=$(as_app git -C repo rev-parse --short=12 origin/main)
next="releases/$sha"
previous=$(readlink current || true)

if [ "$previous" != "$next" ]; then
  [ "$(df --output=avail -k "$APP" | tail -1)" -gt 1048576 ] || { echo "under 1 GB free, not building"; exit 1; }
  rm -rf "$next"
  as_app mkdir -p "$next"
  as_app sh -c "git -C repo archive origin/main | tar -x -C $next"
  (cd "$next" && as_app bun install --frozen-lockfile && as_app bun run build)
  ln -sfn "$next" current.new && mv -T current.new current
fi

systemctl restart lockerd
if ! healthy; then
  echo "release $sha is not answering"
  journalctl -u lockerd -n 20 --no-pager
  if [ -n "$previous" ] && [ "$previous" != "$next" ]; then
    ln -sfn "$previous" current.new && mv -T current.new current
    systemctl restart lockerd
    echo "rolled back to $previous"
  fi
  exit 1
fi

# Keep the running release and the one before it.
for dir in releases/*; do
  [ "$dir" = "$next" ] || [ "$dir" = "$previous" ] || rm -rf "$dir"
done
echo "deployed $sha"
