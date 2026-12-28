# Core, Fetch and the migrate step. Apply runs on the host: mode B needs a browser window you can see.
FROM node:22-slim
WORKDIR /app
# Core and Fetch never open a browser.
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 NODE_ENV=production

COPY package.json package-lock.json ./
COPY packages/server/package.json packages/server/
COPY packages/shared/package.json packages/shared/
# tsx (a dev dependency) runs the TypeScript directly; there's no build step. The Expo app isn't installed.
RUN npm ci --include=dev -w @callback/server -w @callback/shared --include-workspace-root

COPY tsconfig.base.json ./
COPY packages/shared packages/shared
COPY packages/server packages/server
COPY docker/start.sh docker/start.sh

WORKDIR /app/packages/server
USER node
