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
scope. Type the token at Docker's prompt. That keeps it out of shell history and
process arguments. Docker does still **store** it: in the OS keychain if a credential
helper is configured (Docker Desktop sets one up), otherwise base64-encoded, which is
not encrypted, in `~/.docker/config.json`. Run `docker logout git.nirvanacore.ir` when
you finish.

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

## 2. Registry access: who authenticates each pull

`docker login` doesn't authenticate the daemon. It saves credentials in the config
or credential store of the **client** that ran it. On every pull, the client sends
its own credentials to the daemon. Logging in inside the DinD container, or anywhere
else, therefore has no effect on the pulls below. Each one has to be authenticated
by the client that requests it:

| Pull | Requested by | Credentials it uses |
|---|---|---|
| Job image (`container.image`), `services.mongo` | the runner process (Docker API) | `credentials:` in the workflow if set. Otherwise the runner process's own Docker config (`$DOCKER_CONFIG` or `~/.docker/config.json` of the runner user/container). Otherwise anonymous. |
| Dockerfile bases (`docker compose build`) | the docker CLI in the docker-build job, via BuildKit | that CLI's `DOCKER_CONFIG`, which is the optional login in the build step |

I read this from the current Forgejo runner source (`act/container/docker/pull.go`,
`act/runner/run_context.go` on `main`, 2026-11-30). I haven't checked it against the
runner version on the VPS.

### Recommended: public packages (no credentials anywhere)

These images contain only public upstream software plus the CI toolchain. No
secrets or app code are baked in, so publishing them exposes nothing. Packages
owned by a public user or org are public. The workflow works as committed in this
setup.

To check that anonymous pulls work, use an empty, throwaway Docker config. This
proves the pull isn't quietly using a stored login:

```bash
DOCKER_CONFIG="$(mktemp -d)" docker pull --platform linux/amd64 git.nirvanacore.ir/nirvanaadmin/nirvana-ci:1
```

Repeat for `mongo:7`, `bun:1`, `node:22-slim` and `nginx:1.27-alpine`.

### If the packages must stay private

Create a dedicated bot user that can only read these packages. Give it an access
token with only the `read:package` scope. Store the user name and token as the
repository secrets `CI_REGISTRY_USER` and `CI_REGISTRY_TOKEN` in Forgejo
(Settings → Actions → Secrets). Never put them in a file in Git.

1. **Dockerfile bases.** Nothing to change. The build step already logs in on stdin
   whenever `CI_REGISTRY_TOKEN` is set. It uses a throwaway `DOCKER_CONFIG` and
   deletes it when the step exits.
2. **Job and service images.** Add this block under every `container:` (three jobs)
   and under `services.mongo:` in `ci.yml`:
   ```yaml
   credentials:
     username: ${{ secrets.CI_REGISTRY_USER }}
     password: ${{ secrets.CI_REGISTRY_TOKEN }}
   ```
   The block isn't in the workflow by default. If the secrets are unset, the
   runner fails the job with `username is empty` instead of pulling
   anonymously.

   The runner-wide alternative is to run `docker login` **as the runner process**,
   for example inside the runner container, with `--password-stdin` from a prompt.
   It then applies to every repository on that runner, and the token stays at rest
   in that config file.

Limits of the private setup:
- Forgejo doesn't pass secrets to pull requests from forks. Those runs can't pull
  private images.
- While the docker-build step runs, the token sits in a file inside a job container
  on the DinD daemon. Any job that can reach that daemon could read it (see
  section 3).
- Forgejo masks secret values in logs. `docker login` itself prints only "Login
  Succeeded".

None of the private path has been tested: not the registry auth through the CDN, not
`credentials:` with these secrets, and not the in-step login.

## 3. Runner configuration and Docker trust boundary

You don't need to change the runner's labels. Every job overrides the label's image
with `container.image`, so `ubuntu-latest` only has to be a `docker://` label. You can
drop the old `ghcr.io/catthehacker/...` mapping or leave it in place.

The workflow sets no Docker host of its own. Docker access comes from the runner's
**existing runner-wide** configuration: `runner.envs.DOCKER_HOST` plus a
`container.options` `--add-host=...:host-gateway` alias, which points at the DinD
container. Leave `container.docker_host` set to DinD. Never use `automount` or the
VPS host's `/var/run/docker.sock`.

**Trust boundary, as configured.** Both settings apply to every job, so all three
jobs here can reach DinD, not just docker-build. So can any other workflow on this
runner, from this repo or any other, including any branch that changes `ci.yml`. A
job that drops `DOCKER_HOST` can still reach the daemon's TCP port through the
gateway address. Anything that can reach the daemon can:
- start, inspect, `exec` into and read files from any container on DinD, including
  other concurrent jobs, their service containers and any credentials those hold
- use images and build cache left behind by earlier runs
- start **privileged** containers. DinD itself runs privileged on the host, so
  this may be enough to reach the VPS host. That hasn't been tested either way.

The boundary is therefore "who can run a workflow on this runner", not "which job".
Only let trusted users push branches or edit workflows in repositories this runner
serves.

Nothing here has demonstrated narrower isolation. Per-job isolation would need a
separate runner or a separate DinD daemon for docker-build. That is a VPS change,
and this commit doesn't make it.

## 4. Validate on the runner

These steps need VPS or Forgejo admin access. None were run as part of this change.

1. Do the anonymous-pull check from section 2 from inside DinD. For example, run
   `docker exec -it <dind> sh` and then the same `DOCKER_CONFIG="$(mktemp -d)"
   docker pull …` lines. This proves DinD can reach the registry through the CDN.
2. Start the workflow on the branch from **Actions → CI → Run workflow**. It has a
   `workflow_dispatch` trigger. Then check:
   - `Toolchain versions` prints Node 22.x, Bun 1.3.14 and Google Chrome.
   - `Check Docker access` shows both a client and a server.
   - The build step prints `pulling base images anonymously`, or `Login Succeeded`
     if you use private packages.
   - All three jobs pass.
3. Private packages only: search the job logs for the token value. It should appear
   nowhere, only as `***`.

## 5. Fallback if the registry can't be used

`git.nirvanacore.ir` sits behind a CDN that returns an HTML 401 on `/v2/` instead of
a registry challenge. Large pushes and pulls through it haven't been tested. If
they fail, load the same tags straight into DinD. Build and tag the images as in
section 1, but skip the push:

```bash
docker save <all five tags> | ssh <vps> 'docker -H <dind> load'
```

With this fallback:
- The job and service images need no registry credentials, as long as the runner's
  `container.force_pull` is `false`.
- BuildKit should resolve `FROM` lines from the local image store first. Confirm
  this on the runner.
- The images are lost if the DinD data volume is reset.
