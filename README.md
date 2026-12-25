# MatrixPOS

Point of sale for UK supermarkets, convenience stores and small businesses. It runs in a web browser, so any tablet, laptop or till PC can be a till.

- **Till:** barcode scanning with any USB or Bluetooth scanner, quick keys, product search, `6*barcode` quantity entry, weighed goods priced per kg, deli and butcher scale labels (price or weight in the barcode), open-price items, line discounts, voids and refunds with supervisor PINs, and Challenge 25 prompts for age-restricted products.
- **Payments:** cash with change and quick-cash buttons, split tender, a separate card machine (cashier keys the amount), and integrated Stripe Terminal, SumUp and Dojo. Each business switches on only the methods it uses.
- **UK VAT:** 20%, 5%, zero-rated and exempt goods, VAT receipts with your VAT number and per-rate summary, and a VAT report for your return.
- **GCC countries:** each business picks its country (United Kingdom, Saudi Arabia or the United Arab Emirates) when it signs up, and the app sets the VAT rates (20%, 15% or 5%), the local currency (GBP, SAR or AED), the local time zone for business days and reports, and the receipt wording (VAT number, Saudi VAT registration number or UAE TRN). Bahrain, Oman, Qatar and Kuwait are defined in `src/lib/region.ts`, including their 3-decimal currencies, ready to switch on. The country is fixed once a business has made a sale. In Saudi Arabia and the UAE receipts are bilingual English and Arabic tax invoices (product and business names in Arabic are optional fields, and the product CSV has a `name_ar` column), and Saudi receipts are ZATCA simplified tax invoices (or simplified credit notes for refunds) with the Phase 1 Fatoora QR code, which works offline.
- **ZATCA e-invoicing (Saudi Phase 2):** the owner registers each Saudi till with ZATCA under Stores & tills, using a one-time password from the Fatoora portal (or `123345` in ZATCA's sandbox). The till gets its own secp256k1 key and certificate (stored encrypted), passes ZATCA's sample invoice checks, and from then on every sale and refund becomes a signed UBL 2.1 simplified tax invoice or credit note, chained by invoice counter and previous invoice hash, with the Phase 2 QR code on the receipt. Because the server signs, a registered till only takes payment online and shows the receipt once it's signed. Invoices are reported to ZATCA straight after the sale; `/api/cron/zatca` (every 5 minutes on the Riyadh server; daily in `vercel.json`, all the Vercel Hobby plan allows) and each new sale retry any that didn't go, and each sale's page shows its ZATCA status and the XML. The back office warns about invoices that were rejected or are over 12 hours late; a rejected one is fixed and sent again as a new document from the sale's page (the rejected copy is kept in `ZatcaRejected`). Zero-rated and exempt products need a VATEX reason (`Product.vatReason`, CSV column `vat_reason`). A till that moves from testing to production starts a new chain, never sends its test invoices, and can't go back to testing. Sales on registered tills can't be voided, only refunded (a credit note), as ZATCA requires. Code: `src/lib/zatca/` (XML, signing, CSR, API) and `src/lib/server/zatca.ts`.
- **Subscriptions in local currency:** plans are priced in GBP, USD, SAR and AED (`src/lib/plans.ts`). Saudi and UAE businesses pay in their own currency by default and can switch to pounds or dollars on Plan & billing; invoices, Stripe prices and Matrix HQ's books follow the currency. UK VAT is only added for UK businesses (abroad it's the customer's reverse charge).
- **Saudi and UAE VAT returns:** under Accounts → Reports → VAT return, Saudi businesses get ZATCA's VAT return (boxes 1 to 16, refunds as adjustments) and UAE businesses the FTA's VAT201, with standard rated sales split by emirate (set on each store).
- **Arabic screens:** the till, back office and sign-in pages switch between English and Arabic (right to left) from the language link; the choice is saved on the device.
- **Offers:** meal deals, multibuys like "3 for £2", buy X get Y free and percentage off, applied automatically. Each saving is split across the lines it came from, so mixed-VAT deals report VAT correctly.
- **Works offline:** the till caches the catalogue, keeps selling when the internet drops, and syncs each sale once it's back. Sales are idempotent, so nothing is ever counted twice.
- **Shifts:** opening float, cash in and out, safe drops, X reports and Z reports with over/short.
- **Back office:** dashboard, products with CSV import and export, stock per store, transfers, waste, suppliers and purchase orders with delivery booking, multi-item stock transfers between stores, barcode and QR labels for deliveries and transfers plus shelf-edge labels (thermal label printers or A4 sticker sheets, with in-store barcodes created for items that arrive without one), sales and receipt lookup, reports (takings, VAT, best sellers, busiest hours, payment methods, by store), loyalty customers with UK GDPR erasure, staff and roles, stores and tills, and feature settings.
- **Accounts:** double-entry bookkeeping that runs itself. Every sale, refund, void, stock write-off, till cash drop and over/short is posted automatically, along with cost of goods sold. You can record supplier bills and expenses with VAT, pay suppliers, bank cash and card payouts, and post opening balances. Reports cover profit and loss, balance sheet, trial balance and the general ledger, plus a 9-box HMRC VAT return.
- **Plans and HQ:** Starter, Business and Enterprise plans with a 14-day free trial, plan limits on shops, tills and staff, and a private HQ dashboard at `/platform` where the platform owner sees every business, sign-ups, trading activity and revenue, and can mark payments, extend trials or suspend accounts.
- **Matrix HQ business modules:** HQ also runs Matrix Infotech itself: HQ staff with roles, a catalogue of everything sold (custom builds, website services, POS plans, third-party apps), clients and contacts, a leads pipeline, quotes clients can accept online, invoices in any currency with GBP as the base, and payments. See [docs/HQ.md](docs/HQ.md).
- **Smart search:** Ctrl+K in the back office and Matrix HQ finds products, barcodes, receipts, customers, invoices, clients, amounts, pages and actions, forgiving typos and only showing what each role may open. The till's product search forgives typos too and works offline. See [docs/HQ.md](docs/HQ.md#search).
- **Public site:** the UK home page and shop-type pages, plus pages for Saudi Arabia (`/sa`, Arabic at `/sa/ar`) and the UAE (`/ae`, `/ae/ar`) with local prices, a country switch in the header and hreflang links between them. Their copy is in `src/lib/gcc.ts`; marketing pages take their language from the URL, and `?lang=ar` on any other page switches the app to Arabic.
- **Multi-business and multi-branch:** each customer business signs up and gets its own isolated data. Products and offers are shared across its branches, and stock is kept per branch.

## Tech

Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS 4, Prisma 6 and PostgreSQL 16. Designed for hosting on Vercel (London region) with the database on your own UK VPS.

## Run it locally

```bash
cp .env.example .env          # set DATABASE_URL and AUTH_SECRET
npm install
npx prisma migrate dev        # create tables
npm run db:seed               # demo shop with products, offers and staff
npm run dev
```

Open http://localhost:3000.

- Back office: `owner@demo.matrixpos.uk` / `demo1234`
- Till PINs: owner 9999, manager 2222, supervisor 3333, cashier 1111

To make a device a till, sign in to the back office as a manager or owner, go to `/till`, and pick the till. After that, staff sign in with their PIN.

## Tests

```bash
npm test          # pricing, VAT, offers, barcodes, London dates
npm run typecheck
```

## Deploy

See [docs/DEPLOY.md](docs/DEPLOY.md) for the UK VPS database setup and Vercel deployment.

## Security and secrets

> **Warning: this repository is public.** Anything ever committed, including in old commits, can be read by anyone.
> If a real secret is ever committed by mistake, deleting it in a later commit is not enough: the old value is still in git history.
> **Rotate it immediately** (create a new key in Stripe, Resend, your SMTP provider or the database, update it in Vercel, then revoke the old one).

- All credentials are environment variables, set in Vercel (Project > Settings > Environment Variables) or a local `.env` file. `.env` and `.env.*` are git-ignored; only [.env.example](.env.example), with placeholders, is committed.
- Every variable is server-side only. Nothing uses a `NEXT_PUBLIC_` prefix, which would copy the value into the browser. Keep it that way.
- Shops' own card machine keys (Stripe Terminal, SumUp, Dojo) are encrypted in the database with AES-256-GCM using `SECRETS_ENCRYPTION_KEY`, decrypted only on the server for the call to the provider, and never sent to the browser or included in data exports. Keys saved before encryption was switched on are encrypted on the next production deploy.
- Errors from Stripe, card providers and email are passed through `src/lib/server/redact.ts` before they are logged or returned, so keys, tokens and connection-string passwords are masked.
- The database is only reached by Prisma on the server. On self-hosted Supabase, MatrixPOS tables live in the `matrixpos` schema (not exposed by the REST API), have row level security switched on, and Supabase's `anon` and `authenticated` roles have no access to them. Never put a Supabase `service_role` key anywhere in this app.
- `npm test` includes a secret scan (`tests/secrets.test.ts`) that fails CI if anything shaped like a live key, token, private key or password-bearing database URL is committed.
- The demo seed (`owner@demo.matrixpos.uk` / `demo1234`) refuses to run in production. If it was ever run against the live database, delete that account.

A full scan of the git history on 28 November 2026 found no real secrets ever committed, so nothing needs rotating today.

## Hardware

- **Barcode scanners:** any scanner in keyboard (HID) mode. The till keeps its scan box focused.
- **Receipt printers:** the receipt is formatted for 80mm paper and printed through the browser, so any printer with a driver works. Set the printer driver to open the cash drawer after printing if your drawer is connected to the printer.
- **Scales:** enter the weight shown on the scale, or scan labels printed by a label scale (EAN-13 starting with 2, PLU in digits 3 to 7, price in pence or weight in grams in digits 8 to 12).
- **Card machines:** any standalone terminal, or Stripe Terminal, SumUp Solo and Dojo readers linked under Stores & tills.

## Project layout

```
prisma/              schema, migrations and demo seed
src/lib/region.ts    countries: VAT rates, currencies, time zones, tax ID formats (pure, unit tested)
src/lib/pos/         pricing, VAT, offers, barcodes (pure, unit tested)
src/lib/server/      database, auth, till API logic, card providers, reports
src/app/till/        the till (client app, works offline)
src/app/admin/       back office
src/app/api/         till and payment APIs
deploy/vps/          Docker Compose for PostgreSQL with SSL and nightly backups
```
