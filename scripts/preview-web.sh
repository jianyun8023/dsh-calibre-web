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
printf 'Temporary local DSH profile: %s\n' "$DSH_HOME"
# The profile may hold a Calibre password entered in Settings; remove all of it on exit.
trap 'rm -rf "$DSH_HOME"' EXIT
profile="$DSH_HOME/profiles/web"
mkdir -p "$profile"
# The row lives in the profile's own patch so the Settings page can edit it.
node - "$root" "$CALIBRE_BASE_URL" > "$profile/cordis.patch.yml" <<'NODE'
const [root, baseUrl] = process.argv.slice(2);
console.log('- insert:\n    - id: calibre-content-server\n      name: ' + JSON.stringify(root + '/src/dsh-plugin.mjs') +
  '\n      config:\n        baseUrl: ' + JSON.stringify(baseUrl) + '\n        libraryId: ' + JSON.stringify(process.env.CALIBRE_LIBRARY_ID || 'library') +
  // Optional test account; its password comes from the CALIBRE_PASSWORD environment variable.
  (process.env.CALIBRE_USERNAME ? '\n        username: ' + JSON.stringify(process.env.CALIBRE_USERNAME) : '') +
  (process.env.CALIBRE_ALLOW_WRITES === 'true' ? '\n        allowWrites: true' : '') +
  (process.env.CALIBRE_ALLOW_DELETES === 'true' ? '\n        allowDeletes: true' : ''));
NODE
"$dsh" web --host "${DSH_WEB_HOST:-127.0.0.1}" --port "$port" --no-open
