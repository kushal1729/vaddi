# Google Play: every form, with the answer

For whoever fills in the Play Console. The answers follow `docs/privacy-facts.md`. Google decides in the end; where the right answer is a judgement, it says so.

## App content

| Form | Answer |
|---|---|
| Privacy policy | `https://<your address>/privacy` |
| Ads | No ads |
| App access | "All or some functionality is restricted". See [below](#a-login-for-the-reviewer) |
| Content rating | Category "Utility, productivity, communication or other". No violence, sex, language, drugs, gambling or user-to-user contact. No purchases. The app has an AI assistant: say yes if asked |
| Target audience | 18 and over only |
| News, health, government, COVID-19 | No |
| Financial features | "Other". See [below](#financial-features) |
| Data safety | See [below](#data-safety) |
| Advertising ID | Not used |

## Financial features

**Choose only "Other"** ([the form](https://support.google.com/googleplay/android-developer/answer/13849271)). "My app doesn't provide any financial features" may also be accepted, but the app does work out interest, so "Other" is the more open answer. This is a judgement.

Do **not** choose personal loans, a loan facilitator, or credit monitoring. Those bring in the [personal loan rules](https://support.google.com/googleplay/android-developer/answer/9876821), which are for apps that offer loans.

Explanation to paste:

> Vaddi is a private record book. The user writes down money they have lent and bank loans they owe, and the app works out the interest. The app does not offer, arrange, advertise or approve loans, does not connect borrowers with lenders, does not move money, and does not read contacts, messages, call logs, the photo library or location. The repayment score is a fixed formula over the user's own entries. It is not a credit bureau score and is not shared.

## Data safety

Encrypted in transit: **yes**. People can ask for deletion: **yes**, at `https://<your address>/delete-account`.

Nothing is "shared" in Google's sense: AWS and Groq work for us, and everything else is sent by the user's own action ([definitions](https://support.google.com/googleplay/android-developer/answer/10787469)).

| Type | Collected | Required or optional | Why |
|---|---|---|---|
| Name | Yes | Required | App functionality, account management |
| Email address | Yes | Required | Account management |
| User IDs | Yes | Required | App functionality |
| Phone number | Yes | Optional | App functionality, account management |
| Address | Yes | Optional | App functionality (statements, a person's place) |
| Other financial info | Yes | Required | App functionality |
| Photos | Yes | Optional | App functionality |
| Files and docs | Yes | Optional | App functionality |
| Voice or sound recordings | Yes, processed for a moment only | Optional | App functionality |
| App interactions | Yes, the days the app was opened | Required | Analytics |
| Contacts | Yes | Optional | App functionality. The user types in the people they lend to; the phone's address book is never read |
| Other user-generated content | Yes | Optional | App functionality (notes, questions, messages to us) |

Not collected: location, credit score, purchase history, messages, calendar, web history, installed apps, crash logs, device IDs.

## Permissions

| Permission | Why |
|---|---|
| Internet | To save the book |
| Notifications | Alerts, asked for only when the user turns them on |
| Run at start-up | To plan those alerts again after the phone was switched off |
| Keep awake | To show an alert while the phone sleeps |
| Microphone, and audio settings | To speak a question, when the user taps |
| Biometrics | To unlock the app |

There must be no camera, contacts, SMS, call log, media library, location or exact alarm permission. Photos are taken by the phone's own camera app, which needs none from us. GitHub checks this in every build, and lists the permissions it found.

## AI content

The assistant is covered by the [AI-generated content rules](https://support.google.com/googleplay/android-developer/answer/13985936). Every answer has a "Report this answer" button, which writes to our `feedback` table. Someone must read it.

## A login for the reviewer

1. On the live site, create an account with an address you control, such as `play-review@<your domain>`, and confirm the email.
2. Fill it with made-up records: sign in, press "Bring in your records" and paste the rows of the sample sheet.
3. Approve Pro for it, so that the assistant works.
4. In "App access", add the email and password, and write: "No code is needed. The first screen also has a sample book that opens without an account."

Never delete this account or change its password while the app is in the store.

## Before pressing publish

- [ ] A [closed test](https://support.google.com/googleplay/android-developer/answer/14151465) with 12 people for 14 days, if the developer account is a personal one
- [ ] The app's target version is what Google [asks for](https://support.google.com/googleplay/android-developer/answer/11926878)
- [ ] The privacy page shows a real name, address and email
- [ ] The pictures come from the sample book
