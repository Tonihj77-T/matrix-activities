#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
app=$(realpath "${1:?Pass the patched Sable source checkout}")
test -x "$app/node_modules/.bin/vitest"
test -f "$app/src/generated/wasm/sable_model_bg.wasm"
npm run build
fixture="$app/static/ma-test"
mkdir "$fixture"
trap 'rm -f -- "$fixture/index.html" "$fixture/app.js" "$fixture/style.css"; rmdir "$fixture"' EXIT
cp public/{app.js,style.css} "$fixture/"
sed -e 's|"/style.css"|"/ma-test/style.css"|' -e 's|"/app.js"|"/ma-test/app.js"|' public/index.html > "$fixture/index.html"
cd "$app"
node_modules/.bin/vitest run --project node --project browser \
  src/lib/features/room/call-activity.test.ts src/lib/features/call/CallView.browser.test.ts
