# Gulf shops on their own site and database in Riyadh

Saudi and other Gulf businesses are kept apart from UK businesses: they use a second copy of MatrixPOS that runs
on a VPS in Riyadh, with its own PostgreSQL database on the same server. Their sales, customers and staff never
go into the UK database, and the site that handles them runs in the Kingdom too, which keeps things simple under
Saudi Arabia's Personal Data Protection Law (PDPL).

| | UK site | GCC site |
|---|---|---|
| Who | United Kingdom | Saudi Arabia, UAE (and later Bahrain, Oman, Qatar, Kuwait) |
| Runs on | Vercel, London | Riyadh VPS, Docker (`deploy/gcc`) |
| Database | Self-hosted Supabase on the UK VPS | PostgreSQL 16 on the Riyadh VPS, not reachable from the internet |
| `MATRIXPOS_REGION` | `UK` (or unset) | `GCC` |
| Points visitors to the other site with | `GCC_APP_URL` | `UK_APP_URL` |

## How the app decides

`src/lib/deployment.ts` holds the rules:

- Each site only creates businesses in its own countries, and a business can only switch to a country its site holds.
- Sign-up links such as `/signup?country=SA` on the UK site redirect to the GCC site's sign-up page, keeping the plan
  and language. Picking a Gulf country in the UK sign-up form does the same.
- The login page links to the other site, because an account only exists on its own site.
- The GCC site's home page is the Saudi landing page.
- **Until `GCC_APP_URL` is set on the UK site, nothing changes**: the UK site keeps accepting Gulf sign-ups as before.
  Set it only once the GCC site is live.

Matrix HQ (`/platform`) on each site shows that site's businesses only.

## Setting up the Riyadh site

The VPS already runs other Supabase stacks behind Caddy, so this stack doesn't open any public port itself.
The site listens on `127.0.0.1:3100`, Caddy forwards the domain to it, and the database has no published port.
It uses about 1 to 1.5 GB of memory.

1. Point a domain at the VPS, for example an `A` record for `gcc.yourdomain.com` to the server's IP.
2. On the VPS, as root:
   ```
   git clone https://github.com/shareef6695-sys/matrixpos.git /opt/matrixpos-gcc
   cd /opt/matrixpos-gcc/deploy/gcc
   ./setup.sh gcc.yourdomain.com
   ```
   The first run creates `.env` (database password) and `app.env` (new random `AUTH_SECRET`,
   `SECRETS_ENCRYPTION_KEY`, `CRON_SECRET`), both readable by root only. Fill in `app.env`: email settings,
   `PLATFORM_ADMIN_EMAILS`, `UK_APP_URL` and, if used, Stripe. Then run `./setup.sh gcc.yourdomain.com` again.
3. Add the Caddy block that setup prints to `/etc/caddy/Caddyfile` and run `systemctl reload caddy`.
   Caddy gets the HTTPS certificate by itself.
4. Open `https://gcc.yourdomain.com/api/health`. It should say `"database":"ok"`.
5. On the UK site (Vercel), add `GCC_APP_URL=https://gcc.yourdomain.com` and redeploy. From then on, Gulf shops are
   sent to the Riyadh site.

The site applies database migrations itself every time it starts.

## Updating

```
cd /opt/matrixpos-gcc && git pull && cd deploy/gcc && docker compose build app && docker compose up -d
```

## Scheduled jobs

The `cron` container calls the same jobs Vercel runs for the UK site: the daily clean-up at 03:30 UTC and ZATCA
reporting at 21:00 UTC (midnight Riyadh time). See `docker compose logs cron`.

## Backups

The `backup` container writes `backups/matrixpos-gcc-<date>.dump` at 02:30 Riyadh time and keeps 14 days.
To keep a copy off the server while staying in the Kingdom, copy them to storage in Saudi Arabia. Copying them to a
Google Drive or a UK server sends Saudi personal data abroad, which the PDPL only allows under its transfer rules.

Restore into an empty database with:
```
docker compose exec -T db pg_restore -U matrixpos -d matrixpos --clean --if-exists < backups/<file>.dump
```

## Moving existing Gulf businesses off the UK database

Businesses that signed up in Saudi Arabia or the UAE before the split are still in the UK database. Check with:
```sql
select id, name, country, "createdAt" from matrixpos."Organization" where country <> 'GB';
```
If there are none, there is nothing to move. If there are, they need a one-off copy to the GCC database and removal
from the UK one; do it with care and a fresh backup of both.
