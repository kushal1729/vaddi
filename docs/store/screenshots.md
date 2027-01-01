# Store pictures

Take every picture from the **sample book** ("Look around a sample book" on the first screen). Its people are made up. Never use a real book.

| Where | Size | How many |
|---|---|---|
| Google Play, phone | 1080×1920 or taller, PNG or JPEG | 4 to 8 |
| Google Play, banner | 1024×500 | 1 |
| Google Play, icon | 512×512 | 1 |
| App Store, 6.3-inch iPhone | 1206×2622 | 3 to 10 |
| App Store, 6.9-inch iPhone | 1320×2868 | 3 to 10 |

The sizes are from [Google](https://support.google.com/googleplay/android-developer/answer/9866151) and [Apple](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications).

## Which screens, in this order

1. **Overview:** profit this month, what to collect and what to pay
2. **Collections:** who is late, with the reason
3. **One loan:** its passbook and a proof
4. **A person:** photo and repayment score
5. **Projections:** in how many months you break even
6. **Reminder:** a polite message in Telugu
7. **Statement:** ready to print
8. **App lock:** PIN and fingerprint

Make a set in each language. `npm run shots` in `apps/web` takes them all from the local site, in the right sizes.

Do not write prices, awards, "best" or "free" on a picture, and do not promise loans.
