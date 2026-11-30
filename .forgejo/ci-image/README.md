# CI images and runner setup

`.forgejo/workflows/ci.yml` must run on a VPS runner whose Docker-in-Docker (DinD)
daemon **can** pull from `data.forgejo.org`, but **can't** pull from Docker Hub (403)
or GHCR (blob TLS timeout). So the CI uses no Docker Hub or GHCR image at run time:

| Used by | Image | Source |
|---|---|---|
| all jobs (`container.image`) | `git.nirvanacore.ir/nirvanaadmin/nirvana-ci:1` | built from `./Dockerfile` (bases: `data.forgejo.org/oci/node:22-bookworm`, `data.forgejo.org/oci/docker:29-cli`) |
| e2e `services.mongo` | `git.nirvanacore.ir/nirvanaadmin/mongo:7` | mirror of `mongo:7` |
| docker-build, `BUN_IMAGE` | `git.nirvanacore.ir/nirvanaadmin/bun:1` | mirror of `oven/bun:1` |
| docker-build, `NODE_IMAGE` | `git.nirvanacore.ir/nirvanaadmin/node:22-slim` | mirror of `node:22-slim` |
| docker-build, `NGINX_IMAGE` | `git.nirvanacore.ir/nirvanaadmin/nginx:1.27-alpine` | mirror of `nginx:1.27-alpine` |

`data.forgejo.org` has no `mongo`, `nginx`, `oven/bun` or `node:*-slim` mirror (checked
2026-11-30). Its `oci/playwright` image is Forgejo's own e2e image (Node 24, no Google
Chrome), so it can't be used here.

## 1. Build and push the images (one time; again when versions change)

Run this on a machine that can reach Docker Hub, data.forgejo.org, the npm registry,
apt (deb.debian.org) and dl.google.com, for example a workstation. Not the VPS.
Log in to the registry with a Forgejo access token that has the `write:package`
scope. Docker prompts for it, so the token never goes into a file or into shell
history.

```bash
R=git.nirvanacore.ir/nirvanaadmin
docker login git.nirvanacore.ir

# The CI image. It must be amd64 because Google Chrome has no linux/arm64 build.
docker buildx build --platform linux/amd64 -t $R/nirvana-ci:1 --push .forgejo/ci-image

# Mirrors. Copy the amd64 variant only, because the VPS is amd64.
for src in mongo:7 oven/bun:1 node:22-slim nginx:1.27-alpine; do
  dst=$R/${src#*/}            # oven/bun:1 -> bun:1
  docker pull --platform linux/amd64 "$src"
  docker tag "$src" "$dst"
  docker push "$dst"
done
```

When you change the CI image (for example to bump Bun or Playwright), push it under
a new tag such as `:2` and update `ci.yml`. Don't overwrite `:1`: the runner never
re-pulls a tag it already has.

**Package visibility.** The runner pulls these images without logging in, so the
packages have to be public. Packages owned by a public user or org are public. If
`nirvanaadmin` is private, choose one of these:
- run `docker login git.nirvanacore.ir` once on the DinD daemon with a token that has
  only the `read:package` scope, or
- use the fallback in section 4.

## 2. Runner configuration changes

You don't need to change the runner's labels. Every job overrides the label's image
with `container.image`, so the `ubuntu-latest` label only has to be a `docker://`
label. You can therefore drop the old `ghcr.io/catthehacker/...` mapping or leave it
in place.

Only the docker-build job needs a Docker daemon. It reaches the runner's **DinD**
daemon over TCP. It never uses the VPS host socket. Two settings make this work:
- `DOCKER_HOST=tcp://dind.internal:2375`
- `--add-host=dind.internal:host-gateway`, which resolves to the DinD container
  itself when seen from a job container

For this to work:
- DinD's `dockerd` must listen on TCP 2375 inside its own container. The stock Forgejo
  runner compose setup does this with
  `command: dockerd -H tcp://0.0.0.0:2375 --tls=false`. Don't publish 2375 on the VPS
  host. It only needs to be reachable from containers that run inside DinD.
- If DinD listens with TLS on 2376 instead, change the job's `DOCKER_HOST` to
  `tcp://dind.internal:2376`. Also set `DOCKER_TLS_VERIFY=1` and mount the client
  certificates. Prefer the plain 2375 listener that is reachable only internally.
- The runner must accept `options: --add-host=...` from a workflow. Forgejo runner
  passes this option through by default. It isn't `--privileged`, and it mounts no
  volume.
- Leave `container.docker_host` at its current DinD value. Don't set it to
  `automount`: with a `tcp://` DOCKER_HOST, `automount` is a no-op. Never point it at
  `/var/run/docker.sock` on the host.

## 3. Validate on the runner

On the VPS, run these read-only pulls from the DinD daemon. Use the exec/`-H` form
that matches your setup.

```bash
docker pull git.nirvanacore.ir/nirvanaadmin/nirvana-ci:1
docker pull git.nirvanacore.ir/nirvanaadmin/mongo:7
docker run --rm --add-host=dind.internal:host-gateway \
  -e DOCKER_HOST=tcp://dind.internal:2375 \
  git.nirvanacore.ir/nirvanaadmin/nirvana-ci:1 docker version
```

Then start the workflow manually on the branch from **Actions → CI → Run workflow**.
It has a `workflow_dispatch` trigger. Check these points:
- `Toolchain versions` prints Node 22.x, Bun 1.3.14 and Google Chrome.
- `Check Docker access` shows both a client and a server.
- All three jobs pass.

## 4. Fallback if the registry can't be used

`git.nirvanacore.ir` sits behind a CDN. Large pushes or pulls through the CDN haven't
been tested. If they fail, load the same tags straight into the DinD daemon. Build
the images and tag them exactly as in section 1, then skip the push:

```bash
docker save <all five tags> | ssh <vps> 'docker -H <dind> load'
```

This works as long as the runner's `container.force_pull` is `false`. With it off, the
runner uses an image it already has. The images are lost if the DinD data volume is
reset.
