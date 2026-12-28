#!/bin/bash
# One-time (and re-runnable) server setup. Run as root from a copy of this folder:
#   BUN_VERSION=1.5.0 ./setup.sh
# Needs Node on the machine (NODE=/path/to/node) for the bundle build.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
APP=/opt/lockerd
BUN_VERSION=${BUN_VERSION:-1.5.0}
NODE=${NODE:-$(command -v node)}

id lockerd >/dev/null 2>&1 || useradd --system --home-dir "$APP" --shell /usr/sbin/nologin lockerd
command -v ffmpeg >/dev/null || apt-get install -y --no-install-recommends ffmpeg
command -v heif-convert >/dev/null || apt-get install -y --no-install-recommends libheif-examples
install -d -o root -g root -m 755 "$APP" "$APP/bin"
install -d -o lockerd -g lockerd "$APP/releases" "$APP/.bun"
install -m 755 "$NODE" "$APP/bin/node"

if [ "$("$APP/bin/bun" --version 2>/dev/null)" != "$BUN_VERSION" ]; then
  tmp=$(mktemp -d)
  url="https://github.com/oven-sh/bun/releases/download/bun-v$BUN_VERSION"
  curl -fsSL -o "$tmp/bun-linux-x64.zip" "$url/bun-linux-x64.zip"
  curl -fsSL "$url/SHASUMS256.txt" | grep ' bun-linux-x64.zip$' >"$tmp/sum"
  (cd "$tmp" && sha256sum -c sum)
  python3 -m zipfile -e "$tmp/bun-linux-x64.zip" "$tmp"
  install -m 755 "$tmp/bun-linux-x64/bun" "$APP/bin/bun"
  rm -rf "$tmp"
fi

[ -d "$APP/repo" ] || {
  install -d -o lockerd -g lockerd "$APP/repo"
  runuser -u lockerd -- git clone -q https://github.com/KGBRecord/lockerd.git "$APP/repo"
}
[ -f "$APP/.env" ] || install -m 640 -o root -g lockerd /dev/null "$APP/.env"
install -m 755 "$here/lockerd-deploy.sh" /usr/local/sbin/lockerd-deploy
install -m 644 "$here/lockerd.service" /etc/systemd/system/lockerd.service
systemctl daemon-reload
systemctl enable -q lockerd
