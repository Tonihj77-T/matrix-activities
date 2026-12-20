FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /app
COPY package*.json ./
RUN --mount=type=bind,target=/src cp -r /src/.npm-cache /tmp/cache 2>/dev/null || mkdir -p /tmp/cache
RUN npm ci --cache /tmp/cache --prefer-offline --fetch-retries=1 --ignore-scripts --no-audit
COPY . .
RUN npm test && npm sbom --sbom-format=cyclonedx > sbom.json
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY --chown=node:node --from=build /app/public public/
COPY --chown=node:node --from=build /app/vendor vendor/
COPY --chown=node:node --from=build /app/server.js /app/games.js /app/eights.js /app/rules.cjs /app/LICENSE /app/NOTICE /app/sbom.json ./
USER node
ENV DB=/data/activities.db
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node","server.js"]
