# Privacy facts

What the app really does with data, read from the code and the database on 1 January 2027. The privacy page (`apps/web/src/i18n/documents`) and the stores' forms must say the same. Change this page first, then those.

## What is kept on the server

Everything below is in one Postgres database on AWS Amplify, in Mumbai (`ap-south-1`). Each table lets a signed-in person reach only their own rows; `tests/schema.test.ts` checks this. Whoever runs the app can reach all of it through their AWS account.

| Data | Table | Why | When it goes |
|---|---|---|---|
| Name, email, hash of the password, sessions | `auth.*` (Amplify) | To sign in | With the account |
| A phone number to sign in with, if the person adds one. Nothing is sent to it, and nobody checks whose it is | `sign_in_phones` | To find the account | When cleared, or with the account |
| Tries to sign in with a phone number: hashes of the number's last digits and of the internet address | `sign_in_tries` | To stop guessing | After 15 minutes, swept up every hour |
| The days the app was opened: website, Android or iPhone, version, language | `active_days` | To count users, and know which versions must keep working | After 400 days, or with the account |
| Business name, phone, address, licence, country, customs | `lender_profiles` | Statements, receipts, interest rules | When cleared, or with the account |
| People: name, phone, place, language, notes | `borrowers` | The book itself | When the person is erased or removed, or with the account |
| One small photo per person, and one of the owner | `photos` | To tell people apart | When removed, when the person is erased, or with the account |
| Loans, pledged items, guarantor's name, notes | `loans` | The book itself | 30 days after the loan is deleted, or at once from the list of deleted loans. Pledge, guarantor and notes also when the person is erased; the rest with the account |
| Bank loans, rate changes, links between loans | `bank_loans`, `rate_changes`, `funding_links` | The book itself | With the account |
| Payments, reversals, closings | `ledger_entries`, `ledger_reversals`, `closings` | The book itself. Entries cannot be edited: a correction is a new entry, and the old one stays, crossed out | Their notes when the person is erased; the rest with the account |
| Proofs: photos and PDFs | `documents` | Evidence for a loan | When deleted, when the person is erased, or with the account |
| Reminders, calls, visits, promises | `follow_ups` | Collections | When the person is erased, or with the account |
| Questions and answers | `assistant_chats`, `assistant_answers` | To read them again | When deleted, or with the account. Those that name an erased person go too |
| How often the assistant was used, and how many tokens each answer took | `assistant_usage` | Daily limit, and to know what the AI costs | After 400 days, or with the account |
| The person's own AI key, encrypted | `ai_keys` | To use their own AI service | When removed, or with the account |
| Apps allowed to read the book: name and a hash of the token | `connections` | Claude or ChatGPT access | On disconnecting, after 30 days, or with the account |
| What was agreed to, and when | `consents` | The law expects proof | With the account |
| Messages to whoever runs the app | `feedback` | To answer them | With the account |
| Request for Pro, and the answer | `pro_requests` | To answer it | With the account |
| What admins did to an account or a message, and when | `admin_log` | To be able to check the admins | Kept. Once the account is gone, only its random id is left |
| Browser addresses for alerts | `push_subscriptions`, `alert_days` | To send one alert a day | When alerts are turned off, when the person signs out other devices, or with the account |

## What admins see

An admin is an account listed in `admins`; the database checks this on every call. The admin pages show names, emails, phone numbers, when someone joined and last opened the app, how many people, loans, entries and files their book holds, how often they used the AI, and the messages they sent. They never show a borrower, an amount, a note, a question or a file. Admins can give or refuse Pro, suspend, sign out or delete an account, and make other admins. Every one of these is written down in `admin_log`.

Limits per account stop one person from filling the database: 250 MB of proofs, 5,000 loans, 60,000 payments and so on (`migrations/20261231100000_consent_alerts_limits.sql`).

## What is kept on the device

| Data | Where | When it goes |
|---|---|---|
| A copy of the book, and pictures seen | IndexedDB `vaddi`, store `kept` | On signing out, or when the session ends |
| Entries that have not been sent yet | IndexedDB `vaddi`, store `waiting` | Once sent, or on signing out |
| Who is signed in, language, theme, text size, alerts already seen | `localStorage` | On signing out (who); by clearing the browser (the rest) |
| Sign-in token | `localStorage`, written by Amplify | On signing out |
| If a PIN is set: a slow hash of it, never the PIN itself, and the wrong tries in a row | `localStorage` | On signing out, or when the PIN is turned off |
| Phone app, with alerts on: what it will say on the next 60 mornings. Counts and amounts, no names | The phone's own list of notifications | On signing out, or when alerts are turned off |
| Phone app: that the store was asked about the person's age for this version. Never the answer | `localStorage` | With the app |
| Phone app: files made for sharing, such as a statement, and pictures the camera app left behind | The app's own cache | The next time the app starts |

The device copy is not encrypted by the app. Neither phone app puts it in a backup. No cookies are used for tracking, and there are no ads, analytics or scripts from other companies. The app itself counts the days it is opened (`active_days`), and keeps nothing on the device for that.

## What goes to other companies

| To | What | When |
|---|---|---|
| AWS | Everything above | Always: it runs the app |
| Groq, or the company whose key the person added (Anthropic, OpenAI, Google, Groq) | The question, and the amounts, dates and loan numbers needed to answer it. Names of people, banks and places are replaced with codes first; one that is spelled in an unusual way goes as typed. A voice recording goes as it was spoken | Only after the person allows it, and only when they ask something |
| Claude, ChatGPT or another app the person connects | Names, amounts and dates. No phone numbers, places, notes, pledges, pictures or proofs (`shared_book`) | Only after the person allows that app, for 30 days at most |
| Google, Apple, Mozilla or Microsoft push services | An encrypted alert with counts and totals, without names | Only if alerts are turned on, on the website. The phone apps make their own and send nothing |
| Google Play or the App Store | The question whether the person is an adult, without any data of ours. The answer stays on the phone and is not kept | Where a law asks for it, once for each version |
| WhatsApp, SMS or a sharing app | The words of a reminder or a receipt | Only when the person presses send there |

## Logs

- The host's access records hold the time, address, internet address and kind of browser of each request. Amplify keeps them for 7 days.
- The app's own log lines hold error messages and status codes, never names, amounts, questions or keys.

## Kept after deletion

Database backups hold deleted data until they expire. The privacy page promises **35 days at most**, so the backup setting must never be higher.

## Not confirmed yet

- The number of backup days, until the app runs on AWS.
- That Groq keeps nothing: zero data retention must be turned on in its console before launch.
- That the contracts with AWS and Groq include the clauses for sending personal data abroad.
