# Vaddi

A private ledger for people who take a gold loan or a home loan and lend the money out. Every month it answers three questions: who to collect from, which bank to pay, and what is left.

₹1 vaddi is ₹1 per ₹100 per month, or 12% a year. On ₹1,00,000 lent at ₹2 vaddi and funded by a bank loan at 10.5%, ₹2,000 comes in each month, ₹875 goes out, and ₹1,125 is yours.

This is a record-keeping tool. It does not offer, broker or arrange loans.

## Status

The web app works on the local AWS Amplify stack and is not deployed yet. Alerts, the Android app, voice entry and a collections agent are planned in [docs/plan.md](docs/plan.md).

- **Overview.** Your profit on interest, the rate you lend at beside the rate banks charge you, this month's collections and payments, and charts of the past year.
- **Two sides, two colours.** Money you lent is green and money you owe is red, everywhere.
- **Projections.** In how many months the interest difference brings you to zero, the vaddi that covers the banks, and what changes if you lend, borrow or charge differently.
- **Ask.** Type or speak a question about your own book. Answers are kept until you delete them.
- **Your own AI.** Paste a key from Claude, ChatGPT, Gemini or Groq, or request Pro to use the app's Groq key. There is no payment.
- **Connect Claude or ChatGPT.** Once you approve it, your AI app can read the book to review it with you. It can never change it.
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

## The assistant

The model never works out a figure itself. It chooses from six read-only [tools](apps/web/src/lib/tools.ts), one of them a calculator, and the interest engine does the sums. The server then looks for every figure in the answer among the tool results. If one is missing, the model gets one chance to correct it. If it is still missing, the answer is shown with a warning.

The same tools are served at `/mcp` for Claude, ChatGPT and other MCP clients, with OAuth sign-in. Only Claude, ChatGPT and programs on the user's own computer can ask to connect. A connection lasts 30 days, can be ended at any time in Settings, and does not show phone numbers, notes or proofs.

Nothing goes to an AI service until someone asks a question or connects an app. A question is sent with the book's totals and the names and amounts needed to answer it. A voice question also sends the recording, and up to 20 borrowers' names so that they are spelled correctly.

### Set it up

Put two values in `apps/web/.env.local`, which Git ignores:

| Name | What it is |
|---|---|
| `AI_KEY_SECRET` | Random text, 32 characters or more. It encrypts the keys users paste in. If it changes, they must paste them again. |
| `GROQ_API_KEY` | A free key from [Groq](https://console.groq.com/keys). Only Pro users' questions use it. |

On AWS, set each one with `aws amplifygen3 var set <NAME> --secret`, then deploy.

### Approve a Pro request

Users ask for Pro in the app, and only someone with access to the database can approve them:

```sh
cd apps/web
aws amplifygen3 local db query "update public.pro_requests set approved_at = now() where owner_id = (select id from auth.\"user\" where email = 'person@example.com')"
```

On AWS, use `aws amplifygen3 db query --env preview` with the same statement.

## How interest is counted

- Money is whole paise. Rates are yearly basis points.
- Every month counts as 30 days, so each full month costs the same. A broken month is charged by the day.
- Interest is simple, or compounds yearly: unpaid interest joins the principal on each anniversary.
- A payment goes to interest, to principal, or to interest first and then principal. Overpayment shows as credit.
- Bank figures are estimates on the same 30-day months. The bank's statement is final.
- Ledger entries are never edited. A mistake is reversed, with a reason.
