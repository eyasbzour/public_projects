# Building and releasing Daftar

## Android app

You need Node 22 or later, JDK 21, and the Android SDK with platform 37. Point `JAVA_HOME` at the JDK and `ANDROID_HOME` at the SDK, either in your environment or in the terminal before you build:

```
set JAVA_HOME=%USERPROFILE%\android-tools\jdk
set ANDROID_HOME=%USERPROFILE%\android-tools\sdk
```

Then:

```
npm install
npm test
npm run apk
```

`npm run apk` writes the signed APK to `release/daftar-<version>.apk` (it needs the signing key described below). Copy it to a phone and install it; Android will ask you to allow installs from that source. Without the key you can still build a debug APK with `gradlew assembleDebug` inside `android/`, but a debug build can't update or be updated by a release build.

To work on the UI in a browser:

```
npm run dev
```

## Web version

Every push to `main` builds the app and publishes it to GitHub Pages through `.github/workflows/pages.yml`. Turn this on once in the repository's Settings > Pages, with Source set to GitHub Actions. On an iPhone, open the page in Safari and choose Share > Add to Home Screen; it then opens full screen like an app. The web version keeps its data in the browser, so use Settings > Backup to move it between devices. It has no in-app updates: reopening the page loads the newest version. It also has no automatic on-phone backups, no still-on-the-clock reminder and no Android home-screen widget. Auto-close still applies when the page opens.

## Releases and in-app updates

The app looks for a newer release on GitHub when it starts, when it returns to the foreground after more than six hours, and when you tap Check for updates in Settings. If the latest release on eyasbzour/daftar has a higher version and an APK attached, a banner appears. Tapping Update downloads the APK and opens the Android installer, which asks the first time for permission to let Daftar install apps. Data on the phone survives updates.

To publish a new version:

1. Change `version` in `package.json`, for example from `1.0.0` to `1.1.0`. Gradle and the app both read the version from there.
2. If the version adds something worth showing, list it in `src/lib/news.ts`, with a demo in `src/components/demos.tsx`, so What's new offers it after the update.
3. Commit your changes.
4. Run `npm run release`. It builds the signed APK, pushes, and creates the GitHub release `v1.1.0` with the APK attached.

Or let GitHub build it: after steps 1 to 3, push the commit and a matching tag (`git tag v1.1.0`, then `git push origin main v1.1.0`). The Release workflow in `.github/workflows/release.yml` builds and signs the APK with the key stored in the repository's secrets and publishes the release. Pushing a moved tag (`git push --force origin v1.1.0`) replaces that version's release with a new build.

### Signing key

Release APKs are signed with the key in `~/.daftar/daftar-release.jks`, and its passwords are in `~/.daftar/keystore.properties`. Neither file is in the repo. Every release must be signed with this same key, because Android refuses an update signed with a different one. If the key is lost, phones have to uninstall the app, losing their data, before they can get new versions. Keep a backup of both files somewhere safe. To keep the properties file somewhere else, set `DAFTAR_KEYSTORE` to its path.

## README pictures

The animations and screenshots in the README come from the app itself. After changing one of them, render them all again (this takes several minutes, and needs Python with Pillow):

```
npm run build
npm run preview -- --port 4190
node tools/readme/render.mjs
```

## Stack

React, TypeScript and Vite, wrapped with Capacitor for Android. SheetJS writes the Excel files. Translations are in `src/lib/i18n.ts`, with one key-to-text map per language.
