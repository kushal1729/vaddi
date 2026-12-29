# Vaddi

A private ledger for people who take a gold loan or a home loan and lend the money out. Every month it answers three questions: who to collect from, which bank to pay, and what is left.

₹1 vaddi is ₹1 per ₹100 per month, or 12% a year. On ₹1,00,000 lent at ₹2 vaddi and funded by a bank loan at 10.5%, ₹2,000 comes in each month, ₹875 goes out, and ₹1,125 is yours.

This is a record-keeping tool. It does not offer, broker or arrange loans.

## Status

The web app works on the local AWS Amplify stack and is not deployed yet. Alerts, the Android app and agents are planned in [docs/plan.md](docs/plan.md).

- **Overview.** Your profit on interest, the rate you lend at beside the rate banks charge you, this month's collections and payments, and charts of the past year.
- **Two sides, two colours.** Money you lent is green and money you owe is red, everywhere.
- **History and passbook.** Every entry by month, with search, and a passbook for each loan with its running balance. Download either side as a file for Excel.
- **Bank loans.** Gold, home, personal or other, repaid by EMI, by monthly interest, or all at the end, with rate changes.
- **Where the money came from.** Link a lending to the bank loan behind it and see what you keep.
- **Proofs.** Photos and PDFs of promissory notes, cheques and gold receipts, kept with the loan.
- **Settings.** Language, light or dark theme, text size, password, other devices, records download, and deleting the account with everything in it.
- **English, Telugu and Hindi.** To add a language, translate [en.ts](apps/web/src/i18n/en.ts) and list it in [index.ts](apps/web/src/i18n/index.ts).

## Run the tests

Needs Node 24 or later. The database tests run Postgres in-process, so Docker is not needed.

```sh
npm install
npm run typecheck
npm test
```

## Run the app locally

Needs Docker and the latest AWS CLI v2, but no AWS account.

```sh
cd apps/web
aws amplifygen3 local run
```

With that running, `npm run e2e` in `apps/web` tests the main journeys in a browser, at desktop and phone sizes. It creates test users on the local stack and deletes them afterwards. Emails sent by the local app go to a test inbox, which the sign-up screen links to.

## How interest is counted

- Money is whole paise. Rates are yearly basis points.
- Every month counts as 30 days, so each full month costs the same. A broken month is charged by the day.
- Interest is simple, or compounds yearly: unpaid interest joins the principal on each anniversary.
- A payment goes to interest, to principal, or to interest first and then principal. Overpayment shows as credit.
- Bank figures are estimates on the same 30-day months. The bank's statement is final.
- Ledger entries are never edited. A mistake is reversed, with a reason.
