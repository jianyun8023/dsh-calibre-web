#!/bin/sh
# Disposable, loopback-only harness profile. No modifications to ~/.dsh.
set -eu
: "${CALIBRE_BASE_URL:?Set CALIBRE_BASE_URL to the Content Server base URL}"
port=${DSH_WEB_PORT:-43851}
case "$port" in ''|*[!0-9]*) echo 'DSH_WEB_PORT must be numeric' >&2; exit 1;; esac
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
dsh=${DSH_BIN:-'/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh'}
test -x "$dsh"
DSH_HOME=$(mktemp -d "${TMPDIR:-/tmp}/calibre-dsh.XXXXXX")
export DSH_HOME
export CALIBRE_DSH_ORIGIN="http://127.0.0.1:$port"
printf 'Temporary local DSH profile: %s\n' "$DSH_HOME"
trap 'rm -f "$DSH_HOME/calibre.overlay.yml"' EXIT
node - "$root" > "$DSH_HOME/calibre.overlay.yml" <<'NODE'
const plugin = process.argv[2] + '/src/dsh-plugin.mjs';
console.log('- insert:\n    - id: calibre-content-server\n      name: ' + JSON.stringify(plugin) +
  '\n- id: ui-sidebar-browser\n  disabled: false');
NODE
"$dsh" web --patch "$DSH_HOME/calibre.overlay.yml" --host 127.0.0.1 --port "$port" --no-open
