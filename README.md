# Vaddi

A private ledger for money you have lent and borrowed. It tracks loans given at ₹ vaddi, the bank loans that fund them, and the spread between the two.

₹1 vaddi is ₹1 per ₹100 per month, or 12% a year. On ₹1,00,000 lent at ₹2 vaddi and funded by a bank loan at 10.5%, ₹2,000 comes in each month, ₹875 goes out, and ₹1,125 is yours.

This is a record-keeping tool. It does not offer, broker or arrange loans.

## Status

Built: the interest engine, the database, and a web app where you sign in, add loans, record payments and reverse mistakes. It runs on the local AWS Amplify stack. Bank loans, alerts, the Android app and agents are planned in [docs/plan.md](docs/plan.md).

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

With that running, `npm run e2e` in `apps/web` tests the whole journey in a browser. It creates test users on the local stack and deletes them afterwards.

## How interest is counted

- Money is whole paise. Rates are yearly basis points.
- Every month counts as 30 days, so each full month costs the same. A broken month is charged by the day.
- Interest is simple, or compounds yearly: unpaid interest joins the principal on each anniversary.
- A payment is recorded as either interest or principal. Overpayment shows as credit.
- Ledger entries are never edited. A mistake is reversed, with a reason.
