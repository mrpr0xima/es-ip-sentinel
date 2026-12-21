# syntax=docker/dockerfile:1
FROM rust:1.100.1-alpine3.25 AS build
ARG TARGETARCH
ENV RUSTFLAGS="-C target-feature=+crt-static"
RUN apk add --no-cache build-base binutils
WORKDIR /src
COPY Cargo.toml ./
COPY . .
RUN set -eux; \
    case "${TARGETARCH:-$(uname -m)}" in \
      amd64|x86_64) target=x86_64-unknown-linux-musl ;; \
      arm64|aarch64) target=aarch64-unknown-linux-musl ;; \
      *) echo "Unsupported build architecture"; exit 1 ;; \
    esac; \
    rustup target add "$target"; \
    if [ -f Cargo.lock ]; then cargo build --locked --release --target "$target"; else cargo build --release --target "$target"; fi; \
    mkdir -p /out; cp "target/$target/release/es-ip-sentinel" /out/es-ip-sentinel; \
    echo "$target" > /out/target; \
    if readelf -l /out/es-ip-sentinel | grep -q INTERP; then echo "Dynamic interpreter detected"; exit 1; fi; \
    if readelf -d /out/es-ip-sentinel | grep -q NEEDED; then echo "Dynamic shared library detected"; exit 1; fi

FROM build AS test
RUN cargo test --locked --target "$(cat /out/target)"

FROM alpine:3.25.1 AS runtime
RUN apk add --no-cache ca-certificates tzdata \
    && addgroup -S -g 10001 app && adduser -S -D -H -u 10001 -G app app
WORKDIR /app
COPY --from=build /out/es-ip-sentinel /app/es-ip-sentinel
COPY static /app/static
ENV BIND_ADDRESS=0.0.0.0:8080 STATIC_DIR=/app/static
USER 10001:10001
EXPOSE 8080
ENTRYPOINT ["/app/es-ip-sentinel"]
