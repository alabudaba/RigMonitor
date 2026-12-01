FROM node:26-bookworm-slim AS dependencies
WORKDIR /build
COPY web/package*.json ./
RUN npm ci --omit=dev --ignore-scripts && node -e "new (require('better-sqlite3'))(':memory:').close(); require('argon2')"

FROM node:26-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends gosu && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=dependencies /build/node_modules ./web/node_modules
COPY web/*.js web/package*.json ./web/
COPY web/public ./web/public
COPY web/migrations ./web/migrations
COPY release/RigMonitor.exe release/manifest.json ./release/
COPY LICENSE THIRD-PARTY-NOTICES.md ./
COPY docs/third-party ./docs/third-party
COPY docs/RELINKING.md docs/backend-licenses.md ./docs/
RUN node -e "require('./web/releases').loadRelease('./release').catch(e=>{console.error(e.message);process.exitCode=1})"
COPY --chmod=755 scripts/container-entrypoint.sh /usr/local/bin/fieldmeter-entrypoint
ENV NODE_ENV=production PORT=8080 DATABASE_PATH=/data/fieldmeter.db ENABLE_DOWNLOADS=true
EXPOSE 8080
ENTRYPOINT ["fieldmeter-entrypoint"]
CMD ["node","--max-old-space-size=240","web/server.js"]
