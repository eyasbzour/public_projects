# Daftar

Daftar keeps the hours a small business's employees work and what it owes them for it. These are the words the app, the code and its comments use.

## People and time

**Notebook**:
Everything kept on one phone: the settings, the employees, their entries and the paid marks.
_Avoid_: Database, account

**Employee**:
Someone whose time the notebook keeps.
_Avoid_: Worker, staff, user

**Entry**:
One stretch of an employee's work on one day, as a start and an end or as a plain number of hours. It belongs to the day it started on, even when it runs past midnight.
_Avoid_: Record, log, timesheet

**Shift**:
An entry with a start time. An entry of plain hours is not a shift.

**Open shift**:
A shift with no end yet. Its employee is either on shift or forgot to clock out.

**On shift**:
Having an open shift that started less than a day ago. The widget and the reminder say "on the clock" for the same thing.
_Avoid_: Active, live, present

**Forgotten shift**:
A shift still open a day after it started. It counts no hours until someone enters when it ended.

**Auto-close**:
Ending an open shift at a limit set in Settings, at that many hours after its start.

**Late**:
Starting the day's first shift after work starts by more than the grace period.

## Pay

**Pay type**:
Whether pay goes by the hour or by the day.

**Working day**:
The number of hours in one day paid at the normal rate. It is a length, not a date.
_Avoid_: Shift length, day cap

**Overtime**:
Hours past the working day, counted one day at a time.
_Avoid_: Extra time

**Rate**:
What an hour pays. The default rate is everyone's, and an own rate replaces it for one employee.
_Avoid_: Salary

**Day wage**:
What a full working day pays when pay goes by the day. It too can be a default or an employee's own.
_Avoid_: Daily rate

**Extra hour pay**:
The fixed amount for each overtime hour when pay goes by the day.

**Pay change**:
A new rate, day wage, working day or other pay setting. It counts from the day it is made, and earlier days keep the pay they had. See [ADR 0001](docs/adr/0001-pay-changes-count-from-today.md).

**Paid mark**:
A note that one employee's day was paid, with the amount at that moment.
_Avoid_: Receipt

**Changed day**:
A day whose pay no longer matches its paid mark, because its hours were edited afterwards.

**Owed**:
A day's pay less what was paid for it. It is below zero when too much was paid.
_Avoid_: Balance, debt

**Settle**:
To mark a day paid at its current pay, which also brings a changed day up to date. A day with an open shift can't be settled, because its pay is still growing.

**Period**:
The run of dates that hours and pay are shown for. The choice stays on the phone and is not part of the notebook.

## Keeping copies

**Backup**:
A copy of the notebook in one file, saved by hand or kept by the app as an automatic backup.

**Restore**:
Bringing a backup into this phone, by merging or by replacing.

**Merge**:
A restore that adds what this phone lacks and asks about each conflict.
_Avoid_: Sync, import

**Replace**:
A restore that leaves this phone exactly like the backup.

**Conflict**:
Something this phone and the backup disagree on: an employee's details, the entries of a day, a deletion, or whether two employees with one name are the same.

**Deletion note**:
A record that something was deleted here, so a merge deletes it on the other phone too.

**Undo**:
Taking back one action and nothing that came after it.
