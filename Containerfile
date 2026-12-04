FROM docker.io/library/node:26-alpine AS build
WORKDIR /app
RUN npm install --global npm@12.2.3
COPY package.json package-lock.json ./
COPY vendor/strudel/ vendor/strudel/
RUN npm ci
COPY . .
ARG REVISION
RUN SCOREWEAVE_SOURCE_REVISION="$REVISION" SCOREWEAVE_SOURCE_ARCHIVE=/app/.source-archive.tar.gz npm run build

FROM docker.io/nginxinc/nginx-unprivileged:1.30-alpine
ARG REVISION
LABEL org.opencontainers.image.title="Staffweave" \
      org.opencontainers.image.description="Browser-based music education with notation and live coding" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later" \
      org.opencontainers.image.revision="${REVISION}"
COPY container/nginx.conf /etc/nginx/nginx.conf
COPY container/sound-route.conf /etc/nginx/sound-route.conf
COPY container/security-headers.conf /etc/nginx/security-headers.conf
COPY container/app-policy.conf /etc/nginx/app-policy.conf
COPY container/start-nginx /usr/local/bin/start-nginx
COPY --from=build /app/dist/ /srv/scoreweave/
USER 0
RUN install -d -o 101 -g 0 /var/cache/scoreweave/sounds
USER 101
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
    CMD test -w /var/cache/scoreweave/sounds && wget -q --spider http://127.0.0.1:8080/ || exit 1
ENTRYPOINT ["/usr/local/bin/start-nginx"]
CMD ["-g", "daemon off;"]
