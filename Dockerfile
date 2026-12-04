# Matchday API — Node + Turso (libSQL). No persistent disk required; the
# database lives in Turso and is reached via TURSO_DATABASE_URL /
# TURSO_AUTH_TOKEN. This image serves only the API; Vercel hosts the SPA
# and proxies /api/* here.
FROM node:24-bookworm-slim

ENV NODE_ENV=production \
    NPM_CONFIG_UPDATE_NOTIFIER=false

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server ./server
COPY src/data ./src/data

EXPOSE 10000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "const port = process.env.PORT || process.env.API_PORT || 8787; fetch('http://127.0.0.1:' + port + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/index.js"]