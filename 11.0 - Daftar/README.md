# Daftar

Daftar is a small Android app for tracking employee hours and working out what each person is owed. All data stays on the phone. There is no server and no account.

## What it does

- Today: every employee has a Clock in / Clock out button, and anyone on shift shows a live timer.
- Calendar: a month view with the hours logged each day. Tap a day to add, edit or delete entries, either as start and end times or as a plain number of hours. You can filter it to one employee.
- Employees: search by name or phone, add and edit people, and give someone their own hourly rate. Each person's page shows hours, overtime and pay for this week, this month, last month or any date range you pick.
- Export: an Excel file with a summary sheet and one sheet per employee, or a plain-text summary to send on WhatsApp or keep in notes. You can export one employee or everyone.
- Settings: length of the working day, hourly rate, overtime multiplier, currency, language (English, or Arabic laid out right to left), theme and the first day of the week.

## How pay is calculated

Pay is worked out one day at a time. Hours up to the length of the working day are paid at the hourly rate. Anything past that on the same day is overtime, paid at the rate times the overtime multiplier. If a shift's end time is earlier than its start time, the shift ran past midnight. An employee's own rate, when set, replaces the default.

## Build

You need Node 20 or later, JDK 21, and the Android SDK with platform 37. Point `JAVA_HOME` at the JDK and `ANDROID_HOME` at the SDK, either in your environment or in the terminal before you build:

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

## Releases and in-app updates

The app looks for a newer release on GitHub when it starts, when it returns to the foreground after more than six hours, and when you tap Check for updates in Settings. If the latest release on eyasbzour/daftar has a higher version and an APK attached, a banner appears. Tapping Update downloads the APK and opens the Android installer, which asks the first time for permission to let Daftar install apps. Data on the phone survives updates.

To publish a new version:

1. Change `version` in `package.json`, for example from `1.0.0` to `1.1.0`. Gradle and the app both read the version from there.
2. Commit your changes.
3. Run `npm run release`. It builds the signed APK, pushes, and creates the GitHub release `v1.1.0` with the APK attached.

### Signing key

Release APKs are signed with the key in `~/.daftar/daftar-release.jks`, and its passwords are in `~/.daftar/keystore.properties`. Neither file is in the repo. Every release must be signed with this same key, because Android refuses an update signed with a different one. If the key is lost, phones have to uninstall the app, losing their data, before they can get new versions. Keep a backup of both files somewhere safe. To keep the properties file somewhere else, set `DAFTAR_KEYSTORE` to its path.

## Stack

React, TypeScript and Vite, wrapped with Capacitor for Android. SheetJS writes the Excel files. Translations are in `src/i18n.ts`, with one key-to-text map per language.
