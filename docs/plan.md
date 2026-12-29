# Build plan

## Goal

A lending ledger for web and Android. It answers three questions: who owes me, what do I owe the bank, and what am I actually earning?

## Decisions

| Area | Choice | Why |
|---|---|---|
| Backend | AWS Amplify Gen 3, Mumbai (`ap-south-1`) | Postgres 17, sign-in, data API and hosting in one place |
| Access control | Row-level security, with owner-scoped foreign keys | The browser talks to the database API directly, so the database must enforce the rules |
| Ledger | Append-only, with reversals | History cannot be quietly rewritten |
| Interest | One shared TypeScript package | Web, Android and agents get the same answer |
| Proofs | Files in Postgres, 4 MB each at most | One set of access rules; Amplify Gen 3 has no file storage of its own |
| Agents | Draft only; a person confirms | A model never calculates interest or writes to the ledger |
| Repo | npm workspaces | Add Turborepo when there are two apps to build |

## Phases

Each phase ends with something that works and is tested.

### 1. Engine and schema (done)

- Simple and yearly-compounding interest, part-payments, broken months, EMIs
- Tables, access rules, funding limits, and tests for tenant isolation

### 2. Web app: borrowers and loans (works locally; not deployed yet)

- Email sign-in with confirmation, resend and password reset
- Screens: borrowers, loans, one loan's ledger, add payment, reverse payment
- Still to do: create the Amplify app in Mumbai and run the migrations on preview

**Done when** a second account cannot see the first account's data on the preview site. The browser tests already check this locally.

### 3. Bank loans, dues, proofs and languages (works locally; not deployed yet)

- Gold, home and other bank loans: EMI, monthly interest, or repaid at the end; rate changes
- Links between bank loans and lendings, and what each lending keeps after the bank is paid
- Overview: profit on interest, this month's progress, collect and pay with late ones first, charts
- History with search and download, and a passbook for each loan
- Settings: name, language, theme, text size, password, other devices, deleting the account
- Proof photos and PDFs; English, Telugu and Hindi

**Done when** the README example shows ₹1,125 on screen. The browser tests check this.

### 4. Alerts

- EventBridge Scheduler runs a daily Lambda that finds due and overdue loans
- Web push first. WhatsApp comes later: it needs a business account and approved message templates

**Done when** a loan due today produces exactly one alert, even if the job runs twice.

### 5. Android

- Expo SDK 58, with SQLite holding entries made offline
- Each entry gets its ID on the phone, so a retried sync cannot record it twice

**Done when** a payment entered in airplane mode appears on the web once after reconnecting.

### 6. Agents

- Voice entry: Groq `whisper-large-v3-turbo`, then `openai/gpt-oss-120b` fills in a draft for confirmation
- Ask your ledger: the model picks from fixed, read-only queries
- Daily collections: ranks overdue loans and drafts reminders for approval
- Accuracy set: about 50 phrases in English, Telugu and mixed speech, scored in CI

**Done when** the accuracy score is in the README and no agent has write access to the ledger.

## Risks

- **Amplify Gen 3 launched on 30 November 2026.** The schema is plain SQL and the engine has no AWS code, so both can move.
- **The $0 plan pauses the backend after 7 days without use, and has no point-in-time recovery.** Move to Pro ($20 a month) before storing real records.
- **Lending rules vary by state, and Google Play has rules on loan apps.** Check both before inviting other users.
- **Proof files are stored in Postgres.** Access rules and backups cover them, but they use up database space. Move them to S3 when they near the plan's limit.
- **Deleting an account runs on the server** with the app's AWS role, because Amplify's backend has no endpoint for it. Test it on the preview site. Once point-in-time recovery is on, backups still hold the data until they expire.
- **An email address cannot be changed.** Amplify's backend has that switched off today.
- **The Telugu and Hindi text has not been checked by a native speaker.**
