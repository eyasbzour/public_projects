<p align="center">
  <a href="https://eyasbzour.github.io/daftar/"><picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/animations/opening-still.webp"><img src="docs/animations/opening.webp" width="100%" alt="A green notebook opens, and a pencil writes the word daftar on the page in Arabic"></picture></a>
</p>

# Daftar

Daftar is a timecard app for small businesses. You clock your employees in and out, and it works out what you owe each of them. The name is Arabic for notebook (دفتر), the kind a shop keeps its accounts in.

There is no account and no server. Everything you enter stays on your device, in English or Arabic.

**[Download the Android app](https://github.com/eyasbzour/daftar/releases/latest)** (Android 8 or later), or [use it in a browser](https://eyasbzour.github.io/daftar/). On a computer it fills the window, with each person's days open beside the list. On an iPhone, open the browser version in Safari and choose Share > Add to Home Screen.

<p align="center">
  <img src="docs/screenshots/today-en.png" width="160" alt="Today: who is on shift">
  <img src="docs/screenshots/calendar-en.png" width="160" alt="Calendar: hours worked each day">
  <img src="docs/screenshots/employees-en.png" width="160" alt="Employees: hours and pay this month">
  <img src="docs/screenshots/employee-en.png" width="160" alt="One person's month">
</p>

<p align="center">
  <img src="docs/screenshots/today-ar.png" width="160" alt="Today: who is on shift, in Arabic">
  <img src="docs/screenshots/calendar-ar.png" width="160" alt="Calendar: hours worked each day, in Arabic">
  <img src="docs/screenshots/employees-ar.png" width="160" alt="Employees: hours and pay this month, in Arabic">
  <img src="docs/screenshots/employee-ar.png" width="160" alt="One person's month, in Arabic">
</p>

## Some of what it does

<table>
  <tr>
    <td width="50%" valign="top">
      <picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/animations/widget-out-still.webp"><img src="docs/animations/widget-out.webp" width="400" alt="A finger taps Out beside a name on the widget, and the row shows the time with an Undo"></picture><br>
      <strong>Clock out from the home screen</strong><br>
      Tap Out beside a name on the widget and the time is saved, with an Undo in case it was the wrong row. Tapping the name opens that person's page.
    </td>
    <td width="50%" valign="top">
      <picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/animations/widget-still.webp"><img src="docs/animations/widget.webp" width="400" alt="The widget is pulled taller and more names appear"></picture><br>
      <strong>See who is working</strong><br>
      The widget lists everyone on the clock and when they came in. Scroll it, or make it taller for more names.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/animations/auto-close-still.webp"><img src="docs/animations/auto-close.webp" width="400" alt="Twelve hours pass, then the open shift closes itself"></picture><br>
      <strong>Forgotten shifts close themselves</strong><br>
      Set a limit in Settings. A shift that runs past it is closed at that many hours, and you can undo it.
    </td>
    <td width="50%" valign="top">
      <picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/animations/reminder-still.webp"><img src="docs/animations/reminder.webp" width="400" alt="A phone at 9 PM shows a notification with three names"></picture><br>
      <strong>A reminder in the evening</strong><br>
      Pick a time, and your phone tells you who is still on the clock.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/animations/backups-still.webp"><img src="docs/animations/backups.webp" width="400" alt="A copy for each day lands on a pile that keeps five"></picture><br>
      <strong>Automatic backups</strong><br>
      The app keeps a copy of everything on the phone about once a day, and holds on to the newest five.
    </td>
    <td width="50%" valign="top">
      <picture><source media="(prefers-reduced-motion: reduce)" srcset="docs/animations/report-still.webp"><img src="docs/animations/report.webp" width="400" alt="A business name writes itself at the top of a pay report"></picture><br>
      <strong>Reports with your name on them</strong><br>
      Export to Excel, PDF or CSV, or as a text to send on WhatsApp. Your business name and phone go at the top of all but the CSV.
    </td>
  </tr>
</table>

The widget, the reminder and the automatic backups are in the Android app only.

## Using it

### Clocking in and out

Today shows everyone with a Clock in or Clock out button, and a running timer for whoever is on shift. If you tell Daftar when work starts, it marks people who come in late, after a grace period you choose. You can end every open shift at once, or tick a few people and clock only them. Every one of these has an Undo.

A clock-out on the widget is saved with the time you tapped it. Daftar adds it to the notebook the next time you open the app.

### Filling in hours

The calendar shows the hours worked each day, with a tick on days everyone has been paid for. Tap a day to add or fix an entry, as start and end times or as a number of hours, for one person or several. Tap the month's name to jump to another month or year.

You can also add hours from someone's page, for several days at once. "Same as last time" fills in their last shift.

### Paying people

Each person's page shows their hours, overtime, what you have paid and what you still owe, for today, this week, this month, last month or any dates you pick. Tick a day once you have paid for it. If its hours change later, Daftar shows how much more you owe or how much you overpaid.

In the employee list you can sort by name, by most pay or by who worked last, and pay several people together. Anyone can have their own rate, and their own day wage if you pay by the day.

### Keeping a copy

Settings saves everything to one file that you can keep somewhere safe or open on another phone. Restoring it either replaces what is on the phone or merges the two, and when they disagree you choose which version to keep. You can undo a restore right after.

The automatic backups live on the phone itself, so they are lost if the phone is. Save a backup file too.

## How pay is calculated

Pay is worked out one day at a time. Hours up to the length of the working day are paid at the hourly rate. Anything past that on the same day is overtime, paid at the rate times the overtime multiplier. If a shift's end time is earlier than its start time, the shift ran past midnight. An employee's own rate, when set, replaces the default.

Pay can also go by the day. A full working day earns the day wage, and each hour past it earns a fixed amount set as the extra hour pay. Settings decides what a shorter day earns: its share of the day wage (half the hours, half the wage) or all of it. Part of an extra hour works the same way: it earns its share of the extra hour pay, or the whole amount once the hour has started. An employee's own day wage, when set, replaces the default.

A change to a rate, to the length of the working day or to any other pay setting counts from the day you make it. Days before that keep the pay they had, whether or not you have paid them.

Marking a day paid records that day's pay at that moment. If hours on a paid day are added or edited later, the day is flagged as changed and the difference counts as still owed until you mark it paid again. A day with a shift still on the clock can't be marked paid, because its pay is still growing. Deleting all of a day's time also clears its paid mark.

## Building it

Daftar is React and TypeScript, built with Vite and wrapped for Android with Capacitor. To work on it in a browser:

```
npm install
npm run dev
```

[docs/building.md](docs/building.md) covers the Android app, the web version, releases and signing.
