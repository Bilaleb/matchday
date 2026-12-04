# Matchday API — Node + built-in SQLite (node:sqlite).
#
# The SQLite file must live on a persistent disk, so this image is meant for a
# host that always keeps one instance running with a mounted volume (see
# render.yaml). It serves only the API: Vercel hosts the SPA and proxies
# /api/* here.
FROM node:24-bookworm-slim

# Hosts set PORT (10000 on Render); the server reads PORT after API_PORT.
ENV NODE_ENV=production \
    NPM_CONFIG_UPDATE_NOTIFIER=false \
    MATCHDAY_DB=/data/matchday.db

WORKDIR /app

# Dependencies first so a code change does not reinstall them. The server itself
# imports nothing at runtime yet, but keep this so adding a package is a no-op.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server ./server
COPY src/data ./src/data

# Mount point for the persistent disk. The host replaces this directory, so the
# container runs as root to keep the SQLite file writable.
RUN mkdir -p /data

EXPOSE 10000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "const port = process.env.PORT || process.env.API_PORT || 8787; fetch('http://127.0.0.1:' + port + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/index.js"]
