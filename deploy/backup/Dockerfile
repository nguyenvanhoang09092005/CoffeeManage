FROM alpine:3.21

RUN apk add --no-cache \
      postgresql15-client \
      age \
      rclone \
      curl \
      bash \
      supercronic \
    && addgroup -g 10001 -S backup \
    && adduser -u 10001 -S backup -G backup \
    && mkdir -p /var/spool/backup /home/backup/.config/rclone \
    && chown -R 10001:10001 /var/spool/backup /home/backup

COPY --chown=10001:10001 backup.sh /usr/local/bin/backup.sh
COPY --chown=10001:10001 restore.sh /usr/local/bin/restore.sh
COPY --chown=10001:10001 entrypoint.sh /usr/local/bin/entrypoint.sh

RUN chmod 755 /usr/local/bin/backup.sh /usr/local/bin/restore.sh /usr/local/bin/entrypoint.sh

USER 10001:10001
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
