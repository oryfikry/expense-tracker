FROM oven/bun:1.2.21 AS build
WORKDIR /app

COPY package.json bun.lock ./
COPY apps/web/package.json apps/web/package.json
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN bun install --frozen-lockfile

COPY apps/web apps/web
COPY apps/api apps/api
COPY packages/shared packages/shared
RUN bun run --filter '@budgdt/web' build
RUN bun run --filter '@budgdt/api' build

FROM oven/bun:1.2.21 AS runtime
WORKDIR /app
ENV NODE_ENV=production

COPY package.json bun.lock ./
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
RUN bun install --frozen-lockfile --production

COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/src/db/migrations apps/api/src/db/migrations
COPY --from=build /app/apps/web/dist apps/web/dist

RUN mkdir -p /var/lib/budgdt && chown -R bun:bun /var/lib/budgdt /app
USER bun

ENV PORT=3000
ENV DATABASE_PATH=/var/lib/budgdt/finance.db
ENV WEB_DIST_PATH=/app/apps/web/dist
ENV MIGRATIONS_PATH=/app/apps/api/src/db/migrations
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 CMD bun -e "fetch('http://127.0.0.1:3000/api/health/ready').then((response) => { if (!response.ok) process.exit(1) }).catch(() => process.exit(1))"
CMD ["bun", "run", "apps/api/dist/index.js"]
