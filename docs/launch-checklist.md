# Launch checklist

What is left between the code in this repository and people using the app from its own web address, Google Play and the App Store. Work from top to bottom. Tick a box only after checking the thing itself.

**Who:** 🧑 the owner, 🤖 the developer or a coding agent. Passwords, keys and card details are always typed by the owner.

Not legal advice. The rules were read on 29 and 30 December 2026; check the linked pages again before you submit.

## 1. Decide first

These answers change the work below.

- [ ] 🧑 **Who publishes the app: a person or a registered company?** Apple says apps in financial fields "should be submitted by a legal entity that provides the services, and not by an individual developer" ([guideline 5.1.1(ix)](https://developer.apple.com/app-store/review/guidelines/)). Google asks developers of financial services to [register as an organisation](https://support.google.com/googleplay/android-developer/answer/10788890). A company needs a free D-U-N-S number, which can take 30 days, so ask for it early.
- [ ] 🧑 **Which countries first?** Offering the app in the EU or the UK needs a representative there (GDPR Article 27). Leaving them out of the first release avoids that.
- [ ] 🧑 **The public name, address and support email.** The privacy page must name whoever runs the app. Use an address you are happy to publish, not a personal one.
- [ ] 🧑 **Is the name "Vaddi" free** in both stores and as a trademark where you will publish?
- [ ] 🧑 **Is Pro sold later?** Until then it is free on request. When it is sold inside the phone apps, Apple's and Google's own billing must be used.

## 2. Preview site

- [ ] 🧑 AWS finishes activating the account. Until then every service answers "needs a subscription". After 24 hours, open a free "Account and billing" support case.
- [ ] 🤖 First deploy, from the root of the repository: `aws amplifygen3 deploy --filter apps/web`. It creates the app and the database. The first one can wait up to an hour.
- [ ] 🤖 Set the variables and secrets in the table below for `preview`, then deploy again.
- [ ] 🤖 Make the first admin: sign up on the preview site, confirm the email, then run `aws amplifygen3 db query "select public.make_admin('you@example.com')" --env preview`. Admins can make others from the Admin page, which also lists what is not set up yet.
- [ ] 🤖 Check the database rules online: `aws amplifygen3 db lint --env preview`.
- [ ] 🧑🤖 Walk through the preview site by hand: sign up with a real address, open the emailed link, add a loan, record a payment without a connection, add a photo, ask a question, print a statement, erase a person, delete the account.
- [ ] 🤖 Repeat the attacks in `e2e/attack.spec.ts` against the preview site with two throwaway accounts.
- [ ] 🤖 Sign in with a phone number, and look at which header holds the visitor's real address. `api/phone-sign-in` reads the first part of `x-forwarded-for`, which a caller can make up; use the one that Amplify sets itself. The limit for each phone number does not depend on it.
- [ ] 🧑 Connect Claude and ChatGPT to the preview site from Settings, and disconnect them again.
- [ ] 🤖 Create the alert job (`infra/alerts.yaml`; the command is at its top). It runs every hour and picks the accounts where it is morning. Check that one alert arrives, and only one, on Android, on a computer, and on an iPhone with the site added to its home screen.
- [ ] 🤖 Ask the real AI the questions in `apps/web/tests/ai` (the command is in `quality.test.ts`), and read the answers, not only the ticks.

| Name | Secret | What it is |
|---|---|---|
| `SITE_URL` | | The site's own address, such as `https://example.com`. Connected apps do not work without it |
| `AI_KEY_SECRET` | yes | At least 32 random characters. Encrypts people's own AI keys. Losing it makes saved keys unreadable |
| `GROQ_API_KEY` | yes | The app's own AI key, for Pro users |
| `PUSH_PUBLIC_KEY` | | One half of the key pair for alerts in the browser. Needed when the site is built |
| `PUSH_PRIVATE_KEY` | yes | The other half |
| `ALERTS_SECRET` | yes | At least 32 random characters, the same as the alert job's. Proves that the job is ours |
| `SUPPORT_EMAIL`, `OPERATOR_NAME`, `OPERATOR_ADDRESS` | | Shown on the privacy, terms and help pages |

Use different secrets for `preview` and `production`. A secret goes in on standard input, never on the command line: `aws amplifygen3 var set NAME --secret -e preview`.

This makes the key pair for alerts, the public half first:

```sh
node -e "const{x,y,d}=require('crypto').generateKeyPairSync('ec',{namedCurve:'P-256'}).privateKey.export({format:'jwk'}),b=s=>Buffer.from(s,'base64url');console.log(Buffer.concat([Buffer.from([4]),b(x),b(y)]).toString('base64url')+'\n'+d)"
```

## 3. Before real records go in

- [ ] 🧑 **Move Amplify to the Pro plan** ($20 a month). The free plan pauses the backend after 7 days without use and has no point-in-time recovery.
- [ ] 🤖 Set how many days of backups to keep, **35 at most**, because the privacy page promises that. Then **practise a restore** into a new branch: `aws amplifygen3 backend restore`.
- [ ] 🧑🤖 Your own web address, with `SITE_URL` changed to match.
- [ ] 🧑🤖 **Your own email sender** (Amazon SES or another SMTP service). The shared sender stops at 100 sign-in emails a day, and cannot send them in Telugu or Hindi.
- [ ] 🤖 A firewall rule that limits how many requests one address can make. The built-in firewall has none.
- [ ] 🤖 Alarms: server errors, failed sign-ins, database size, and the monthly bill.
- [ ] 🧑 **The AI service.** Turn on zero data retention at [Groq](https://console.groq.com/docs/your-data) and accept its data terms. The free plan allows a few questions a minute for everyone together, so move to the paid plan before approving many people for Pro.
- [ ] 🧑 Someone who reads Telugu, and someone who reads Hindi, checks every screen. No native reader has yet.
- [ ] 🧑 A lawyer reads the privacy page and the terms, above all what they say about borrowers, who never agreed to anything themselves.
- [ ] 🧑 The privacy page says that the contracts with AWS and Groq protect data sent abroad. Check that both contracts really are in place, with their standard clauses for international transfers.
- [ ] 🤖 `npm audit` again. The sign-in library Amplify uses had a high-severity report with no fix on 29 December 2026. It concerns that library's own sign-in by phone number, which Amplify does not offer. Ours looks up the account and then uses its email and password.

## 4. Production

- [ ] 🤖 All tests pass, and the preview site has run for a week without an unexplained error.
- [ ] 🧑 Says yes to the production deploy.
- [ ] 🤖 `aws amplifygen3 deploy --filter apps/web -e production`, with production's own variables and secrets.
- [ ] 🤖 Create the alert job for production.
- [ ] 🧑🤖 Repeat the walk-through of step 2 on the real address.

## 5. Both stores: the apps and the age signal

[The phone apps](mobile.md) explains each step: building, signing, trying them out and sending them in.

- [ ] 🧑🤖 Set the variables of the production site on GitHub, so that the apps are built for it, and run "Phone apps" under Actions.
- [ ] 🧑 Go through [the list for a real phone](mobile.md#try-it-on-a-real-phone), once on Android and once on an iPhone. Nobody has run the apps on a real phone yet.

Some laws make every app ask the store how old the person is, even an app for adults. Texas's is [enforceable while an appeal is decided](https://texasdatalaw.com/tracker/sb-2420/). California's [starts on 1 January 2027](https://www.hunton.com/privacy-and-cybersecurity-law-blog/california-introduces-new-age-verification-requirements-for-software-applications).

- [ ] 🤖 The phone app asks for the signal when it starts, turns away anyone the store says is under 18, and does not keep the answer.
- [ ] 🤖 Try it with each store's test accounts: [Apple](https://developer.apple.com/support/age-assurance/), [Google](https://support.google.com/googleplay/android-developer/answer/16569691).
- [ ] 🧑 Look up which other places have such a law by the day you publish.

## 6. Google Play

- [ ] 🧑 A developer account ($25 once), as an organisation if you chose that. A personal account must first run a [closed test with 12 people for 14 days in a row](https://support.google.com/googleplay/android-developer/answer/14151465).
- [ ] 🧑 Make the signing key and sign the release file at home ([steps](mobile.md#android)). Keep the key and its password in two safe places.
- [ ] 🧑 Text and pictures from `docs/store`: icon 512×512, banner 1024×500, and 2 to 8 [phone screenshots](https://support.google.com/googleplay/android-developer/answer/9866151). Take them from the sample book, never from real records.
- [ ] 🧑 **Financial features form:** choose "Other" and explain that the app is a private ledger. It offers no loans, connects nobody with a lender and moves no money. Choosing "lender" or "facilitator" brings in the [personal loan rules](https://support.google.com/googleplay/android-developer/answer/9876821).
- [ ] 🧑 [Data safety form](https://support.google.com/googleplay/android-developer/answer/10787469), copied from `docs/privacy-facts.md`.
- [ ] 🧑 Audience 18 and over, the content rating, the privacy page, and the [web page for deletion requests](https://support.google.com/googleplay/android-developer/answer/13327111).
- [ ] 🧑 A login for reviewers that never expires, with made-up records and the assistant turned on.

## 7. App Store

- [ ] 🧑 The Apple Developer Program ($99 a year), as an organisation if you chose that.
- [ ] 🤖 A build made with the [Xcode version Apple asks for](https://developer.apple.com/app-store/submitting/). It needs a Mac ([steps](mobile.md#iphone)). GitHub only checks that the app builds and starts.
- [ ] 🧑 App privacy answers from `docs/privacy-facts.md`, with no tracking, and the [age rating questions](https://developer.apple.com/news/?id=yxkh08us).
- [ ] 🧑 [Screenshots](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications) at 1206×2622 and 1320×2868.
- [ ] 🧑 Notes for the reviewer: what vaddi is, that the app keeps records only, the reviewer login, and how to see the sample book without one.

## 8. After launch

- [ ] Every week: open Admin in the app and answer the Pro requests and messages, reported AI answers included. A privacy request must be answered within one month.
- [ ] Every month: update dependencies, run the attack tests, look at the error log and the bill.
- [ ] Every three months: practise a restore, and change `ALERTS_SECRET` and the AI key.
- [ ] By 29 June 2027: the AWS free plan and its credits end. Have the paid plan in place well before.
- [ ] When the AI provider, or what is sent to it, changes: raise `AI_VERSION` in `apps/web/src/lib/terms.ts`, so that people are asked again.

## Known limits

- After signing out, an access token already copied from the device still works for up to 15 minutes.
- The sign-up form tells whoever tries it whether an address already has an account.
- Deleting an account removes the data at once, but backups keep it until they expire.
- Nobody checks that a phone number belongs to the person who adds it, because Amplify sends no SMS. It only finds the account; the password is still needed. If five strangers entered the same number first, its owner would have to sign in by email.
- An email address cannot be changed after signing up; Amplify has that switched off.
