# syntax=docker/dockerfile:1
#
# Production image for the Stock Registry (Next.js 14).
#
#   docker build -t stock-registry ./stock-registry
#   docker run -p 3000:3000 -e DB_HOST=... stock-registry
#
# Usually run through ../docker-compose.yml, which also starts MySQL.
# Runtime configuration (DB_*, SUPERAPP_*) comes from environment variables;
# nothing secret is baked into the image.

ARG NODE_IMAGE=node:20.18.1-alpine3.20

# ---- 1. Dependencies --------------------------------------------------------
FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---- 2. Build ---------------------------------------------------------------
FROM ${NODE_IMAGE} AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1 \
    NEXT_OUTPUT=standalone
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---- 3. Runtime -------------------------------------------------------------
FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0

RUN addgroup -S -g 1001 nodejs && adduser -S -u 1001 -G nodejs nextjs

COPY --from=builder --chown=nextjs:nodejs /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static

USER nextjs
EXPOSE 3000

# /api/calendar is served from memory, so this checks the app without
# depending on the database being up.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/calendar > /dev/null || exit 1

CMD ["node", "server.js"]
