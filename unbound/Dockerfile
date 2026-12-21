FROM alpine:3.25.1
RUN apk add --no-cache unbound bind-tools ca-certificates \
    && mkdir -p /var/lib/unbound \
    && chown unbound:unbound /var/lib/unbound \
    && chmod 750 /var/lib/unbound
COPY unbound.conf /etc/unbound/unbound.conf
COPY entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod 755 /usr/local/bin/entrypoint.sh
USER unbound
EXPOSE 5353/udp 5353/tcp
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
