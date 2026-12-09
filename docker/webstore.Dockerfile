# The Lockbox web store server, published by the release workflow as
# ghcr.io/ding-ding-projects/lockbox-webstore:<app version>.
# Build context: the repository root. A generated store folder mounts its own
# site.json and config.json over /app and passes its settings as environment
# variables, so one image serves every store made by the same app version.
FROM node:22-alpine
WORKDIR /app
COPY src/webstore/server.js ./server.js
COPY src/webstore/public ./public
COPY src/core/crypto.js src/core/tar.js src/core/registry.js src/core/lockbox.js src/core/runner.js src/core/cheap-lfs.js ./core/
RUN printf '{"port":8080,"allowDownloads":true,"showScreenshots":true,"showCommands":false}\n' > config.json \
 && printf '{"site":{"title":"Lockbox web store"},"pages":[]}\n' > site.json \
 && printf '{"name":"lockbox-web-store","private":true,"main":"server.js"}\n' > package.json \
 && addgroup -S store && adduser -S store -G store && mkdir -p /cache && chown store:store /cache
USER store
ENV NODE_ENV=production CACHE_DIR=/cache PORT=8080
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s CMD wget -qO- http://127.0.0.1:8080/healthz || exit 1
CMD ["node", "server.js"]
