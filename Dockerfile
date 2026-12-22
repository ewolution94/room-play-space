# syntax=docker/dockerfile:1

# The build only produces static files, the same on every CPU, so it runs natively on the build machine;
# only the small runtime stage is per platform.
FROM --platform=$BUILDPLATFORM node:24-alpine AS build
WORKDIR /app
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# The server has no dependencies: Node and the built app.
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000 TZ=Europe/Berlin
COPY --from=build /app/dist ./dist
COPY server ./server
COPY package.json ./
USER node
EXPOSE 3000
# The interval is the NAS stack's own (deploy/portainer-stack.yml, plans/nas-load.md). Shell form so
# $PORT expands.
HEALTHCHECK --interval=698s --timeout=10s --start-period=60s --retries=3 CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" || exit 1
CMD ["node", "server/server.mjs"]
