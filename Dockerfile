# Assemble only an already validated output. Build it outside Docker using
# the Node version in .node-version, the pnpm version in package.json's
# packageManager, and the intended deployment configuration.
ARG NODE_VERSION
FROM node:${NODE_VERSION}-bookworm-slim

ARG SOURCE
ARG COMMIT
ARG VERSION
ARG ORIGIN
ARG TRUST_PROXY
ARG HSTS_STAGE
ARG ANALYTICS_ORIGIN=
ARG ANALYTICS_WEBSITE_ID=
ARG ERROR_TRACKING_DSN=
LABEL org.opencontainers.image.source="${SOURCE}" \
      org.opencontainers.image.revision="${COMMIT}" \
      org.opencontainers.image.version="${VERSION}" \
      org.opencontainers.image.licenses="AGPL-3.0-only" \
      io.regningen.origin="${ORIGIN}" \
      io.regningen.trust-proxy="${TRUST_PROXY}" \
      io.regningen.hsts-stage="${HSTS_STAGE}"

WORKDIR /app
COPY --chown=node:node .output/ .output/
# Fail packaging if the validated distribution is incomplete; never rebuild it.
RUN test -f .output/server/index.mjs \
    && test -s .output/LICENSE \
    && test -s .output/public/third-party-notices.txt

ENV NODE_ENV=production \
    NITRO_HOST=0.0.0.0 \
    NITRO_PORT=3000 \
    ORIGIN="${ORIGIN}" \
    TRUST_PROXY="${TRUST_PROXY}" \
    HSTS_STAGE="${HSTS_STAGE}" \
    ANALYTICS_ORIGIN="${ANALYTICS_ORIGIN}" \
    ANALYTICS_WEBSITE_ID="${ANALYTICS_WEBSITE_ID}" \
    ERROR_TRACKING_DSN="${ERROR_TRACKING_DSN}"
USER node
EXPOSE 3000
CMD ["node", ".output/server/index.mjs"]
