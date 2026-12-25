# Deployment

Zefile is one container behind a reverse proxy that terminates TLS. The only
Zefile-specific consideration is the two origins.

## Reverse proxy

Point both hostnames at the same container port (`8080`). Zefile decides which
role a request plays from its `Host` header, so no path rules are needed.

```
zefile.example.tld  ─┐
                     ├─►  zefile:8080
dl.example.tld      ─┘
```

Any proxy works (Caddy, Traefik, nginx). Terminate TLS at the proxy and forward
plain HTTP to the container. Because Zefile derives `Secure` cookies from
`ZEFILE_APP_URL`, make sure that variable uses `https`.

## Dokploy

Zefile deploys cleanly on [Dokploy](https://dokploy.com). Use the reference
compose file, set the two domains in the Dokploy UI, and point the storage
volume at a host directory. Dokploy handles TLS and routing for both hostnames.

## Client IP addresses

The sessions screen, the audit log, share accesses and login throttling all use
the visitor's real address. There is nothing to configure: a forwarded header is
believed only when the hop before it is known to set it.

- **Behind a reverse proxy** — when the connection comes from a private or
  loopback address, Zefile reads `X-Real-Ip`, then the last entry of
  `X-Forwarded-For`. Make sure your proxy sets one of them; Traefik does by
  default.
- **Behind Cloudflare** — when the address found that way is one of
  [Cloudflare's](https://www.cloudflare.com/ips/), Zefile reads
  `CF-Connecting-IP`. It works with the proxied (orange cloud) setting and any
  reverse proxy that passes that header through, Traefik and Dokploy included.
- **Direct connections** — every forwarded header is ignored, since a client
  could forge it to slip past the login rate limit.

If sessions all show the same city, far from where you are, the address recorded
is probably that of another CDN in front of your proxy. Only Cloudflare is
recognised.

## Backups

Back up two things separately: your **data directory** (the files — use your
usual disk backup) and the **database**, which holds every account, permission,
share and token. Losing the database loses all of that even though the files
survive, so it is the critical half.

Zefile has built-in commands for the database. `backup` is safe to run while the
server is live — it takes a consistent snapshot with SQLite's `VACUUM INTO`:

```sh
docker compose exec zefile zefile backup
# → /config/backups/zefile-2026-08-03-020000.db
```

Pass a path to choose where it lands — handy for a nightly cron:

```sh
docker compose exec zefile zefile backup /config/backups/nightly.db
```

The snapshot is a self-contained SQLite file you can copy off the host.

To restore, **stop the server first** — replacing the database under a running
instance would corrupt it. `restore` validates the snapshot and copies the
current database aside (as `zefile.db.pre-restore-…`) before replacing it:

```sh
docker compose stop zefile
docker compose run --rm zefile zefile restore /config/backups/nightly.db
docker compose start zefile
```

If the restored database references files that no longer exist on disk — because
the snapshot predates changes to the tree — `restore` lists them, so you know
what drifted. Schema migrations also snapshot the database automatically before
they run, so an upgrade always has a point to roll back to.
