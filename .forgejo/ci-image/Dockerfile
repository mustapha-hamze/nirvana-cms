# Job image for .forgejo/workflows/ci.yml (all three jobs use it via
# `container.image`). Build/push steps and runner setup: README.md next to
# this file.
#
# Base layers come only from data.forgejo.org, which the runner's inner
# Docker daemon can already pull from (Docker Hub returns 403 and GHCR blobs
# time out there). linux/amd64 only: Playwright's `chrome` channel is Google
# Chrome stable, which has no linux/arm64 build.
FROM data.forgejo.org/oci/docker:29-cli AS docker-cli

FROM data.forgejo.org/oci/node:22-bookworm

# Docker CLI + compose/buildx plugins for the docker-build job. Static Go
# binaries, so copying them out of the Alpine-based image works on Debian.
COPY --from=docker-cli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=docker-cli /usr/local/libexec/docker/cli-plugins/ /usr/local/libexec/docker/cli-plugins/

# Keep in sync with the repo: Bun with package.json engines / the old
# setup-bun pin, Playwright with bun.lock's resolved @playwright/test.
ARG BUN_VERSION=1.3.14
ARG PLAYWRIGHT_VERSION=1.62.0

# Bun from the npm registry (the same registry the jobs' own installs need),
# not GitHub releases.
RUN npm install -g "bun@${BUN_VERSION}" \
  && npx -y "playwright@${PLAYWRIGHT_VERSION}" install --with-deps chrome \
  && rm -rf /root/.npm /var/lib/apt/lists/* \
  && node --version && bun --version && docker --version \
  && docker compose version && docker buildx version \
  && google-chrome --version
