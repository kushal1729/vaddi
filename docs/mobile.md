# The phone apps

The Android and iPhone apps are the website's own screens, packed into an app with [Capacitor](https://capacitorjs.com/docs). The pages are inside the app, so it opens without a connection. The records come from the same server as the website's.

Only the phone apps can:
- unlock with a fingerprint or face, beside the PIN
- remind by themselves, 60 days ahead, without a server
- hand files, receipts and printing to the phone's own menus
- ask the store how old the person is

Asking for Pro and adding an AI key are left out of them, because the stores want such things to go through their own billing.

| Where | What |
|---|---|
| `apps/web/src/lib/phone.ts` | Everything that talks to the phone |
| `apps/mobile/pages.mjs` | Builds the pages that go into the apps |
| `apps/mobile/android`, `apps/mobile/ios` | The two apps |
| `.github/workflows/mobile.yml` | Builds both on GitHub's computers |

## The values the app needs

An app is built for one website. Deploy that website first: the server must already know the apps' own addresses (`proxy.ts`, and `trustedOrigins` in `amplify.jsonc`).

| Name | What it is | Where to find it |
|---|---|---|
| `SITE_URL` | The website's address, such as `https://example.com` | The same as on the website |
| `AMPLIFY_BACKEND_URL`, `AMPLIFY_BACKEND_PUBLISHABLE_KEY` | The address of the database and sign-in, and the key every browser uses | `aws amplifygen3 backend info --env production`, in `apps/web` |
| `OPERATOR_NAME`, `OPERATOR_ADDRESS`, `SUPPORT_EMAIL` | Who runs the app, for the privacy, terms and help pages | The same as on the website |

None of them is a secret: anyone can read them in a finished app.

- **On GitHub:** Settings > Secrets and variables > Actions > Variables > New repository variable, once for each name.
- **On your own computer:** a file `apps/mobile/.env` with a line like `SITE_URL=https://example.com` for each. Git ignores it.

Without them GitHub still builds both apps, to check the code, but those apps reach no server.

## Android

GitHub builds the app. You sign it at home, so that the signing key never leaves your computer.

**1. Build it.** On GitHub: Actions > Phone apps > Run workflow. When it is done, the page of that run has two files: `app-debug.apk` to try on a phone, and `app-release.aab` for Google Play, not signed yet.

**2. Try it.** Open the same page on an Android phone, download `app-debug.apk` and tap it. Or connect the phone by cable and run `adb install app-debug.apk`. During 2027 Google starts to [stop apps it does not know](https://developer.android.com/developer-verification/guides/faq); the cable and step 5 go on working. Remove this app before you install the one from Google Play.

**3. Make the signing key, once.** You need a JDK, 21 or later ([Temurin](https://adoptium.net) is free). In a folder outside this repository:

```sh
keytool -genkeypair -v -keystore vaddi-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
```

It asks for a password and a name. Keep copies of the file and of the password in two safe places. Google keeps a second key, the one that phones check, so a lost upload key [can be replaced](https://support.google.com/googleplay/android-developer/answer/9842756).

**4. Sign each release.** In the folder that holds the key and the downloaded file:

```sh
jarsigner -sigalg SHA256withRSA -digestalg SHA-256 -keystore vaddi-upload.jks app-release.aab upload
jarsigner -verify app-release.aab
```

The second must say `jar verified`. Its warnings about a self-signed certificate are normal.

**5. Give it to Google.** In the [Play Console](https://play.google.com/console):
1. Create app. The package name is `app.vaddi.ledger`, and can never be changed.
2. Test and release > Testing > Internal testing: make a release with the signed file, and a list of testers with your own address. Open the link it gives you on your phone ([help](https://support.google.com/googleplay/android-developer/answer/9845334)).
3. Go through [the list below](#try-it-on-a-real-phone).
4. Fill in the forms from [google-play.md](store/google-play.md), then move the same release to closed testing and to production.

## iPhone

GitHub only checks that the app builds and starts. It leaves a picture of the first screen, `iphone.png`, under Artifacts on the run's page: open it and check that the first screen is right. If it says that the job "was not acquired by Runner", no Mac was free: open the run and press "Re-run failed jobs". The app for the store needs a Mac with [Xcode 27](https://developer.apple.com/xcode/), your own, borrowed or rented, and a membership of the Apple Developer Program. On that Mac, with [Node 24](https://nodejs.org) and this repository:

1. Make `apps/mobile/.env` as above. Then run `npm ci` and `npm run sync -w mobile -- ios`.
2. Open `apps/mobile/ios/App/App.xcodeproj` in Xcode.
3. App > Signing & Capabilities: tick "Automatically manage signing" and choose your team. Xcode registers the app and its "Declared Age Range" permission with Apple.
4. Choose "Any iOS Device" at the top, then Product > Archive.
5. In the window that opens: Validate App, then Distribute App > App Store Connect. Xcode offers to add the app there ([help](https://developer.apple.com/documentation/xcode/distributing-your-app-for-beta-testing-and-releases)).
6. In [App Store Connect](https://appstoreconnect.apple.com), install that build on an iPhone through TestFlight and go through [the list below](#try-it-on-a-real-phone).
7. Fill in the forms from [apple.md](store/apple.md) and send the same build to review.

## A new version

The website and both apps share one version: `version` in `apps/web/package.json`. Raise it before every upload, because a store refuses a number it has seen. The builds do the rest.

People keep old versions for months, so the server must go on answering them.

Also keep in step:
- New kinds of data in [privacy-facts.md](privacy-facts.md) also go into `apps/mobile/ios/App/App/PrivacyInfo.xcprivacy`.
- A new server that the pages talk to goes into the security policy in `pages.mjs`, as well as the website's in `next.config.ts`.
- Once a year the stores ask for newer tools: `targetSdkVersion` in `apps/mobile/android/variables.gradle`, and Xcode.

## Work on the Android part yourself

Install [Android Studio](https://developer.android.com/studio) 2026.1.4 or later. Then, in the root folder:

```sh
npm run sync -w mobile -- android
```

Open `apps/mobile/android` in Android Studio, connect a phone and press Run. If Gradle says "Remote host terminated the handshake", add the line `systemProp.https.protocols=TLSv1.2` to `.gradle/gradle.properties` in your home folder.

## Check it without a phone

`npm run check -w mobile` opens the built pages the way an Android phone does, and tries the back button, sharing, printing, the age question and an old phone. GitHub runs it too, on every change in `apps/mobile`. It needs the pages, so run `npm run sync` or `npm run pages -w mobile` first.

## Try it on a real phone

No computer can show these. Go through them on Android and on an iPhone, before every first release and after every change in `apps/mobile`.

- [ ] The icon and the opening picture. Nothing lies under the clock, the camera or the bar at the bottom, in the light and the dark theme, and with the largest text
- [ ] Sign up, open the emailed link, sign in, sign out
- [ ] In flight mode: the book opens, and a payment waits and is sent later
- [ ] A photo from the camera, a photo from the phone and a PDF. Open and share each
- [ ] Speak a question. The phone asks for the microphone only then
- [ ] Download the records, print a statement, send a reminder with WhatsApp
- [ ] Turn on alerts, then set the phone's date to a morning on which something is due. The alert comes some minutes after 9, shows no name and opens the right list
- [ ] The app lock with a PIN, then with a fingerprint or face. It closes when you leave the app
- [ ] Android: the back button closes a sheet, then goes back, then leaves the app. iPhone: swipe back from the edge
- [ ] iPhone: after a backup, the phone's settings (iCloud > iCloud Backup > this iPhone) show next to nothing for Vaddi
- [ ] Delete the account

## The question about age

Some laws make every app ask the store how old the person is. The app asks when it starts and where the store says that such a law applies, stops anyone under 18, and keeps only that it has asked.

- **Android:** add your address in the Play Console under License testing ([where it is](https://support.google.com/googleplay/android-developer/answer/6062777)). Only then does an app that did not come from Google Play [get real answers](https://developer.android.com/google/play/age-signals/test-age-signals-api).
- **iPhone:** Settings > Developer > Sandbox Apple Account > your test account > Manage > Age Assurance ([Apple's steps](https://developer.apple.com/documentation/storekit/testing-age-assurance-in-sandbox)). With "13 - 15" the app must stop with a page that says it is for adults. With "18+" it must open.

## Links that open the app

Links to the website, in emails too, open in the browser. The code is ready for them to open the app, but that stays off until there is a real web address:

- **Android:** an intent filter with `android:autoVerify="true"` in `AndroidManifest.xml`, and `/.well-known/assetlinks.json` on the website ([guide](https://developer.android.com/training/app-links)).
- **iPhone:** the Associated Domains capability, and `/.well-known/apple-app-site-association` on the website ([guide](https://developer.apple.com/documentation/xcode/supporting-associated-domains)).
