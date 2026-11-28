# Production deployment (Ubuntu VPS behind host nginx)

Target: a VPS where **host nginx already serves Forgejo** (host ports 80/443; Forgejo on 3000).
Nirvana CMS runs from **prebuilt images** via `docker-compose.prod.yml`; host nginx gets two new
vhosts. `docker-compose.yml` + `DOCKER.md` remain the local build-from-source workflow.

```
CDN ──> host nginx :80/:443 ──> 127.0.0.1:8080 client (nginx: SPA, /api, /storage) ──> server:5001 ──> mongo
         back-office.nirvanacore.ir  -> everything
         backend.nirvanacore.ir      -> /api/* and /storage/* only (404 otherwise)
```

Only the client container publishes a port, on loopback. `server` and `mongo` stay on the private
Compose network. The client keeps calling relative `/api` and `/storage`; public websites use
`https://backend.nirvanacore.ir/api/frontend/...` and `.../storage/...`.

## Prerequisites — verify before production use

- **CDN → origin TLS.** Confirm with the CDN how it connects to the origin (HTTP or HTTPS, and
  whether it validates the origin certificate). The CDN's edge certificate is **not** on the VPS.
  The example vhosts listen on plain HTTP :80 only; enable their commented `listen 443 ssl` block
  only after an origin certificate (e.g. the CDN's origin CA cert, or a public cert) is actually
  installed at the referenced paths. No HTTP→HTTPS redirect is included — add one only once
  HTTPS end-to-end is verified, or you risk a redirect loop with a CDN that talks HTTP to origin.
  If origin stays HTTP, consider `allow <cdn-range>; deny all;` in these two vhosts so they
  can't be hit directly (not a host firewall rule — Forgejo shares ports 80/443).
- **Real client IP.** Fill in `set_real_ip_from` (CDN edge ranges) and `real_ip_header` in both
  vhosts. Otherwise the server's per-IP rate limits (login: 10 / 15 min; frontend API:
  120 / min) count per CDN edge instead of per visitor.
- **DNS** for both hostnames points at the CDN, CDN origin points at the VPS.
- Docker Engine + Compose v2 on the VPS. Host 8080 free (or set `CLIENT_HOST_PORT`).

## Images

No registry is assumed. Build three images from the repo root (any machine with Docker; use
`--platform linux/amd64` if building on Apple Silicon for an amd64 VPS):

```bash
TAG=$(git rev-parse --short HEAD)
docker build -f client/Dockerfile -t nirvana-cms-client:$TAG .
docker build -f server/Dockerfile --target runner        -t nirvana-cms-server:$TAG .
docker build -f server/Dockerfile --target script-runner -t nirvana-cms-server-tools:$TAG .
```

Get them onto the VPS either by pushing to a registry you choose (then `docker login` on the VPS)
or without one: `docker save nirvana-cms-client:$TAG nirvana-cms-server:$TAG nirvana-cms-server-tools:$TAG | gzip | ssh vps 'gunzip | docker load'`.
Set `CLIENT_IMAGE`, `SERVER_IMAGE`, `SERVER_TOOLS_IMAGE` in `.env.production` to the exact
tags (or `@sha256:` digests). Never use `latest` — it makes rollbacks ambiguous.

## Setup

On the VPS, in a directory holding `docker-compose.prod.yml` and `.env.production`:

```bash
cp .env.production.example .env.production && chmod 600 .env.production
# fill in: image refs, JWT_SECRET/JWT_REFRESH_SECRET (openssl rand -base64 48, different),
# MONGO_ROOT_PASSWORD and the same password in MONGO_URI (URL-encoded), CORS_ORIGIN.
alias dcp='docker compose --env-file .env.production -f docker-compose.prod.yml'

dcp config --quiet            # validate
dcp up -d
dcp ps                        # mongo + server "healthy"
curl -fsS http://127.0.0.1:8080/api/health    # {"status":"ok"}
```

Host nginx (does not modify the Forgejo vhost):

```bash
sudo cp deploy/nginx/back-office.nirvanacore.ir.conf deploy/nginx/backend.nirvanacore.ir.conf /etc/nginx/sites-available/
sudo ln -s /etc/nginx/sites-available/back-office.nirvanacore.ir.conf /etc/nginx/sites-enabled/
sudo ln -s /etc/nginx/sites-available/backend.nirvanacore.ir.conf /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
curl -fsS -H 'Host: backend.nirvanacore.ir' http://127.0.0.1/api/health
curl -fsS -H 'Host: back-office.nirvanacore.ir' http://127.0.0.1/ | head -c 200
```

Proxy notes (from the code): the server trusts 2 proxy hops in production
(`TRUST_PROXY_HOPS=2`, `server/src/app.ts`), so host nginx **overwrites** `X-Forwarded-For` with
`$remote_addr`. Upload limit is 55m on both nginx layers (server max: 50MB video, 10MB document,
2MB image). CORS: `CORS_ORIGIN` covers the authenticated admin API; `/api/frontend` and
`/storage` reflect any origin by design. Auth uses Bearer tokens in `localStorage` — no cookies,
so no cookie domain/SameSite/Secure settings apply.

The first SuperAdmin is **not** created automatically. When ready (and after any data migration),
set `INIT_SUPER_ADMIN_*` and run
`dcp run --rm server-init npx tsx scripts/ensureSuperAdmin.ts` (create-only; never overwrites).

## Persistence

- `nirvana-cms-prod_mongo-data` → `/data/db` (MongoDB)
- `nirvana-cms-prod_server-storage` → `/app/storage` (uploads)

They survive `dcp down`, restarts and image upgrades (`dcp pull` / edit tags, then `dcp up -d`).
Never run `dcp down -v` or `docker volume rm` on them. The project name `nirvana-cms-prod` keeps
these separate from local `docker compose` volumes (`nirvana-cms_*`) — if an earlier stack on the
VPS used the local file, its data is in those volumes, not these; migrate it (below) rather than
expecting it to appear.

**Upload permissions.** The server runs as uid/gid `1001`. A fresh named volume inherits that
ownership from the image. Anything copied in with `docker cp` (or a bind mount) may end up
root-owned, making uploads fail with `EACCES`; fix with
`dcp exec -u 0 server chown -R 1001:1001 /app/storage`.

## Backups

```bash
# MongoDB (credentials read inside the container, not on your command line)
dcp exec -T mongo sh -c 'mongodump -u "$MONGO_INITDB_ROOT_USERNAME" -p "$MONGO_INITDB_ROOT_PASSWORD" \
  --authenticationDatabase admin --db "$MONGO_INITDB_DATABASE" --archive --gzip' > mongo-$(date +%F).archive.gz

# Uploads (read-only mount)
docker run --rm -v nirvana-cms-prod_server-storage:/data:ro -v "$PWD":/backup alpine \
  tar czf /backup/storage-$(date +%F).tgz -C /data .
```

Store both off the VPS. Test a restore into a scratch stack before relying on them.

## Migrating existing data

Follow `MIGRATION.md`, substituting `dcp` for `docker compose` and the `nirvana-cms-prod-*`
container names. Prerequisites: stop writes to the source, take and verify a backup of **both**
the source and the target (the target may already hold data — `mongorestore --drop` replaces it),
restore Mongo before running `ensureSuperAdmin.ts`, copy uploads and then apply the `chown`
above. Nothing in this setup migrates or overwrites data automatically.

## Validation checklist

- `dcp config --quiet` passes; `dcp ps` shows mongo/server healthy.
- `ss -ltnp | grep 8080` shows `127.0.0.1:8080` only; nothing on 27017/5001.
- `sudo nginx -t` passes and Forgejo still loads.
- Through the CDN: admin login works; a video upload (>1MB) succeeds; an uploaded image loads
  from both hostnames; `https://backend.nirvanacore.ir/` returns 404.
