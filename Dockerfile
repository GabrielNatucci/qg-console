FROM node:24-bookworm-slim AS base
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY apps/worker/package.json apps/worker/
COPY packages/core/package.json packages/core/

FROM base AS build
RUN npm ci
COPY tsconfig.base.json ./
COPY apps/ apps/
COPY packages/ packages/
RUN npm run build

FROM base AS runtime
ENV NODE_ENV=production DATABASE_PATH=/data/qg-console.sqlite
RUN npm ci --omit=dev && npm cache clean --force \
    && mkdir /data && chown node:node /data
COPY --from=build /app/packages/core/dist packages/core/dist
COPY --from=build /app/packages/core/migrations packages/core/migrations
USER node

FROM runtime AS web
ENV HOST=0.0.0.0 PORT=3000
COPY --from=build /app/apps/web/build apps/web/build
COPY --from=build /app/apps/web/server/*.js apps/web/server/
EXPOSE 3000
CMD ["node", "apps/web/server/index.js"]

FROM runtime AS worker
COPY --from=build /app/apps/worker/dist apps/worker/dist
CMD ["node", "apps/worker/dist/index.js"]
