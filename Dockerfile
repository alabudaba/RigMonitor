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
COPY release/Fieldmeter.exe release/manifest.json ./release/
RUN node -e "const fs=require('fs'),m=require('./release/manifest.json'),b=fs.readFileSync('release/Fieldmeter.exe');if(m.filename!=='Fieldmeter.exe'||b.length!==m.size||require('crypto').createHash('sha256').update(b).digest('hex')!==m.sha256)process.exit(1)"
COPY --chmod=755 scripts/container-entrypoint.sh /usr/local/bin/fieldmeter-entrypoint
ENV NODE_ENV=production PORT=8080 DATABASE_PATH=/data/fieldmeter.db
EXPOSE 8080
ENTRYPOINT ["fieldmeter-entrypoint"]
CMD ["node","--max-old-space-size=240","web/server.js"]
