#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
: "${IMAGE:?Set IMAGE to a registry repository, e.g. registry.example.com/es-ip-sentinel}"
: "${TAG:=0.1.0}"
[ -f Cargo.lock ] || { echo "Run scripts/lock.sh before publishing an image"; exit 1; }
docker buildx build --platform linux/amd64,linux/arm64 --tag "$IMAGE:$TAG" --push .
docker buildx build --platform linux/amd64,linux/arm64 --tag "$IMAGE-unbound:$TAG" --push unbound
