FROM docker.io/library/node:26-alpine AS build
WORKDIR /app
RUN npm install --global npm@12.2.3
COPY package.json package-lock.json ./
COPY vendor/strudel/ vendor/strudel/
RUN npm ci
COPY . .
RUN npm run build

FROM docker.io/nginxinc/nginx-unprivileged:1.30-alpine
ARG REVISION
LABEL org.opencontainers.image.title="ScoreWeave" \
      org.opencontainers.image.description="Browser-based music education with notation and live coding" \
      org.opencontainers.image.licenses="AGPL-3.0-or-later" \
      org.opencontainers.image.revision="${REVISION}"
COPY container/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist/ /srv/scoreweave/
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s \
    CMD wget -q --spider http://127.0.0.1:8080/ || exit 1
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]
