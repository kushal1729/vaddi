# Vaddi

A private ledger for people who take a gold loan or a home loan and lend the money out. Every month it answers three questions: whom to collect from, which bank to pay, and what is left.

₹1 vaddi is ₹1 per ₹100 per month, or 12% a year. Lend ₹1,00,000 at ₹2 vaddi from a bank loan at 10.5%, and ₹2,000 comes in each month, ₹875 goes out, and ₹1,125 is yours.

This is a record-keeping tool. It does not offer, broker or arrange loans, and it moves no money.

## Status

Everything below works on the local AWS Amplify stack. Nothing is online yet. [The launch checklist](docs/launch-checklist.md) lists what is left before the web, Google Play and App Store releases.

## What it does

**The book**
- Money lent and money owed, each with its own colour, passbook, proofs and statement.
- Every loan is its own numbered record. Two people can share a name, and one person can have many loans; nothing is merged.
- Bank loans repaid by EMI, by monthly interest or all at the end, with rate changes and renewals. Link a lending to the bank loan behind it to see what you keep.
- Closing a loan: a final payment, a small amount let go, or money lost.
- Photos and PDFs of promissory notes, cheques and gold receipts.

**Collecting**
- One list of who is late and who pays this week, the most urgent first, with promises and notes.
- Reminders and receipts by WhatsApp or SMS, in the borrower's own language. You press send.
- A [repayment score](docs/score.md) from 0 to 100, worked out from your own records by a fixed formula.
- One alert each morning, without names, because anyone can read a locked screen.

**Looking back and ahead**
- Overview, calendar, history, yearly report, printable statements, calculator, and files for Excel.
- Projections: how many months until the interest difference brings you to zero, and what changes if you lend, borrow or spend differently.

**The assistant**
- Ask about your own book, typed or spoken. Say "Ravi paid 5,000 today" and check the entry before you save it.
- Use the app's AI by requesting Pro (there is no payment), or paste a key from Claude, ChatGPT, Gemini or Groq.
- Connect Claude or ChatGPT to the book, to read it but never change it.

**Everywhere**
- English, Telugu and Hindi, in 68 countries: the currency, the calendar and phone numbers follow the one you choose.
- Works without a connection: entries wait on the device and are sent once.
- Light and dark themes, three text sizes, and a sample book that needs no account.
- Correct or remove any entry, and delete a loan added by mistake. For 30 days it can be brought back.
- Sign in with an email address or a phone number.
- Download everything, erase one person, or delete the account and all its records.

**For whoever runs it**
- An admin area: answer Pro requests and messages, look after accounts, and see how many people use the app and how much the AI is used. It shows accounts and counts, never what is in someone's book.

## How it is built

| Part | Choice |
|---|---|
| Web | Next.js, React, TypeScript, Tailwind |
| Phone apps | The same screens packed with [Capacitor](docs/mobile.md) for Android and iPhone, built on GitHub |
| Backend | Amplify Gen 3: Postgres 17 with row-level security, sign-in, hosting |
| Interest | [One package](packages/engine/src/index.ts) used by every screen, the assistant and the alerts |
| Database | [Plain SQL migrations](apps/web/migrations), tested on an in-process Postgres |
| Tests | Vitest, Playwright, axe for accessibility, GitHub Actions |

Three rules hold it together:
1. **Money is whole paise, and rates are yearly basis points.** No decimals.
2. **Ledger entries are never edited.** A correction is a new entry, and the old one stays, crossed out. The database enforces it.
3. **The AI never works out a figure and never saves anything.** It picks from read-only [tools](apps/web/src/lib/tools.ts), and the interest engine does the sums.

## Run it

The tests need Node 24 or later. The database tests run Postgres in-process, so they need no Docker.

```sh
npm install
npm run typecheck
npm test
```

The app needs Docker and the latest AWS CLI v2, but no AWS account:

```sh
cd apps/web
aws amplifygen3 local run
```

With that running, `npm run e2e` in `apps/web` walks through the main journeys in a browser, at desktop and phone sizes. It makes test users on the local stack and deletes them afterwards. The local app sends its emails to a test inbox, which the sign-up screen links to.

## The assistant in detail

- **Names stay here.** People, banks and places are replaced with codes before a question leaves the server, across scripts and usual spellings. A name spelled in an unusual way goes as typed, and a voice recording goes as spoken. The app says so and asks first; the server refuses until the answer is yes.
- **Figures are checked.** Every figure in an answer must appear in a tool result. If one does not, the model gets one chance to correct it. After that, the answer is shown with a warning.
- **Payments are drafts.** The amount and person come from the model; the day, the purpose and the way of paying are read from the person's own words by code.
- **Connected apps** use `/mcp`, with OAuth sign-in. A connection lasts 30 days, can be ended at any time, and never shows phone numbers, places, notes or proofs.
- [42 questions](apps/web/tests/ai/questions.ts) in English, Telugu and Hindi check a real model against figures from the engine. They need a key, so they do not run in CI.

Put these in `apps/web/.env.local`, which Git ignores:

| Name | What it is |
|---|---|
| `AI_KEY_SECRET` | Random text, 32 characters or more. It encrypts the keys people paste in. If it changes, they must paste them again |
| `GROQ_API_KEY` | A free key from [Groq](https://console.groq.com/keys). Only Pro users' questions use it |

People ask for Pro in the app, and an admin answers on its Admin page. The first admin is made in the database, once the account's email is confirmed:

```sh
cd apps/web
aws amplifygen3 local db query "select public.make_admin('you@example.com')"
```

The [launch checklist](docs/launch-checklist.md) lists the settings the online version needs.

## How interest is counted

- Every month counts as 30 days, so each full month costs the same.
- A broken month is charged by the day, by the half month or as a full month. Each lender chooses.
- Interest is simple, or compounds yearly: unpaid interest joins the principal on each anniversary.
- A payment goes to interest, to principal, or to interest first and then principal. Overpayment shows as credit.
- Bank figures are estimates on the same 30-day months. The bank's statement is final.

## More

[Build plan](docs/plan.md), [phone apps](docs/mobile.md), [privacy facts](docs/privacy-facts.md), [store papers](docs/store). To add a language, translate [en.ts](apps/web/src/i18n/en.ts) and the files in [parts](apps/web/src/i18n/parts), and list it in [index.ts](apps/web/src/i18n/index.ts).
