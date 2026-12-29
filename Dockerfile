# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS builder

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Copy workspace manifests first so dependency installation is cached.
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/package.json
COPY apps/extension/package.json apps/extension/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/agent-config/package.json packages/agent-config/package.json
COPY packages/crawler/package.json packages/crawler/package.json

RUN npm ci --no-audit --no-fund
# Ensure Linux native binary is present for Tailwind oxide in container builds.
RUN npm install --no-save --no-audit --no-fund @tailwindcss/oxide-linux-x64-gnu@4.3.3

COPY . .
RUN npm run build

# Dev tools are not needed by the production hub.
RUN npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim AS runner

WORKDIR /app
ENV NODE_ENV=production \
    DISHA_HOST=0.0.0.0 \
    PORT=3000 \
    NEXT_TELEMETRY_DISABLED=1

COPY --from=builder /app /app

RUN mkdir -p /app/logs && chown -R node:node /app
USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["npm", "run", "start", "--workspace", "@disha/web"]
