#!/usr/bin/env bash
set -euo pipefail
image=matrixdotorg/synapse@sha256:51cd87504ab4e6816d5587f2c75f5a3f7da3af348fa74feaf5003c01906e0d2e
volume=$(docker volume create)
container=
cleanup(){
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null; fi
  docker volume rm "$volume" >/dev/null
}
trap cleanup EXIT
docker run --rm -v "$volume:/data" -e SYNAPSE_SERVER_NAME=test.local -e SYNAPSE_REPORT_STATS=no "$image" generate
docker run --rm -v "$volume:/data" --entrypoint sh "$image" -c 'printf "\nenable_registration: true\nenable_registration_without_verification: true\nrc_registration:\n  burst_count: 30\n" >> /data/homeserver.yaml'
container=$(docker run -d -p 127.0.0.1::8008 -v "$volume:/data" "$image")
export SYNAPSE_PORT=$(docker port "$container" 8008/tcp | cut -d: -f2)
for i in {1..120}; do
  if curl --silent --fail "http://127.0.0.1:$SYNAPSE_PORT/health"; then
    node synapse.cjs
    exit 0
  fi
  sleep 1
done
echo 'Synapse startup timed out' >&2
exit 1
