FROM --platform=$BUILDPLATFORM node:26-slim AS build

WORKDIR /workspace
ENV CI=true

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .pnpmfile.cjs ./
COPY apps/server/package.json apps/server/package.json
COPY apps/web/package.json apps/web/package.json

RUN npm install --global --no-fund --no-audit "$(node -p "require('./package.json').packageManager")"

RUN --mount=type=cache,id=opengames-pnpm-store,target=/pnpm/store \
    pnpm config set store-dir /pnpm/store && \
    pnpm install --frozen-lockfile

COPY tsconfig.base.json ./
COPY apps/server apps/server
COPY apps/web apps/web

RUN pnpm run build

RUN --mount=type=cache,id=opengames-pnpm-store,target=/pnpm/store \
    pnpm --filter @opengames-labs/app-server --prod deploy /prod/server && \
    chmod -R a-w,a+rX /prod/server/package.json /prod/server/node_modules /workspace/apps/server/dist /workspace/apps/server/drizzle /workspace/apps/web/dist

FROM node:26-slim AS runtime

LABEL org.opencontainers.image.source="https://github.com/opengames-labs/app" \
      org.opencontainers.image.licenses="AGPL-3.0"

ENV NODE_ENV=production \
    PORT=6490

COPY --from=build --chown=0:0 /prod/server/package.json /app/apps/server/package.json
COPY --from=build --chown=0:0 /prod/server/node_modules /app/apps/server/node_modules
COPY --from=build --chown=0:0 /workspace/apps/server/dist /app/apps/server/dist
COPY --from=build --chown=0:0 /workspace/apps/server/drizzle /app/apps/server/drizzle
COPY --from=build --chown=0:0 /workspace/apps/web/dist /app/apps/web/dist

WORKDIR /app/apps/server
USER 65532:65532
EXPOSE 6490

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 6490) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"]

CMD ["node", "dist/index.js"]
