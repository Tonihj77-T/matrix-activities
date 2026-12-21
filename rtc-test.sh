#!/usr/bin/env bash
# Run only in an isolated test environment with the pinned Element Web build.
set -euo pipefail
: "${ELEMENT_DIR:?Set ELEMENT_DIR to the extracted Element Web release}"
: "${LIVEKIT_BIN:?Set LIVEKIT_BIN to the livekit-server executable}"
test -f "$ELEMENT_DIR/widgets/element-call/index.html"
unset QA_DESKTOP_PORT SABLE_DIR
umask 077
work=$(mktemp -d)
pid=
cleanup() {
  if [[ -n "$pid" ]]; then
    kill "$pid" 2>/dev/null || true
    wait "$pid" 2>/dev/null || true
  fi
  rm -r -- "$work"
}
trap cleanup EXIT
QA_LIVEKIT_SECRET=$(openssl rand -hex 32)
cat > "$work/server.yaml" <<CONFIG
port: 17880
bind_addresses: ["127.0.0.1"]
rtc:
  node_ip: 127.0.0.1
  use_external_ip: false
  tcp_port: 17881
  udp_port: 17882
  enable_loopback_candidate: true
keys:
  localtest: "$QA_LIVEKIT_SECRET"
CONFIG
"$LIVEKIT_BIN" --config "$work/server.yaml" >"$work/server.log" 2>&1 &
pid=$!
for i in {1..30}; do
  sleep 1
  if ! kill -0 "$pid" 2>/dev/null; then
    echo "LiveKit startup failed. Check binary version and ports 17880–17882." >&2
    exit 1
  fi
  if curl --silent --fail --noproxy '*' http://127.0.0.1:17880/ >/dev/null; then
    export RTC_QA=1 QA_LIVEKIT_SECRET
    ./integration.sh
    exit 0
  fi
done
echo "LiveKit startup timed out" >&2
exit 1
