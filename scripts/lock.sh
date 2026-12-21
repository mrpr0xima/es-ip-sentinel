#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e CARGO_HOME=/tmp/cargo \
  -v "$(pwd):/src" -w /src rust:1.100.1-alpine3.25 cargo generate-lockfile
echo "Cargo.lock generated. Commit it to version control."
