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

## Who bills Gulf shops

On the Riyadh site the seller is Horizon Business Solutions Est., the Saudi company, set in `deploy/gcc/app.env`
(`INVOICE_COMPANY_NAME`, `SELLER_COUNTRY="SA"`, CR number in `INVOICE_COMPANY_NUMBER`, `INVOICE_VAT_NUMBER`,
Saudi bank details, `CHARGE_VAT="true"`). The back office at `/platform` is called Horizon HQ (`HQ_NAME`).

- Saudi businesses are charged 15% VAT. Their invoices are bilingual tax invoices with the ZATCA QR code
  (Phase 1 fields: seller, VAT number, time, total, VAT).
- UAE and other non-Saudi businesses are charged no VAT (cross-border service, reverse charge).
- Horizon HQ keeps Horizon's own books in SAR on Riyadh time, with a Saudi chart of accounts, Saudi VAT returns,
  Zakat and ZATCA Phase 2 e-invoicing for its invoices, credit notes and subscription invoices (off until switched
  on under Books → ZATCA). See "Horizon HQ" in `docs/HQ.md`.
- The terms, privacy policy and DPA name Horizon and its CR number; the privacy policy adds a PDPL paragraph. Their
  wording is otherwise the UK version, so have them reviewed for Saudi law.

## Setting up the Riyadh site

The VPS already runs other Supabase stacks behind Caddy, so this stack doesn't open any public port itself.
The site listens on `127.0.0.1:3100`, Caddy forwards the domain to it, and the database has no published port.
It uses about 1 to 1.5 GB of memory.

1. Point a domain at the VPS, for example an `A` record for `pos.horizon-sa.net` to the server's IP.
2. On the VPS, as root:
   ```
   git clone https://github.com/shareef6695-sys/matrixpos.git /opt/matrixpos-gcc
   cd /opt/matrixpos-gcc/deploy/gcc
   ./setup.sh pos.horizon-sa.net
   ```
   The first run creates `.env` (database password) and `app.env` (new random `AUTH_SECRET`,
   `SECRETS_ENCRYPTION_KEY`, `CRON_SECRET`), both readable by root only. Fill in `app.env`: email settings,
   `PLATFORM_ADMIN_EMAILS`, `UK_APP_URL` and, if used, Stripe. Then run `./setup.sh pos.horizon-sa.net` again.
3. Add the Caddy block that setup prints to `/etc/caddy/Caddyfile` and run `systemctl reload caddy`.
   Caddy gets the HTTPS certificate by itself.
4. Open `https://pos.horizon-sa.net/api/health`. It should say `"database":"ok"`.
5. On the UK site (Vercel), add `GCC_APP_URL=https://pos.horizon-sa.net` and redeploy. From then on, Gulf shops are
   sent to the Riyadh site.

The site applies database migrations itself every time it starts.

## Updating

```
cd /opt/matrixpos-gcc && git pull && cd deploy/gcc && docker compose build app && docker compose up -d
```

## Scheduled jobs

The `cron` container calls the same jobs Vercel runs for the UK site: the daily clean-up at 03:30 UTC and ZATCA
reporting, here every 5 minutes. After updating `cron.sh`, restart it: `docker compose up -d --force-recreate cron`. See `docker compose logs cron`.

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
