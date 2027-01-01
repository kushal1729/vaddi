# App Store: every form, with the answer

For whoever fills in App Store Connect. The answers follow `docs/privacy-facts.md`. Apple decides in the end; where the right answer is a judgement, it says so.

## App information

| Field | Answer |
|---|---|
| Category | Finance. Second: Business |
| Languages | English, Hindi, and Telugu ([accepted since March 2026](https://developer.apple.com/news/?id=97t4mt64)) |
| Content rights | Contains no third-party content |
| Privacy policy | `https://<your address>/privacy` |
| Support | `https://<your address>/support` |
| Licence agreement | Apple's standard one. Our own terms are for the service, and are shown in the app |
| Price | Free, no purchases |

## App privacy

Tracking: **no**, for every type. All of these are linked to the user and used for "App Functionality" only, except usage data: that one is for "Analytics".

| Apple's group | Types |
|---|---|
| Contact info | Name, email address, phone number, physical address |
| Financial info | Other financial info |
| User content | Photos or videos, audio data, customer support, other user content |
| Contacts | Contacts. The user types in the people they lend to; the address book is never read. This is a judgement |
| Identifiers | User ID |
| Usage data | Product interaction: the days the app was opened |

Not collected: location, browsing or search history, device ID, purchases, diagnostics, health, credit info.

## Age rating

Answer "none" or "no" to everything about violence, sex, drugs, gambling, contests and web access. The app has an AI assistant and says so: answer yes if asked. Set the minimum age to 18 yourself, because the terms ask for it. Look at the [current questions](https://developer.apple.com/news/?id=yxkh08us) before you start.

## Encryption

The app uses only HTTPS and the encryption built into the system. `ITSAppUsesNonExemptEncryption` is `false` in the app, so Apple does not ask again. [Apple's guide](https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations).

## Notes for the reviewer

Paste this, with a login that never expires (made the same way as for [Google Play](google-play.md#a-login-for-the-reviewer)):

> Vaddi is a private record book for people who lend money to others and owe money to a bank. "Vaddi" is the Telugu word for interest. The user writes down loans and payments, and the app works out what is due. It does not offer, arrange or advertise loans, does not connect borrowers with lenders, and does not move money.
>
> You can look around without an account: tap "Look around a sample book" on the first screen. To use a real account, sign in with the login above. No code is needed.
>
> The AI assistant is optional and off by default. Before the first question, the app names the AI company and what is sent, and asks for permission. People's names are replaced before anything is sent. It cannot change records, and every answer can be reported.
>
> Accounts can be deleted in the app: Settings > Your data > Delete my account. A person whose details were recorded can be erased on their own page.

## Rules a reviewer is likely to check

| Rule | How the app meets it |
|---|---|
| 1.4 and 5.1.1(ix): money and sensitive data come from a company | Publish as an organisation |
| 2.1: complete, with a working login | The reviewer's account and the sample book |
| 3.1.1: nothing unlocked outside Apple's purchases | "Request Pro" and "your own AI key" are not in the phone app |
| 4.2: more than a website | Works offline, unlocks with Face ID, reminds, shares and uses the camera |
| 4.8: sign in with Apple | Not needed: there is no sign-in through another company |
| 5.1.1(v): account deletion in the app | Yes |
| 5.1.2(i): permission before sending data to an AI company | Asked by name, enforced by the server |

[The full guidelines](https://developer.apple.com/app-store/review/guidelines/).
