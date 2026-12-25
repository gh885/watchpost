FROM node:22.24.0-alpine AS base
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@12.29.0 --activate

FROM base AS manifest
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/
COPY apps/console/package.json apps/console/
COPY apps/ops/package.json apps/ops/
COPY apps/relay/package.json apps/relay/
COPY apps/worker/package.json apps/worker/
COPY packages/alerts/package.json packages/alerts/
COPY packages/artifacts/package.json packages/artifacts/
COPY packages/contract/package.json packages/contract/
COPY packages/envelope/package.json packages/envelope/
COPY packages/events/package.json packages/events/
COPY packages/eventstore/package.json packages/eventstore/
COPY packages/failure/package.json packages/failure/
COPY packages/identity/package.json packages/identity/
COPY packages/inbox/package.json packages/inbox/
COPY packages/issues/package.json packages/issues/
COPY packages/postgres/package.json packages/postgres/
COPY packages/projects/package.json packages/projects/
COPY packages/releases/package.json packages/releases/
COPY packages/runtime/package.json packages/runtime/
COPY packages/symbolication/package.json packages/symbolication/
COPY packages/testing/package.json packages/testing/
COPY packages/traces/package.json packages/traces/
COPY packages/wire/package.json packages/wire/
COPY tools/demo/package.json tools/demo/

FROM manifest AS prod-deps
RUN pnpm install --frozen-lockfile --prod --ignore-scripts --filter api... --filter relay... --filter worker... --filter ops...

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=prod-deps --chown=node:node /app /app
COPY --chown=node:node drizzle.config.ts ./
COPY --chown=node:node drizzle ./drizzle
COPY --chown=node:node packages ./packages
COPY --chown=node:node apps/api ./apps/api
COPY --chown=node:node apps/relay ./apps/relay
COPY --chown=node:node apps/worker ./apps/worker
COPY --chown=node:node apps/ops ./apps/ops
USER node
CMD ["node", "apps/api/src/main.ts"]

FROM manifest AS console-builder
RUN pnpm install --frozen-lockfile --ignore-scripts
ARG VITE_API_BASE_URL=http://localhost:4401
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
COPY . .
RUN pnpm --filter console build

FROM nginx:1.27-alpine AS console
COPY deploy/nginx.console.conf /etc/nginx/conf.d/default.conf
COPY --from=console-builder /app/apps/console/dist /usr/share/nginx/html
EXPOSE 8080
