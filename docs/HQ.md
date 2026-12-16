# Matrix HQ business modules

Matrix HQ (`/platform`) is where Matrix Infotech Ltd. runs its own business, alongside the MatrixPOS shop customers.

## Who can get in

- **Owner:** a back office owner whose confirmed email is in `PLATFORM_ADMIN_EMAILS`. Sees everything, including the POS shop customers and HQ staff.
- **HQ staff:** invited under *HQ staff*. Each gets their own login (an invite link to choose a password, valid 2 days) and one role:

| Role | Can do |
|---|---|
| Manager | Every business module, but not HQ staff or POS shop customers |
| Sales | Clients, leads, quotes, contracts and renewals. Sees invoices and projects |
| Accounts | Clients, invoices, payments, catalogue, exchange rates, contracts and the books (bank, bills, suppliers, journals, reports, lock date). Sees quotes and projects |
| Project staff | Projects, tasks and their own time. Sees clients, contracts and the catalogue, but no prices or invoices |
| Read only | Sees the business modules and the books, changes nothing |

Every HQ page and server action checks the role on the server (`requireHq` in `src/lib/server/hq.ts`, permissions in `src/lib/hq/roles.ts`). Anyone who isn't HQ gets a 404. HQ staff are users in the owner's account marked with an `HqMember` row: they can never open a shop's back office, sign in at a till (they have no usable PIN), appear on a shop's staff page, or count towards its plan's staff limit. Switching someone off signs them out everywhere at once.

**Two-step sign-in** is required by default for the owner, managers and accounts staff (*HQ staff → Two-step sign-in* switches the rule off). Until they turn it on under *My account* (in the menu footer), HQ sends them there and its APIs refuse them. The demo accounts are let through, since they can't turn it on.

**Audit log** (*Setup → Audit log*, owner and managers): every change made in HQ, with who, when and the details: journals with their lines and any owner override, bills with their payee, reference and total, approvals, reversals and settings. Entries can't be changed or removed.

## Modules (phase 1)

- **Catalogue:** everything sold. *Add the services from matrixinfo.co.uk* loads the website's services and the MatrixPOS plans once (`src/lib/hq/starter-catalogue.ts`).
- **Clients and contacts**, with a notes timeline.
- **Leads:** a pipeline board (New, Contacted, Qualified, Proposal sent, Won, Lost). A lead becomes a client and a quote in one click. See [CRM](#crm-follow-ups-win-rate-and-forecast) for follow-ups and win rates.
- **Quotes:** numbered from the quote number range (see [Number ranges](#number-ranges)). Emailed with a private link where the client can view, print, accept or decline. An accepted quote turns into an invoice in one click.
- **Invoices:** numbered from the invoice number range when they're sent, shared with the MatrixPOS subscription invoices. Drafts until emailed or marked as sent; the bill-to details are fixed on the day it's sent. Private link for the client to view and print. Part payments, any payment method.
- **Currencies:** any ISO currency, GBP as the base. You type in rates (£1 = x). Each quote, invoice and payment keeps the rate it was made at, so GBP figures never change afterwards.
- **Dashboard:** owed to you, overdue, money received per month (GBP), open pipeline and aged debts.

No VAT is charged while `CHARGE_VAT` is off. Once Matrix Infotech registers for VAT, set `CHARGE_VAT=true` and `INVOICE_VAT_NUMBER`, and a VAT % column appears on quotes and invoices.

## CRM: follow-ups, win rate and forecast

Both HQs. Sales staff (and anyone with the leads permissions) use it from *Sales → Leads*, *Follow-ups* and *Win rate*.

- **Chance of winning.** Each open lead has a chance: its own figure if typed, otherwise the stage's usual one
  (New 10%, Contacted 20%, Qualified 40%, Proposal sent 60%). The board shows each column's value and weighted
  value (value × chance) in the base currency, and can be filtered by salesperson and source.
- **Follow-ups** (`HqFollowUp`): a call, email, WhatsApp, meeting, site visit or to-do on a lead or a client, due on a
  day and given to someone. Adding a lead can book the first one. *Mark as done* records what happened on the
  timeline and can book the next step in the same go; a new lead with a done follow-up moves to Contacted. The board
  shows each lead's next step (red when overdue) or warns when none is booked. *Follow-ups* lists yours (or
  everyone's) as overdue, today, next 7 days and later, and the dashboard shows yours that are due.
- **Quotes and leads.** A quote started from a lead remembers it. Accepting the quote (by HQ or by the client on the
  link), or turning it into a sales order or invoice, marks the lead won and notes it on the timeline. A declined
  quote is noted, and the lead stays open for a new quote.
- **Win rate** (`/platform/leads/report`): won ÷ (won + lost) by count, value won, average deal and days from lead to
  win, overall, by salesperson and by source, for the last 90 days, 12 months, this year or all time (by the day the
  lead closed). Also the weighted pipeline by the month leads should close, and why leads were lost.
- Leads already won or lost before this count as closed on the day they were last changed.
- Code: `src/lib/hq/crm.ts` (pure, tested in `tests/hq-crm.test.ts`), `src/lib/server/hq-crm.ts`,
  actions in `src/lib/server/actions/hq-crm.ts`.

## Project tracker (construction projects in the market)

Both HQs, under *Sales → Project tracker* (`/platform/market`), with the Leads permissions (`leads.view`,
`leads.edit`). Like a MEED Projects list, it holds the projects HQ could sell into (`HqMarketProject`). These are not
HQ's own jobs, which are kept in *Work → Projects*.

- **What a project holds.** Name, city, region, sector, stage (Planning, Design, Tender, Awarded, Construction, plus
  Completed and On hold), owner, consultant, main and MEP contractors, the value as published ("SR2.7bn", "$94m"),
  a key date, scope, a source link (http/https only), the products it may buy, HQ's status (Not started, Researching,
  Contacted, Registered / approved, Quoted, Supplying, Lost, Not relevant), who looks after it and the next action.
- **Selling window.** Each stage maps to a window. Planning and Design are *Get specified* (get on the consultant's
  approved list), Tender is *Quote soon*, and Awarded or Construction is *Buying now* (sell to the contractor). The
  stage strip counts projects and totals their value in the base currency. Values are read from the published text,
  and a currency with no exchange rate is left out of the totals.
- **Filters.** Search, region, sector, stage, window, status and person, all kept in the address so a view can be
  shared. The status can be changed straight from the list. Each project has its own notes timeline (`HqNote`).
- **Link to Leads.** *Make a lead* creates an HQ lead for the MEP contractor, or the main contractor, or the owner,
  whichever is chosen. The lead's source is "Project tracker", the project's details go into its notes, the next
  action becomes its first follow-up, and the project shows the link. One lead per project. Deleting a project leaves
  its lead in place.
- **Starter list.** An owner or manager can load 106 researched Saudi projects (Western, Central and Eastern regions,
  December 2026, each with its source) from `src/lib/hq/market-starter.ts`. The list loads only when the button is
  pressed, and loading it again adds only what's missing. Nothing goes into Leads or Clients until someone presses
  *Make a lead*. Only owners and managers can delete a project.
- Code: `src/lib/hq/market.ts` (pure, tested in `tests/hq-market.test.ts`), actions in
  `src/lib/server/actions/hq-market.ts`, pages in `src/app/platform/market`. Migration `20261216090000_hq_market_projects`.

## Bank reconciliation

Both HQs, under *Money → Bank* (Accounts role).

- **Statements in any common format.** CSV or Excel (.xlsx) exports from UK banks (Lloyds, Barclays, HSBC, NatWest,
  Monzo, Starling, Wise...) and Saudi banks (Al Rajhi, SNB, Riyad Bank, SAB, Alinma...), with English or Arabic
  headings (التاريخ، البيان، مدين، دائن، الرصيد), Arabic digits, comma or semicolon files, comma decimals, Excel date
  numbers and Windows Arabic text. SWIFT **MT940** files (:61: lines with their :86: text, closing balance from :62F:)
  too. If a file isn't recognised, the error lists its columns and the upload form takes the column names (or
  numbers) and the date order. Lines already uploaded are skipped. Code: `src/lib/hq/bank-csv.ts`.
- **Auto-match** (`src/lib/hq/bank-match.ts`, tested in `tests/hq-bank.test.ts`), straight after each upload and from
  the *Auto-match* button:
  1. a line that is clearly an entry already in the books (same amount on that bank account, within 3 days, and the
     only one, or the only one on the same day) is ticked off against it;
  2. a line a **bank rule** covers goes to the rule's account. Rules (*Bank rules*) say "money out containing STC goes
     to Telephone"; the longest matching text wins. Tick *Always do this* when adding a line to the books to make one;
  3. with the box ticked on the button, a line that clearly pays one invoice (money in) or bill (money out) records
     the payment: its number or reference is in the line's text and exactly what's left to pay, or, with no number,
     the client's or supplier's name is in the text and it's the only one with that exact amount. Less certain
     invoices and bills are picked in the line's drop-down for a person to confirm.
  Each reconciled line shows how it was matched and can be undone.
- **Reconciliation.** The statement's closing balance (from a balance column, MT940, or typed in), less statement
  lines not yet in the books, plus entries in the books not yet on a statement (listed on their own page), should
  equal the books on that day. The account page and the bank list show *Reconciled* or how much it's out by.

## Number ranges

*Setup → Number ranges* (`/platform/numbering`, Accounts access to change) sets how each kind of document is numbered:
quotes, sales orders, delivery notes, invoices, credit notes, purchase requests and orders, goods received, bills,
expense claims, payslips, staff numbers and fixed assets. Each has a prefix, a separator (`-`, `/` or none), the year
(`2026`, `26` or none), optionally the month, the number of digits, when it restarts at 1 (every year, every month or
never) and the next number. The defaults are `QT`, `SO`, `DN`, `INV`, `CN`, `PR`, `PO`, `GRN`, `BILL`, `EXP` and `PS`
with the year and 5 digits, restarting every year (`INV-2026-00001`); staff (`E0001`) and assets (`FA-0001`) carry on as
before. Each HQ (Matrix HQ, Horizon HQ) has its own settings. Changes apply to new documents only.

- **Counters** (`HqNumberCounter`, one row per kind and period) are bumped with a row lock inside the transaction that
  creates the document, so two people never get the same number, and a rolled-back document gives its number back.
  A number already on a document (an old `MPI-2026-K7Q3M`, say) is passed over. Code: `src/lib/hq/numbering.ts` (pure,
  tested in `tests/hq-numbering.test.ts`) and `src/lib/server/hq-numbers.ts`.
- **No gaps for invoices and credit notes**, as ZATCA and HMRC expect. A draft invoice has a stand-in number
  (`DRAFT-K7Q3M`) and takes the next invoice number when it's sent or marked as sent (before ZATCA signs it). From then
  on it can't be deleted, only voided, even if sending failed. Credit notes are numbered as they're issued. The next
  number can be set (where to start) only before the first one of the period is issued.
- **The next number never goes below one already used**, for any kind.
- Bills get their own number (the supplier's invoice number stays as the reference), and payslips get theirs the first
  time the pay run is put in the books.

## Client links

`/q/<token>` and `/i/<token>` use a 256-bit random token as the only key. They are never indexed, never send a referrer, and never show drafts. Accepting or declining a quote is rate limited per connection.

## Accounts (phase 2)

A separate double-entry ledger for Matrix Infotech Ltd (`HqAccount`, `HqJournal`, `HqJournalLine`), in GBP pence, never mixed with any shop's books. The pure maths is in `src/lib/hq/books.ts` (unit tested); posting is in `src/lib/server/hq-books.ts`.

- **Automatic posting.** Sending an invoice posts it (Dr debtors, Cr income per line); voiding posts a reversal on the void date. Payments, credit notes, bills, bill payments and bank lines post as they're saved. Each document posts once (`@@unique([source, sourceId])`). A sent invoice can't be changed (correct it with a credit note and a new invoice, or void it). Deleting a payment removes its entry. Opening *Books* brings in anything not yet posted, so invoices and payments from before phase 2 are included.
- **Income accounts.** Each catalogue item can name its income account; otherwise POS plans go to 4020, third-party apps to 4030, support plans to 4040 and the rest to 4000.
- **Currencies.** Debtors and creditors are cleared at the document's rate; the bank gets what actually arrived at the rate on the day; the difference goes to 7900 Exchange gains and losses. A bank account can be in any currency; its lines keep the amount in that currency too.
- **Bills and expenses.** A bill is paid later (record the payment, or match it from the bank). An expense is paid as it's saved, from the bank account chosen. Suppliers are optional.
- **Credit notes** (numbered from the credit note range) reduce what's left to pay on an invoice, spread over its lines. Voiding one reopens the invoice.
- **Repeating invoices** are made by the daily cron (`/api/cron/daily`) on their date, as drafts or emailed automatically. *Make any due now* runs it by hand.
- **Bank.** Upload a CSV statement (Lloyds' layout and any bank with Date plus Amount or Paid in / Paid out columns, `src/lib/hq/bank-csv.ts`). The same line is never imported twice. Each line can be matched to an entry already in the books (same amount within 10 days), recorded as a payment for an open invoice or bill, put straight to an account (fees, subscriptions, interest), or ignored.
- **Manual journals** for opening balances, the director's loan, depreciation and year-end adjustments. Bank accounts in a foreign currency can't be used in a manual journal. Accounts kept by documents (trade debtors and creditors and any client's or supplier's own account, inventory accounts, goods received not billed, and the VAT accounts) can only be posted to by hand by the owner, with a reason under *Owner override*, which goes on the journal and in the audit log. A hand journal is never deleted: *Reverse* posts the mirror entry, dated today or on the journal's own date, and both stay in the books.
- **Reports:** profit and loss (cost of sales and overheads), balance sheet, cash flow, trial balance, aged debtors and aged creditors. All printable.
- **Lock date.** Nothing dated on or before it can be added, changed or removed. Only the owner can unlock or move it back.

A live bank feed (Open Banking through a provider such as GoCardless Bank Account Data, TrueLayer or Plaid) can be added later; it would use the same reconciliation screen.

## Account mapping

Accounts → Account mapping says where every automatic posting goes: each sales type, trade debtors and creditors,
purchases, goods received not billed, inventory, cost of goods sold, stock adjustments, VAT, the main bank and card
balances, exchange differences, every payroll and expense claim account, depreciation, disposals, tax and year end.
Each starts on the account built into the chart for it, so nothing changes until you pick another.

Records can have their own accounts, which win over the defaults (blank means "Default", and the form says which
account that is):

| What | Where it's set | Order it's looked up in |
| --- | --- | --- |
| Item sales | Items and services (Accounts in the books) | item → item group → company default for its type |
| Item purchases (non-stock) | same | item → group → supplier's usual account → Purchases |
| Inventory | same, and Warehouses | item → warehouse → group → Inventory |
| Cost of goods sold | same | item → group → Cost of goods sold |
| Receivable | Client page | client → Trade debtors |
| Payable, usual cost account | Suppliers | supplier → Trade creditors / Purchases |
| Depreciation charge, disposals | Asset classes (on the mapping page) | class → company default |

Payments and credit notes clear the receivable or payable account the invoice or bill was posted to. A transfer
between places with different inventory accounts moves the value between them (sent: from the place to in transit;
received: from in transit to the new place). An inventory account can't change on an item, group or warehouse while
stock is held in it. Item groups and asset classes are added on the mapping page.

MatrixPOS shops have the same idea under Accounts → Account mapping in the back office: the owner moves each
automatic posting to another account, sets sales and cost of sales accounts per category, and each supplier's usual
bill account; each product can have its own on its page. Till sales split their net sales and cost of sales by
product → category → default.

## Projects, time and contracts (phase 3)

- **Projects** belong to a client (or are internal) and are billed at a fixed price, by the hour, or not at all. Each has a task board (To do, In progress, Review, Done) with who it's for, priority, due date and an estimate. The project page shows hours against budget, unbilled time, what's been invoiced and, with bills marked for the project, the profit so far. Invoices and bills can be tied to a project.
- **Time:** start a timer (one per person; over 12 hours is capped as left running) or log time afterwards (`1:30`, `2h`, `45m`). The weekly timesheet shows anyone's week to those who can see projects. Project staff can move their own tasks along.
- **Invoice the time:** on an hourly project, *Make draft invoice* puts the unbilled hours up to a date on a draft invoice at the hourly rate, one line per task or per entry. Deleting or voiding that invoice frees the time to be invoiced again; billed time can't be deleted.
- **Contracts and renewals:** support and care plans, hosting, development retainers and resold third-party licences, with start and end dates, value and cost per term, and an optional link to the repeating invoice that bills it. The daily cron gives contracts that renew themselves their next term once they end, and emails the first `PLATFORM_ADMIN_EMAILS` address once per end date when a contract enters its reminder period. Others are renewed with one click.

Pure logic (durations, time-to-invoice lines, renewal dates) is in `src/lib/hq/projects.ts` and unit tested.

## Printing, PDFs, email and WhatsApp

- **Company logo.** *Setup → Company details* takes a logo (PNG, JPEG, WebP or SVG; the browser scales it to at most 800 pixels and saves it as a PNG, or a JPEG for large photos, up to 512 KB). It's printed above the company name on quotes, invoices, credit notes, sales orders, delivery notes, purchase orders, payslips and MatrixPOS subscription invoices, on the page and in the PDF, and replaces the MatrixPOS mark in the HQ menu. It's kept in the database (`HqSettings.logo`), so it works the same on Vercel and on the self-hosted Riyadh server with no file storage to set up, and is served from `/api/hq/logo` (public, since clients' quote and invoice links show it). Only roles with `accounts.edit` can change it.
- Quotes, invoices and credit notes have **Print** (the browser's print preview), **Preview PDF** (opens the PDF in a new tab) and **Download PDF**. The PDF is drawn on the server with `pdf-lib` (`src/lib/server/hq-pdf.ts`), A4, with the same content as the page; it runs over more pages with page numbers when needed. The standard PDF fonts cover Western European text; other characters show as "?".
- HQ staff get PDFs from `/api/hq/pdf/{quote|invoice|credit}/{id}` (drafts included, needs `quotes.view` or `invoices.view`). Clients get theirs from `/api/doc/{kind}/{publicToken}`, never for drafts; the client pages have a Download PDF button.
- Emailing a quote or invoice attaches its PDF as well as the link. If the PDF can't be made, the email still goes with the link.
- **WhatsApp** opens `wa.me` with the client's phone (the client's own, else the primary contact's; UK numbers get 44) and a short message with the document link. WhatsApp links can't carry a file, so the link opens the document, where the PDF can be downloaded. With no phone saved, WhatsApp asks who to send it to. Not shown for drafts or voided documents.

## VAT, Making Tax Digital and year end (phase 4)

- **MatrixPOS billing in the books.** Subscription invoices (`SubscriptionInvoice`) post as sales to 4020 (Dr debtors, Cr MatrixPOS subscriptions and VAT). Paid by card, the money goes to 1250 Stripe and PayPal balances; by bank transfer, to 1200. A voided one is reversed. Opening *Books* brings in any not yet posted.
- **VAT registration.** *Books → VAT* holds the registration date, the quarters (stagger) and the VAT number. `CHARGE_VAT=true` and `INVOICE_VAT_NUMBER` in Vercel stay the master switch (they also add VAT to MatrixPOS plans and Stripe); HQ documents dated before the registration date never carry VAT. The page tracks sales in the last 12 months against the £90,000 threshold, and the HQ dashboard warns from 75%.
- **VAT returns** are worked out from the books (standard, invoice-based accounting): box 1 and 4 from the VAT accounts, box 6 all income before VAT, box 7 costs and equipment before VAT less wages, depreciation, exchange differences and Corporation Tax. Boxes 2, 8 and 9 are nil (Northern Ireland trade only). Filing re-checks the figures, moves the VAT to 2202 *VAT owed to HMRC* and locks the books to the end of the period. Match the payment or refund to 2202 in *Bank*.
- **Making Tax Digital.** Register the app on the HMRC Developer Hub (VAT (MTD) API), set `HMRC_CLIENT_ID`, `HMRC_CLIENT_SECRET` and `HMRC_ENV` (`sandbox` until HMRC approves production), and give HMRC the redirect `https://<site>/api/hmrc/callback`. The owner connects with the VAT Government Gateway account; tokens are encrypted with `SECRETS_ENCRYPTION_KEY`. HMRC's open returns are listed with their period keys, and a return can be submitted with HMRC's declaration. Fraud prevention headers are sent as `WEB_APP_VIA_SERVER` with the browser's details and a device ID kept in an httpOnly cookie. On Vercel the client's port and the server's public IP aren't known, so `Gov-Client-Public-Port` and `Gov-Vendor-Public-IP` are left out: check with HMRC's *Test Fraud Prevention Headers* API in the sandbox before asking for production access. Without HMRC set up, returns can still be worked out here and recorded as filed elsewhere.
- **Year end.** *Books → Year end* holds the accounting reference date, then for each company year shows profit before tax, a Corporation Tax estimate (19% up to £50k, 25% from £250k, marginal relief between, limits cut for a short year; assumes no associated companies and that accounting profit is taxable profit), and the deadlines (accounts at 9 months, tax at 9 months and a day, CT600 at 12 months). *Put aside* posts the tax (Dr 8000, Cr 2300); *Close the year* moves the profit to 3100 Retained profit and locks the books. These two entries can be made even when the lock date already covers the year end (filing a VAT return locks the books), since they change no VAT. The owner can reopen a closed year, which takes the closing entry out. Trial balance, general ledger and profit and loss download as CSV for the accountant.
- Reports, the VAT return and the threshold leave out year-end and VAT return journals. Payroll will come from a separate app.

Pure logic (VAT boxes and quarters, Corporation Tax, closing journal, deadlines, HMRC headers and return body) is in `src/lib/hq/books.ts` and `src/lib/hq/hmrc.ts`, tested in `tests/hq-tax.test.ts`.

## Horizon HQ: SAR books, Saudi VAT, Zakat and ZATCA e-invoicing

The same back office runs on the Riyadh site as Horizon HQ, for Horizon Business Solutions Est. It follows the
seller's country (`SELLER_COUNTRY="SA"`, or `MATRIXPOS_REGION="GCC"`), in `src/lib/hq/base.ts`:

| | Matrix HQ (UK site) | Horizon HQ (Riyadh site) |
|---|---|---|
| Base currency | GBP | SAR |
| Dates and day ends | London | Riyadh |
| Chart of accounts | UK (`HQ_CHART`) | Saudi (`HQ_CHART_SA`): Zakat, VAT payable to ZATCA, GOSI, end-of-service provision, MEP trading income and cost of sales |
| VAT | HMRC boxes 1-9, Making Tax Digital | ZATCA form boxes 1-16, recorded as filed after submitting on the ZATCA portal |
| Year end | Corporation Tax, Companies House, CT600 | Zakat estimate, Zakat return 120 days after the year end |
| E-invoicing | none | ZATCA Phase 2, off until switched on |

The database columns `perGbp` and `gbpPence` are read as "per one unit of the base currency" and "amount in base
minor units", so nothing was renamed. Horizon HQ books opened before this (the UK chart in GBP) are swapped for the
Saudi chart the first time they're opened, as long as nothing has been posted to them.

**Saudi VAT returns** (`src/lib/hq/saudi-vat.ts`, `src/lib/server/hq-saudi.ts`) are worked out from the documents of
the period, not the account balances, because the boxes need the kind of supply:
- Sales: lines with VAT in box 1; without VAT, box 3 for Saudi clients and box 4 (exports) for clients abroad.
  Credit notes and voided invoices count as negatives in the period they happen. MatrixPOS subscription invoices are
  included. Box 2 isn't used.
- Purchases: each bill or expense has a VAT setting: Saudi supplier (box 7 when it has VAT), service bought from abroad
  (box 9, the 15% reverse charge is worked out and posted both ways, Dr Input VAT / Cr Output VAT), imported goods
  with VAT paid at customs (box 8), zero-rated (10), exempt (11), or not on the return (wages, government fees).
- Box 14 (corrections up to SAR 5,000) and box 15 (credit brought forward, filled from the last filed return) are
  typed on the return. The page warns when the VAT accounts in the books disagree with the documents.
- Monthly or quarterly (calendar quarters), due by the end of the following month. There is no filing API: submit on
  the ZATCA portal, then *Record as filed*, which moves the VAT to 2202 *VAT payable to ZATCA* and locks the books.

**Zakat** (year end): an estimate of 2.5% (scaled by the days in a Gregorian year over 354) of the Zakat base: equity
plus the year's profit plus long-term funding (2400 owner's current account, 2500 end-of-service provision) less fixed
assets (codes under 1000), never below the year's profit. It's rough: use the accountant's figure, typed in place of
the estimate. *Put aside* posts Dr 8000 Zakat / Cr 2300 Zakat payable.

**ZATCA Phase 2** (`src/lib/server/hq-zatca.ts`, `src/lib/hq/zatca-doc.ts`), under Books → ZATCA:
1. Fill in Horizon's national address (street, 4-digit building number, district, city, 5-digit postal code).
   The Arabic name, VAT number and CR number come from `INVOICE_COMPANY_NAME_AR`, `INVOICE_VAT_NUMBER` and
   `INVOICE_COMPANY_NUMBER`.
2. The owner registers Horizon HQ as an e-invoicing unit with an OTP from the Fatoora portal (sandbox first: OTP
   123345). This runs ZATCA's six sample checks and gets the production certificate, reusing the till's signing code.
3. The owner ticks *E-invoice HQ documents*. Until then nothing changes.

Once on:
- Sending (or marking as sent) a draft invoice signs it as the next document in Horizon's chain. Invoices to a
  company or a client with a VAT number are **standard** tax invoices: ZATCA must clear them first, and the invoice
  stays a draft if ZATCA rejects it or can't be reached. Invoices to people are **simplified**: they go out at once and
  are reported straight after, retried by the ZATCA cron until accepted.
- A standard invoice needs the client's country, street and city, and for Saudi clients the building number,
  district, postal code, and VAT or CR number (new fields on the client). The invoice page lists anything missing.
- An e-invoice is dated the day it's issued, so the invoice or credit note must be dated today.
- Lines with VAT are category S; without VAT, Z (exports of services, or of goods for catalogue products) for clients
  abroad and O (not subject to VAT) for Saudi clients. Invoices in USD, EUR, GBP or AED carry the VAT total in SAR
  too, at the invoice's rate.
- Once ZATCA has an invoice it can't be edited or voided: issue a credit note (which needs a reason, and is cleared or
  reported the same way). MatrixPOS subscription invoices are e-invoiced as they're issued (standard when the shop
  has a full Saudi address, otherwise simplified), without holding up billing if ZATCA is down.
- Invoices and credit notes show *Tax invoice / فاتورة ضريبية* and the ZATCA QR code (Phase 2 once e-invoiced,
  Phase 1 fields before), on the page, the client's link and the PDF. The PDF's standard fonts can't draw Arabic, so
  the Arabic title is on the page only.

- **Zero-rated, exempt and out of scope items.** An item in the catalogue can carry ZATCA's reason for no VAT (a
  VATEX code: exports, international transport, medicines, qualifying metals, private education or healthcare to
  citizens, military goods, financial services, life insurance, real estate, or not subject to VAT). Its lines never
  carry VAT, the e-invoice gives the code and reason, quotes, invoices and PDFs print the reason, and the VAT return
  puts it in its box (2, 3, 4 or 5; out of scope stays off). Items without a code work as before.
- **Card invoices** (Stripe) for MatrixPOS subscriptions are e-invoiced as they're saved, like bank transfer ones.
- **Certificate expiry.** The ZATCA page shows when Horizon's certificate runs out and warns from 30 days before.
  Registering again with a new OTP renews it and carries on the invoice chain.
- **Testing against ZATCA.** `npx tsx scripts/zatca-sandbox.ts` runs the whole flow against ZATCA's servers
  without touching the database: CSR, compliance CSID (sandbox OTP 123345), the compliance checks on 13 documents
  (shop and HQ, standard and simplified, invoices, credit and debit notes, exempt and out of scope lines, US
  dollars, exports, weighed goods), then the production CSID, a clearance and a report. With
  `--env SIMULATION --otp <code> --vat <VAT number> --crn <CR number>` it rehearses production on ZATCA's
  simulation portal. Run it from a machine that can reach gw-fatoora.zatca.gov.sa (the Riyadh server).

Not yet: HQ debit notes (charge more with a new invoice for now); returns of the SAR 5,000+ kind need a correction filed with ZATCA directly.

## Sales orders, delivery notes and stock (ERP cycle, phase 2)

Both HQs (Matrix HQ in GBP, Horizon HQ in SAR) keep stock in one or more places (see *Warehouses, branches and vans*
below). The cycle is quote → sales order →
delivery note → invoice → payment.

- **Stock items.** In the catalogue, tick *Keep stock* for hardware and MEP materials, and *Each unit has a serial
  number* where it applies. A reorder level is optional. Stock is valued at weighted average cost in the books'
  currency. How an item is kept can only change while none are on hand.
- **Goods received** (Stock → Receive goods). This puts goods into stock at the cost typed, in any currency, and
  records serial numbers. The journal is Dr 1300 Stock / Cr 2150 Goods received, not yet billed. When the supplier's
  bill comes, put its lines on 2150 so the cost isn't counted twice. Goods received against a purchase order are
  matched automatically (see below). *Opening stock* posts against retained earnings instead. A receipt can be cancelled while its
  goods (and serials) are still in stock.
- **Sales orders** (Sales → Sales orders). Start one from scratch or with *Turn into sales order* on a quote. They
  hold the client's PO number and the delivery address. Confirming an order promises its goods, so the stock page
  shows them as on orders and they are no longer free to sell. Lines can be changed until the first delivery note
  or invoice.
- **Delivery notes.** Goods (stock items and products) go out on one or more delivery notes. Serial numbers are
  ticked from what is in stock. A delivery note is a draft until it is *marked as delivered*, with who signed for
  it. At that point stock goes down at average cost (Dr 5300 Cost of goods sold / Cr 1300 Stock) and the serials
  are recorded against the client. A delivered note can be cancelled (the goods came back) unless they have been
  invoiced.
- **Invoicing an order.** *Invoice what's delivered* makes a draft invoice for goods delivered and not yet
  invoiced, plus any services on the order. Each invoice line remembers its order line. Deleting or voiding that
  invoice frees those quantities to invoice again. Its lines can't be edited (they follow the order). The order
  closes by itself once everything is delivered and invoiced, or can be closed by hand when the client no longer
  wants the rest.
- **Stock page.** This shows, per item, on hand, on orders, free to sell, average cost and value, and the reorder
  list. You can look up a serial number (where it is, which client has it, on which delivery note). It also warns
  if the stock account in the books stops matching the stock value. Each item has its own history and an
  *Adjust stock* form for counts and write-offs (Dr/Cr 5400 Stock adjustments).
- **New accounts.** These are added automatically to existing books: 1300 Stock / Inventory, 2150 Goods received not
  billed, 5300 Cost of goods sold and 5400 Stock adjustments. 5300 and 5400 count as cost of sales. On the UK VAT
  return, stock counts in box 7 when its bill clears 2150, not when it is sold.
- **Roles.** Sales can create orders and delivery notes and see stock. Accounts can also receive and adjust stock.


## Warehouses, branches and vans

Stock can be kept in several places: the main warehouse (made by the upgrade, holding everything already in stock),
branches and vans. Stock → *Warehouses and vans* adds and edits them, with a code, the person in charge and which
place is the default.

- **Where goods come and go.** Goods received, receiving against a purchase order, delivery notes and stock
  adjustments each ask which place, when there is more than one. A delivery from a van offers only the van's stock and
  serial numbers. A place can't go below zero.
- **One average cost.** Each item keeps one average cost across all places, so moving stock changes nothing in the
  books. The stock page still shows the total; the place buttons above the table show what is at one place.
- **Transfers** (Stock → Transfers, or *Move stock*). Pick from, to, items and serial numbers. *Send* takes the goods
  out of the first place and shows them as on their way (a hidden "In transit" place); *Received* puts them into the
  second. A transfer on its way can be cancelled, which puts the goods back. Numbers come from Setup → Number ranges
  (TR-2026-00001). Each transfer prints as a picking list with signatures.
- **Topping up vans and branches.** On a stock item, set *Keep at least* for each place. A place's stock page lists
  what is short, and *Top up what's short* fills a transfer from the place with the most to spare (the default place
  first).


## Management reports and credit limits

**Management reports** (left menu; owners, managers and Accounts) are in the books' currency:

- **Profit by client, by item and by salesperson** for any period. Sales are invoices sent in the period, less credit
  notes, before VAT. Cost is what the goods cost when they went out on delivery notes, else the item's average stock
  cost, else its cost price. Lines with neither (most services) count at no cost and are flagged. A sale counts for the
  client's owner (the person looking after them), else whoever made the invoice.
- **Cash-flow forecast**, 4 to 26 weeks from today, starting from the bank balances in the books.
  - Money in: unpaid invoices on their due dates, orders not yet invoiced, and repeating invoices.
  - Money out: unpaid bills, purchase orders with no bill yet, and salaries repeated from the last pay run.
  - Anything overdue counts in the first week. The lowest week is shown.
- **Aged debtors and credit**: what each client owes by age, what's on orders, their limit and what's still
  available.

**Credit limits.** On a client page, an owner or manager sets a limit in the books' currency, or puts the client
*on stop*.

- **What counts as used:** unpaid invoices plus confirmed orders not yet invoiced, with VAT.
- **What's blocked:** confirming a sales order or sending an invoice that would go over the limit, or anything at
  all while the client is on stop. The page says by how much.
- **Manager approval:** an owner or manager can approve that one order or invoice, giving a reason. The reason is
  shown on it and kept in the audit log.
- **Invoices made from a sales order** pass, as the order was checked when it was confirmed.
- **Repeating invoices** that would go over are made as drafts instead of being sent.


## Online payments (payment links)

Unpaid invoices can carry a payment link, so clients pay by card. Switch it on under **Company details → Online payments** once a gateway is set up.

- **The link** is `/pay/<the invoice's secret>`. It is on the invoice page ("Pay now"), the PDF, the invoice email, WhatsApp messages and the customer portal ("Pay now" on unpaid invoices). On the invoice in HQ, **Email payment link** sends the client a short email leading with it. The link never goes stale: each time it is opened it charges what is left to pay at that moment, so an invoice part paid by bank transfer only charges the rest, and a paid or cancelled invoice charges nothing.
- **Part payments**: with "Let them pay part of an invoice" ticked, the client types how much to pay now (at least 1 in the currency) and can use the same link for the rest.
- **Recording**: when the gateway confirms the payment (its webhook), the payment is recorded on the invoice as a Stripe payment, the invoice becomes Part paid or Paid, and the receipt is posted to the books: Dr "Card and payment gateway balance" (the **PAYMENTS** row under Account mapping), Cr the client's receivable. A webhook delivered twice records it once.
- **Card fees**: the fee Stripe keeps on each payment is booked as its own journal ("Card fee", source `PAYMENT_FEE`), dated with the payment: Dr "Bank and payment fees" (the **BANK_FEES** row under Account mapping, account 6800), Cr "Card and payment gateway balance". The amount is read from the charge's balance transaction in Stripe, never estimated. The invoice stays fully paid at the gross amount, and the gateway balance is left at what Stripe pays out, so when the payout lands in the bank it clears that balance exactly. If Stripe hasn't settled the charge when the checkout completes, the fee is booked from the `charge.updated` event instead. **Company details → Online payments → Book missing card fees** books any that are missing (payments taken before this, or a month that was locked at the time). Deleting the payment removes its fee too. Stripe takes the fee in the currency it pays out in (GBP); one in another currency is converted at the stored exchange rate for the payment date. A payment that takes an invoice over its total leaves the client in credit; one on an invoice voided meanwhile isn't recorded and shows in the audit log (`hq.payment.online.unmatched`) for a refund.
- **ZATCA and controls**: nothing changes. The invoice is e-invoiced when it is sent, as before; a payment is not a tax document. Locked periods still apply.

**Stripe setup** (the same account and webhook as MatrixPOS subscriptions):

1. In the server's environment set `STRIPE_BILLING_SECRET_KEY` (a restricted key needs write access to Checkout Sessions, and read access to PaymentIntents, Charges and Balance transactions for the fees) and `STRIPE_WEBHOOK_SECRET`, and `APP_URL` to the site's address. Test keys (`sk_test_`) show "test mode" on the link page.
2. In Stripe → Developers → Webhooks, the endpoint `https://<your site>/api/stripe/webhook` must send `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `charge.updated` (add them to the existing endpoint).
3. In Stripe → Settings → Payment methods, choose the methods clients may use (cards, Apple Pay, Google Pay...). The currency is the invoice's.

**Saudi Arabia**: Stripe doesn't open accounts for Saudi companies, so Horizon HQ needs a Saudi gateway such as Moyasar or Tap. The gateway is one small adapter (`src/lib/server/pay-gateway.ts`, which says what to add) and a webhook route that calls `recordOnlinePayment()`; the link, pages, PDF, emails and bookkeeping stay the same. `INVOICE_PAY_GATEWAY` picks the gateway.

## Customer portal

Clients see their own account at `/portal`, in the HQ company's name (Matrix Infotech or Horizon), not MatrixPOS.

- **Signing in.** There's no password. A client contact types their email at `/portal` and gets a one-time link that
  works for 30 minutes. From the client page, staff can also *Invite to the portal*: that link works for 3 days.
  - The same message shows whether or not the address is known, and requests are rate limited.
  - The link opens a page with a *Continue* button, so an email scanner that opens links doesn't use it up.
  - A session lasts 30 days. Only hashes of links and sessions are stored.
- **What they see:**
  - **Overview:** what's owed and overdue, with quotes waiting for an answer.
  - **Invoices:** every invoice and credit note, with PDFs.
  - **Quotes:** each quote, accepted or declined on the existing quote page.
  - **Statement:** a statement of account from any date, per currency, which they can print.
  - **Warranty:** each serial number delivered to them, with the delivery date and cover. Set *Warranty in months*
    on serial-numbered items in the catalogue.
- **Paying online** shows as "coming soon". Bank details are on each invoice.
- **Access.** Each contact shows when they last used the portal. *Switch portal off* signs them out at once and
  stops their links working.

## Arabic interface

HQ (Matrix HQ and Horizon HQ) and the customer portal can be used in Arabic. The language switch (it shows **العربية** or **English**) sits in
the top bar of HQ (in the menu footer on a phone) and at the top of the portal; the choice is kept in the `lang` cookie,
the same one the shop screens use.

- **Right to left.** With Arabic chosen the page is `dir="rtl"`: the menu moves to the right, flyouts and chevrons
  flip, and tables read from the right. Spacing uses start/end (`ms-`, `pe-`, `start-`, `border-e`) so it mirrors.
- **How text is translated.** Screens are written in English. `src/components/ArabicLayer.tsx` swaps each piece of
  text on the page (and `placeholder`, `title`, `aria-label`) for its Arabic once the page loads, and again whenever
  something on it changes. The dictionary is `src/lib/i18n/hq-ar.ts` (about 2,600 entries) on top of the shop's
  `src/lib/i18n/ar.ts`. `{a}`, `{b}`… in a key match any text, which is itself translated when it can be, so
  "Invoice {a} is overdue" covers every invoice number. Neighbouring text pieces that React renders separately
  (`{n} lines`) are matched as one phrase. Dates like "05 Dec 2026" get Arabic month names. Anything not in the
  dictionary simply stays in English; there is no error.
- **What stays as it is.** Names, numbers, amounts, codes and anything in `font-mono` are left alone. Quotes,
  invoices, credit notes and the other documents (`HqDocument`, marked `data-no-tr`) keep their own layout and
  language rules, because they go to the client and to ZATCA. Emails and PDFs are not translated.
- **No flash of English.** Pages rendered in Arabic are hidden for at most a moment until the first pass is done
  (`data-tr-wait`, with a 1.2 s fallback so a page is never left blank).
- **Adding a translation.** Add the English text exactly as it appears on screen, with `{a}`, `{b}` for the parts
  that change, and its Arabic to `hq-ar.ts`. The Arabic may leave out a placeholder (a plural "s") but never add
  one; `tests/hq-arabic.test.ts` checks that.

## Purchasing: requests, approvals, purchase orders and 3-way match (ERP cycle, phase 3)

The cycle is purchase request → approval → purchase order → goods received → supplier's bill (3-way match) → payment.
It is found under **Buying** in the menu, together with suppliers.

- **Purchase requests** (MPPR-). Anyone in sales, projects or accounts can ask for something to be bought, with the
  supplier if known, the lines and why. Submitting sends it for approval.
- **Approval limit.** Anything over the limit, measured with VAT in the books' currency, needs the owner. The default
  limit is £1,000 for Matrix HQ and SAR 5,000 for Horizon HQ. The owner can change it, and the price tolerance, on
  the requests page. Below the limit, and anything the owner submits, is approved straight away.
- **Bills and expenses without an order** follow the same limit. A bill over it, entered by anyone but the owner,
  waits for the owner's approval (*Approve for payment*, also on *Approvals*) and can't be paid until then; changing
  it to more than was approved sends it back. An expense is paid as it's saved, so over the limit it has to go in as
  a bill. The same supplier reference (or payee and reference) can't be entered twice unless the first is void.
- **Two people for bills** (on by default, set with the approval limit): whoever entered a bill can't record paying
  it, by hand or from a bank line; someone else (or the owner) does. Untick it if one person does all the accounts.
  The bank's own two-person approval of payments in online banking is the control on money actually leaving.
- **Purchase orders** (MPPO-). Raise one from an approved request or from scratch. Each line goes either to stock
  (a stock item) or to an expense account. The same approval rule applies. An approved order can be printed, marked
  as sent, received in parts, closed when nothing more is coming, or cancelled while nothing has been received.
- **Receiving against the order.** *Receive goods* on the order makes a goods received note for what is still to
  come, with serial numbers for serialised items. Stock lines go into stock. Lines for an expense account are
  recorded as received but don't touch stock. Both are posted to 2150 Goods received, not yet invoiced.
- **The supplier's bill.** *Enter supplier's bill* on the order fills in what has been received and not yet billed.
  The bill clears 2150 at the value received, so the cost isn't counted twice. The 3-way match checks each line:
  - It can't bill more than was received.
  - Its price can't be more than the order price plus the tolerance (none by default, so any increase is held).
  If either check fails, the bill is put **on hold**. It can't be paid until the owner releases it, with the reason
  shown on the bill. Any price difference goes to 5410 Purchase price differences (journal BILL_PPV).
- **Undoing.** Voiding the bill puts its quantities back as not billed and reverses the price difference. A goods
  received note can only be cancelled while what it brought in hasn't been billed. A bill raised from an order can't
  be edited. Void it and bill again instead.
- **VAT.** On the UK return, box 7 counts purchases when the bill clears 2150, and stock movements are left out.
- **Roles.** Sales, projects and viewers can see purchasing, and sales and projects can raise requests. Accounts can
  also raise and receive orders and enter bills. Only the owner approves above the limit and releases held bills.

## HR, leave, expense claims and payroll (ERP cycle, phase 4)

Under **People** in the menu. Staff records and payroll are personal data, so they are only for those who need them:
the owner and managers (records, leave and claims approval) and accounts (payroll and paying claims). Everyone else
only sees their own leave, expense claims and payslips.

- **Staff records** (E0001…). Job, start date, contact details, pay, bank and documents. For Horizon HQ that means
  nationality, national ID or Iqama number and expiry, passport, and when they were first registered with GOSI. For
  Matrix HQ it means NI number, right to work expiry and passport. Linking a record to someone's HQ sign-in lets them
  ask for leave and claim expenses themselves. Giving a last day and the reason marks them as leaving.
- **Document alerts.** Iqama (or right to work) and passport expiries in the next 60 days are listed on the staff page
  and the dashboard, soonest first.
- **Leave.** Annual, sick, unpaid, compassionate, parental, Hajj (Saudi) and other. Days are working days without the
  weekend (Friday and Saturday in Saudi Arabia, Saturday and Sunday in the UK). Annual leave is 21 days a year, 30
  after five years (Saudi Labour Law), or 28 in the UK. Either can be changed per person, and it is pro rata in the
  year someone joins. Requests wait for HR. Leave HR books for someone is approved straight away. Approved unpaid
  leave comes off the Saudi payroll.
- **Expense claims** (MPEX-). Up to ten receipts, each with what was paid (VAT included), what it was for and the
  VAT rate. Approval works like this:
  - A claim is approved by HR or accounts.
  - No one approves their own claim, except the owner.
  - A claim over the purchasing approval limit needs the owner.
  - Approving posts Dr expenses and VAT on purchases / Cr 2240 expense claims owed. The claim is then on the Saudi VAT
    return (UK box 7 picks it up from the books).
  - *Mark as paid* clears 2240 from the bank.
- **Saudi payroll (Horizon HQ).** *Start a pay run* for a month works out each person's payslip:
  - **Pay.** Basic, housing, transport and other allowances. A month counts as 30 days: joiners and leavers are paid
    for the days they worked, and each unpaid leave day takes 1/30 of fixed pay.
  - **This month only.** Overtime or bonus, and advances recovered (credited to 1160), are changed on the payslip.
  - **GOSI** is on basic plus housing, capped at SAR 45,000:
    - Saudis registered before 3 July 2024 pay 9.75% and the company 11.75%.
    - Saudis registered since then have the annuity going up 0.5% each side every July until 2028. From July 2026 they
      pay 10.75% and the company 12.75%.
    - Non-Saudis: 2% occupational hazards, paid by the company.
  - **End of service** (Labour Law articles 84 and 85):
    - Each month the provision (2500) is topped up to the full award for their service: half a month's pay (all fixed
      pay) for each of the first five years, a month for each year after.
    - A leaver is paid what is due by the reason they left. Someone who resigns gets nothing under two years, a third
      from two to five, two thirds from five to ten, and the full award after ten.
    - The rest of their provision is released.
    - For staff who were already on the books before payroll ran here, enter the provision already held on their record
      so the first run doesn't count it again.
  - **The journal.** *Put in the books* posts Dr 6000 basic, Dr 6005 allowances, Dr 6010 GOSI and Dr 6020 end of
    service / Cr 2210 GOSI owed, Cr 2500 provision and Cr 2220 salaries payable.
  - **Payment.** *Mark as paid* clears 2220 from the bank. GOSI is paid from 2210 when its monthly invoice comes.
  - **WPS file.** One row per employee: ID or Iqama, name, IBAN, basic, housing, other earnings, deductions, net and pay
    date, for the bank's salary upload and Mudad. It is refused until every ID and IBAN is valid.
  - **Payslips** can be printed. Staff can see their own once the run is in the books.
  - **Reopening.** A run can be reopened until it is paid, unless a later month is already in the books.
- **UK payroll (Matrix HQ).** The payroll provider runs PAYE, NI, pensions and RTI. Each month, import its summary CSV:
  - The CSV has one row per employee. Columns are found by their headings: Employee, Gross, PAYE, Employee NI,
    Employer NI, Employee Pension, Employer Pension, Student Loan, Other Deductions and Net.
  - Every row has to add up.
  - Rows are linked to staff by NI number or name.
  - The journal is Dr 6000 gross, Dr 6010 employer's NI and Dr 6020 employer's pension / Cr 2210 PAYE, NI and student
    loans, Cr 2220 pensions and Cr 2230 net wages owed.
  - *Mark as paid* clears 2230 from the bank.
- **New accounts and keys.** These are added to existing books automatically:
  - Matrix HQ: 1160 staff loans and advances, 2230 net wages owed and 2240 staff expense claims owed.
  - Horizon HQ: 2240 employee expense claims payable.
  - The payroll accounts already in both charts are now marked as automatic accounts.

## Fixed assets, budgets, approvals and the dashboard (ERP cycle, phase 5)

- **Fixed assets** (Accounts → Fixed assets, FA-0001…).
  - **The register.** Each asset has its fixed asset account and depreciation account (codes under 1000, e.g. 0030
    and 0031), cost, residual value, useful life, purchase and first-use dates, serial number and location.
  - **The purchase isn't posted here.** Enter the supplier's bill (or a journal) to the fixed asset account as usual.
    The register page warns when its cost or depreciation doesn't agree with those accounts' balances. For assets
    bought before the register, enter the depreciation already in the books.
  - **Depreciation** is straight line from the month the asset was first used. *Post depreciation* for a month posts
    one journal for the whole register: Dr 6900 Depreciation / Cr each depreciation account, dated the month's last
    day.
  - **Months go in order.** A missed month is caught up, and the last month takes any rounding. Only the latest month
    can be undone.
  - **Selling or scrapping** an asset takes its cost and depreciation out, brings in the proceeds and posts the profit
    or loss to 4920. No depreciation is charged in the month it goes. A sale that needs a VAT invoice is invoiced as
    usual.
  - **Changes.** Once depreciation has been charged, only the asset's description can change.
- **Budgets** (Accounts → Budgets).
  - A budget covers 12 months from its first month, with an amount per income or expense account per month.
  - Type a yearly amount to spread it evenly, or fill in the months. A new budget can start as a copy of another.
  - **Budget against actual** shows any range of its months by account. Income, cost of sales, gross profit,
    overheads and net profit each have a variance, with better than budget in green and worse in red.
- **Approvals** (top of the menu). Everything waiting for the person signed in, with approve and reject buttons:
  - Purchase requests and orders over the limit, and bills on hold (owner).
  - Leave requests (HR).
  - Expense claims (HR or accounts; the owner's if over the limit).
  - Payroll to put in the books or pay, and approved claims to pay.
  - It also lists their own requests still waiting on someone else.
- **Dashboard.** Those who can see the books also get:
  - Cash in the bank, owed to suppliers, stock, and fixed assets at book value.
  - The last payroll's cost.
  - Profit against this year's budget.
  - Staff document alerts and HR approvals.
- **New accounts and keys.** 4920 (gain or loss on disposing of fixed assets) is added to existing books. 6900 is
  marked as the automatic depreciation account. New UK books also get 0010/0011 office furniture and equipment.

## Search

Press **Ctrl+K** (⌘K on a Mac) or **/** anywhere in HQ, or click the search box in the top bar (the magnifier on phones).

- **Records from every module:** clients and contacts, leads, quotes, invoices, credit notes, payments, repeating invoices, bills and expenses, suppliers, accounts, bank lines, projects, tasks, contracts, the catalogue and (owner only) POS shop customers.
- **Forgiving:** word starts, initials (`abs` finds *Alpha Beta Solutions*), small typos (`plumbng`) and accents. Names, emails, postcodes, company and VAT numbers, and phone numbers typed any way.
- **Numbers and amounts:** part of a document number (`MPI-2026`, `K7Q3M`), or an amount (`1250`, `£1,250.50`) finds invoices, quotes, bills, payments and bank lines for exactly that sum, and invoices with that much left to pay.
- **Through the client:** typing a client's name also brings up their invoices, quotes, projects and contracts.
- **Pages and actions:** every page in the menu plus shortcuts such as *New invoice*, *Record an expense*, *Work out a VAT return*, *Overdue invoices* and *Aged debtors*. A client result has *New invoice* and *New quote* buttons; a supplier has *New bill*.
- **One kind only:** start with a prefix such as `inv:`, `quote:`, `bill:`, `client:`, `project:`, `task:`, `bank:` or `account:`.
- **Keyboard:** ↑↓ to move, Enter to open, Ctrl+Enter for a new tab, Esc to close. Recently opened results show when the box is empty; they are kept in memory only (nothing goes in browser storage) and are gone after a reload.

Search follows the roles on the server (`/api/hq/search`, `src/lib/server/hq-search.ts`, permissions in `src/lib/hq/search-access.ts`): each kind needs the same permission as its page, and amounts and prices are only shown to roles that can see quotes, invoices or the books, so project staff never see them.

The shop back office has the same search (`/api/admin/search`), limited to that business: products (name with typos, SKU, PLU, barcode), customers (name, email, phone, loyalty card), sales and refunds by receipt number or total, suppliers, purchase orders, offers, bills, accounts, staff and (owners) stores. The till's product search uses the same matching offline (`src/lib/pos/product-search.ts`).
