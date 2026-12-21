#!/usr/bin/env bash
# Run in a disposable CI runner with Chromium and Node 24.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
pid=
cleanup() {
  if [[ -n "$pid" ]]; then
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
  rm -rf -- "$work"
}
trap cleanup EXIT
revision=$(node -p 'require("./providers/approved.json").revision')
repo=${GAMENEST_CHECKOUT:-$work/repo}
if [[ ! -d "$repo" ]]; then
  git init -q "$work/repo"
  git -C "$work/repo" fetch --quiet --depth=1 https://github.com/absswds/gamenest.git "$revision"
  repo="$work/repo"
fi
npm run import:gamenest -- "$repo" --check
mkdir "$work/game"
git -C "$repo" archive "$revision" | tar -x -C "$work/game"
git -C "$work/game" apply "$PWD/scripts/gamenest.patch"
npm ci --prefix "$work/game" --ignore-scripts --omit=dev --no-audit --replace-registry-host=always
export PORT=${GAMENEST_TEST_PORT:-39818}
GAMENEST_TOKEN=$(openssl rand -hex 32)
export GAMENEST_TOKEN
node "$work/game/server.js" >"$work/log" 2>&1 &
pid=$!
for i in {1..30}; do
  kill -0 "$pid"
  if curl -fs --noproxy '*' -H "Authorization: Bearer $GAMENEST_TOKEN" "http://127.0.0.1:$PORT/api/games" >/dev/null; then
    node scripts/check-catalog.cjs
    node scripts/check-gamenest.cjs
    exit 0
  fi
  sleep 1
done
echo 'GameNest startup failed' >&2
exit 1
