# Build plan

## Goal

A lending ledger for the web, Android and iPhone. It answers three questions: who owes me, what do I owe the bank, and what am I actually earning?

It is made for release anywhere, so nothing in it assumes one country: the lender chooses, and currency, dates, phone numbers and the tax year follow.

## Decisions

| Area | Choice | Why |
|---|---|---|
| Backend | AWS Amplify Gen 3, Mumbai (`ap-south-1`) | Postgres 17, sign-in, data API and hosting in one place |
| Access control | Row-level security, with owner-scoped foreign keys | The browser talks to the database API directly, so the database must enforce the rules |
| Signing in | Email and password. A phone number can stand for the email | Amplify has no sign-in by SMS. The number only finds the account; the password decides |
| Ledger | Append-only. A correction is a new entry that replaces the old one | History cannot be quietly rewritten |
| Deleting a loan | It waits 30 days in a list of deleted loans | A slip can be undone, and nothing stays for ever |
| Interest | One shared TypeScript package | Every screen, the assistant and the alerts give the same answer |
| People and loans | A person is an id, never a name; each loan is its own numbered record | Two people can share a name, and a payment on one loan must never count for another |
| Repayment score | A fixed formula over the lender's own records | It can be explained part by part. No AI takes part, and nothing is looked up or shared |
| Proofs | Files in Postgres, 4 MB each at most | One set of access rules; Amplify Gen 3 has no file storage of its own |
| Offline | A copy of the book and a queue of new entries on the device | Ids are made on the device, so sending one twice saves it once |
| Phone apps | Capacitor around the same screens, not a second app in React Native | One set of screens to get right, translate and keep safe |
| AI | Read-only tools, or drafts that a person confirms | A model never works out interest or writes to the ledger |
| Names and AI | Replaced with codes before anything is sent | Borrowers never agreed to an AI company seeing them |
| AI services | Groq's free plan for Pro users, or the user's own key | No AI cost while testing |
| Pro | Requested in the app, answered by an admin | No payment yet |
| Admins | A table of accounts that the database checks on every call | They see accounts and counts, never what is in a book, and everything they do is written down |
| Repo | npm workspaces | Enough for two apps and one package |

## Phases

Each phase ends with something that works and is tested.

| Phase | State |
|---|---|
| 1. Interest engine and database | Done |
| 2. Sign-in, borrowers, loans, payments | Works locally |
| 3. Bank loans, dues, proofs, three languages | Works locally |
| 4. People, photos, repayment score, collections, reports | Works locally |
| 5. Alerts | Works locally; the hourly job needs AWS |
| 6. Assistant, projections, connected AI apps | Works locally, tried with a real model |
| 7. Offline use and phone apps | Offline works locally. Both apps are built by GitHub; nobody has run them on a real phone yet |
| 8. Sign-in by phone number, corrections, admin area | Works locally |
| 9. Launch | [Checklist](launch-checklist.md) |

### Done when

- **2:** a second account cannot see the first one's data on the preview site. The browser and database tests check it locally.
- **3:** the README example shows ₹1,125 on screen. The browser tests check it.
- **5:** a loan due today produces one alert, even if the job runs twice. The tests check it with a pretend push service; a real phone has not been tried.
- **6:** a real model answers the accuracy questions, and no agent can write to the ledger.
- **7:** a payment entered in airplane mode appears on the web once after reconnecting.

## Left for later

- WhatsApp messages sent by the app itself. They need a business account and approved templates; today the person presses send.
- Payment for Pro. Inside the phone apps it must go through Apple's and Google's billing.
- Sharing one book between two people, such as a partner or an accountant.

## Risks

- **Amplify Gen 3 launched on 30 November 2026.** The schema is plain SQL and the engine has no AWS code, so both can move.
- **The $0 plan pauses the backend after 7 days without use, and has no point-in-time recovery.** Move to Pro ($20 a month) before storing real records.
- **Stores look hard at anything about loans.** The app offers, arranges and moves nothing, and its papers in [store](store) say so. A reviewer could still ask.
- **Proof files are stored in Postgres.** Access rules and backups cover them, but they use up database space. Move them to S3 when they near the plan's limit.
- **Groq's free plan is small.** Each model allows about 10 requests a minute and 100 a day, shared by all Pro users, and a question takes two or three. Move to its paid plan before approving many people.
- **An AI can still misread a question.** Every figure is checked against the book, but not whether it is the right figure to give.
- **Claude keys use Claude's OpenAI-style endpoint,** which Anthropic offers for testing. Move to its own API if many people use one.
- **Deleting an account runs on the server** with the app's AWS role, because Amplify's backend has no endpoint for it. Test it on the preview site. Once point-in-time recovery is on, backups still hold the data until they expire.
- **An email address cannot be changed.** Amplify's backend has that switched off today.
- **The Telugu and Hindi text has not been checked by a native speaker.**
