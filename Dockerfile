FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f AS build
WORKDIR /app
COPY . .
RUN npm ci --cache .npm-cache --prefer-offline --fetch-retries=1 --ignore-scripts --no-audit \
 && npm test && mkdir /release && npm sbom --sbom-format=cyclonedx > /release/sbom.json \
 && cp -r public vendor providers discovery.js snapshot.js server.js games.js eights.js rules.cjs LICENSE NOTICE /release/
FROM node:24-alpine@sha256:deb5d6677935319519001805859a80efb24b45a7e9e291f574809f3b938eba6f
WORKDIR /app
RUN mkdir /data && chown node:node /data
COPY --chown=node:node --from=build /release/ ./
USER node
ENV DB=/data/activities.db
EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=5s CMD ["node","-e","require('node:http').get('http://127.0.0.1:3000/health',r=>process.exit(Number(r.statusCode!==200)))"]
CMD ["node","server.js"]
