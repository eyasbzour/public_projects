# Daftar

Daftar (دفتر, "ledger") tracks the hours your employees work and works out what each person is owed. It runs as an Android app, or in any browser at [eyasbzour.github.io/daftar](https://eyasbzour.github.io/daftar/), which an iPhone can add to its Home Screen. All data stays on the device. There is no server and no account; a backup file is how you keep a copy or move to another phone.

| Today | Calendar | An employee | The clock |
| --- | --- | --- | --- |
| ![Today](docs/screenshots/today-en.png) | ![Calendar](docs/screenshots/calendar-en.png) | ![An employee's month](docs/screenshots/employee-en.png) | ![Picking a time](docs/screenshots/clock-en.png) |
| ![Today in Arabic](docs/screenshots/today-ar.png) | ![Calendar in Arabic](docs/screenshots/calendar-ar.png) | ![An employee in Arabic](docs/screenshots/employee-ar.png) | ![Picking a time in Arabic](docs/screenshots/clock-ar.png) |

## What it does

- Today: every employee has a Clock in / Clock out button, and anyone on shift shows a live timer. If you set when work starts, someone who clocks in after it, past a grace period you choose in minutes or hours, shows as late. Clock everyone out ends every open shift at once, and Select clocks in or out only the people you tick. Clocking in, clocking out, resuming a shift and deleting a person can all be undone from the message that follows.
- Calendar: a month view with the hours logged each day, a tick on days everyone has been paid for, and a legend. Swipe or use the arrows to change month, tap the month's name to jump to any month of any year (each shows its hours), and Today to come back. Tap a day to add, edit or delete entries, either as start and end times or as a plain number of hours. A new entry can go to several people at once: tick everyone who worked. You can filter it to one employee.
- Employees: search by name or phone (typing احمد finds أحمد, and Arabic digits find a phone number), sort by name (Arabic and English names each in their own alphabet, the app's language first), by most pay in a period you pick above the list or by who worked most recently, add and edit people, and give someone their own hourly rate or day wage. Each person's page has Add entry, which logs the same time on one or several days picked on a small calendar, and shows hours, overtime, what has been paid and what is still owed for today, this week, this month, last month or any dates you pick. Each day ends in a round checkbox: tap it to mark that day paid. If a paid day's hours change, it says by how much, for example +₪45 owed or ₪30 overpaid. Select in the list pays, unpays, edits or deletes several people together; Pay settles everything they are owed, or one period if you choose it.
- Times: pick a time on hour and minute wheels, in a 12-hour or 24-hour clock. Adding hours opens the clock at the time work starts, and Same as last time fills in the person's last hours with one tap.
- Export: Excel (a summary sheet and one sheet per employee), PDF, CSV, or a plain-text summary to send on WhatsApp or keep in notes. Every format shows which days are paid and what is still owed. You can export one employee or everyone. A business name and phone set in Settings print at the top of the Excel, PDF and text reports; the CSV is a plain table with no heading, and leaving the business fields empty keeps those reports plain.
- Settings: business name and phone to print on reports, length of the working day, when work starts (optional) and the grace period before a clock-in counts as late, pay by the hour (hourly rate and overtime multiplier) or by the day (day wage, extra hour pay, and what a shorter day earns), currency, how long a shift may run before it closes itself, a time to be reminded who is still on the clock, 12-hour or 24-hour clock, language (English, or Arabic laid out right to left), theme and the first day of the week.
- Backup: Settings saves everything (people, time, paid days and settings) to one file you can keep or send to another phone. Restoring a backup either merges it into the phone or replaces everything. Merging adds what the phone doesn't have and lists every place the two differ (a person's details, a day logged differently, the same name added on both phones) with a switch to keep this phone's version or the backup's, and marks the one changed last. Something deleted on one phone is deleted on the other too, unless it was changed after the delete; then you choose. A day paid on either phone stays paid, and the phone keeps its own settings. Either way, Undo right after puts everything back. The Android app also keeps automatic backups on the phone itself, about once a day when the app is opened or returns to the foreground, keeping the newest five. Settings > Restore backup lists them by date and time, under the choice of a backup file, and each one restores the same way as a file. They only live on that phone, so a saved backup file is still the copy to keep elsewhere or send to another phone.
- Shifts left open: Settings > Open shifts can close a shift automatically after a number of hours you set (empty or 0 is off): when the app opens or returns to the foreground, a shift on the clock longer than that is closed at that many hours, and a message says so with an Undo that keeps the shift open. The Android app's background check also looks for shifts past the limit while the app is closed, periodically and from the figures the app last left it, and leaves the closures for the app to apply when it next opens; Android may delay that check, so opening the app is the reliable moment. In the Android app the same section can set a time to be reminded who is still on the clock then: a notification naming everyone who was already on the clock at that time (Android may ask for permission to post it), posted once when a background check runs in the hours after the time set.
- Home-screen widget (Android): Daftar can be added to the Android Home Screen as a widget that looks like a page of the ledger: how many people are on the clock, then their names with the time each clocked in, as many as fit (the rest as a count of more), so a taller widget shows more. Tapping it opens the app. It shows the last picture of the clock that the app left behind, refreshed as shifts change in the app and by the background check, rather than reading the notebook itself.
- Getting started: the first time the app opens, a short guide goes through setting the pay, adding a first employee, clocking them in, finding their page and opening a day in the calendar, by circling the button to tap next. It can be skipped, and Settings > Show me around plays it again.
- What's new: after an update a bar offers to show what was added, one feature a page, each acted out in a small animation. Settings opens the same pages any time.

## How pay is calculated

Pay is worked out one day at a time. Hours up to the length of the working day are paid at the hourly rate. Anything past that on the same day is overtime, paid at the rate times the overtime multiplier. If a shift's end time is earlier than its start time, the shift ran past midnight. An employee's own rate, when set, replaces the default.

Pay can also go by the day. A full working day earns the day wage, and each hour past it earns a fixed amount set as the extra hour pay. Settings decides what a shorter day earns: its share of the day wage (half the hours, half the wage) or all of it. Part of an extra hour works the same way: it earns its share of the extra hour pay, or the whole amount once the hour has started. An employee's own day wage, when set, replaces the default.

Marking a day paid records that day's pay at that moment. If hours on a paid day are added or edited later, the day is flagged as changed and the difference counts as still owed until you mark it paid again. A day with a shift still on the clock can't be marked paid, because its pay is still growing. Deleting all of a day's time also clears its paid mark.

## Build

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

## Stack

React, TypeScript and Vite, wrapped with Capacitor for Android. SheetJS writes the Excel files. Translations are in `src/lib/i18n.ts`, with one key-to-text map per language.
