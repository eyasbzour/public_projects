package app.daftar.timecard;

import org.json.JSONArray;
import org.json.JSONObject;

import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Pure decision logic for {@link CapWorker}: which open shifts are past the auto-close
 * cap, who is still on the clock, and whether a reminder is due. No Android imports;
 * {@link CapWorker} stays a thin adapter that reads/writes files and posts notifications.
 */
public final class CapWorkerLogic {
    public static final String FILE_NATIVE_STATE = "native-state.json";
    public static final String FILE_PENDING_CLOSURES = "pending-closures.json";
    public static final String FILE_WIDGET_STATE = "widget-state.json";
    public static final String FILE_WIDGET_OUTS = "widget-outs.json";
    public static final int LIVE_WINDOW_MINUTES = 1440;
    public static final int MAX_CAP_HOURS = 24;
    public static final int REMINDER_WINDOW_HOURS = 3;

    private static final DateTimeFormatter HHMM = DateTimeFormatter.ofPattern("HH:mm");

    private CapWorkerLogic() {
    }

    public static final class SnapshotInput {
        public final double capHrs;
        public final String remindAt;
        public final String remindTitle;
        public final String subNone;
        public final String subMany;
        /** The widget's button, and the one that takes it back. */
        public final String out;
        public final String undo;
        /** What the widget says when a tap could not be saved. */
        public final String failed;
        /** Half-day marks for 12-hour times; both empty on a 24-hour clock. */
        public final String am;
        public final String pm;
        public final Map<String, String> employeeNames;
        public final List<EntryInput> entries;

        public SnapshotInput(double capHrs, String remindAt, String remindTitle, String subNone,
                             String subMany, String out, String undo, String failed, String am, String pm,
                             Map<String, String> employeeNames,
                             List<EntryInput> entries) {
            this.capHrs = capHrs;
            this.remindAt = remindAt;
            this.remindTitle = remindTitle;
            this.subNone = subNone;
            this.subMany = subMany;
            this.out = out;
            this.undo = undo;
            this.failed = failed;
            this.am = am;
            this.pm = pm;
            this.employeeNames = employeeNames;
            this.entries = entries;
        }
    }

    public static final class EntryInput {
        public final String id;
        public final String empId;
        public final String date;
        public final String start;
        public final String end;
        public final boolean hasHours;
        /** An auto-close of this shift was undone: the cap leaves it alone. */
        public final boolean keepOpen;

        public EntryInput(String id, String empId, String date, String start, String end,
                          boolean hasHours, boolean keepOpen) {
            this.id = id;
            this.empId = empId;
            this.date = date;
            this.start = start;
            this.end = end;
            this.hasHours = hasHours;
            this.keepOpen = keepOpen;
        }
    }

    public static final class Closure {
        public final String id;
        public final String end;

        public Closure(String id, String end) {
            this.id = id;
            this.end = end;
        }
    }

    public static final class OnClock {
        public final String id;
        public final String empId;
        public final String name;
        public final String since;

        public OnClock(String id, String empId, String name, String since) {
            this.id = id;
            this.empId = empId;
            this.name = name;
            this.since = since;
        }
    }

    public static final class Computation {
        public final List<Closure> closures;
        public final List<OnClock> onClock;
        /** Who the reminder is about: on the clock since before its time, not clocked in after it. */
        public final List<String> reminderNames;
        /** Null = don't post a reminder; otherwise the marker string to compare/write. */
        public final String reminderMarker;

        public Computation(List<Closure> closures, List<OnClock> onClock, List<String> reminderNames, String reminderMarker) {
            this.closures = closures;
            this.onClock = onClock;
            this.reminderNames = reminderNames;
            this.reminderMarker = reminderMarker;
        }
    }

    /** Parses the native-state snapshot; null when there is no entries array (caller writes nothing). */
    public static SnapshotInput parse(JSONObject snap) {
        JSONArray entries = snap.optJSONArray("entries");
        if (entries == null) return null;

        Map<String, String> names = new HashMap<>();
        JSONArray employees = snap.optJSONArray("employees");
        if (employees != null) {
            for (int i = 0; i < employees.length(); i++) {
                JSONObject e = employees.optJSONObject(i);
                if (e != null) names.put(e.optString("id"), e.optString("name"));
            }
        }

        List<EntryInput> entryList = new ArrayList<>();
        for (int i = 0; i < entries.length(); i++) {
            JSONObject e = entries.optJSONObject(i);
            if (e == null) continue;
            entryList.add(new EntryInput(
                e.optString("id"),
                e.optString("empId"),
                e.optString("date"),
                e.optString("start", ""),
                e.optString("end", ""),
                e.has("hours") && !e.isNull("hours"),
                e.optBoolean("keepOpen", false)
            ));
        }

        return new SnapshotInput(
            snap.optDouble("autoOutHrs", 0),
            snap.optString("remindAt", ""),
            snap.optString("remindTitle", ""),
            snap.optString("subNone", ""),
            snap.optString("subMany", ""),
            snap.optString("out", ""),
            snap.optString("undo", ""),
            snap.optString("failed", ""),
            snap.optString("am", ""),
            snap.optString("pm", ""),
            names,
            entryList
        );
    }

    /** "HH:mm" as the app shows it: unchanged on a 24-hour clock, "8:05 PM" when there are half-day marks. */
    static String displayTime(LocalTime time, String am, String pm) {
        if (am == null || am.isEmpty()) return time.format(HHMM);
        int h = time.getHour();
        int m = time.getMinute();
        return (h % 12 == 0 ? 12 : h % 12) + ":" + (m < 10 ? "0" : "") + m + "\u00A0" + (h >= 12 ? pm : am);
    }

    public static Computation compute(SnapshotInput in, LocalDateTime now) {
        List<Closure> closures = new ArrayList<>();
        List<OnClock> onClock = new ArrayList<>();
        List<LocalDateTime> startedAt = new ArrayList<>(); // in step with onClock

        if (in.entries != null) {
            for (EntryInput e : in.entries) {
                if (e == null) continue;
                String start = e.start == null ? "" : e.start;
                String end = e.end == null ? "" : e.end;
                if (start.isEmpty() || !end.isEmpty() || e.hasHours) continue;
                LocalDateTime startDt;
                try {
                    startDt = LocalDate.parse(e.date).atTime(LocalTime.parse(start));
                } catch (Exception badEntry) {
                    continue;
                }
                long ageMin = Duration.between(startDt, now).toMinutes();
                if (ageMin < 0) continue;
                if (!e.keepOpen && in.capHrs > 0 && in.capHrs < MAX_CAP_HOURS && ageMin > in.capHrs * 60) {
                    String closureEnd = startDt.plusMinutes(Math.round(in.capHrs * 60)).format(HHMM);
                    closures.add(new Closure(e.id, closureEnd));
                } else if (ageMin <= LIVE_WINDOW_MINUTES) {
                    String name = in.employeeNames == null ? "?" : in.employeeNames.getOrDefault(e.empId, "?");
                    onClock.add(new OnClock(e.id, e.empId, name, displayTime(startDt.toLocalTime(), in.am, in.pm)));
                    startedAt.add(startDt);
                }
            }
        }

        List<String> reminderNames = new ArrayList<>();
        String reminderMarker = null;
        String remindAt = in.remindAt == null ? "" : in.remindAt;
        if (!remindAt.isEmpty() && !onClock.isEmpty()) {
            LocalDateTime at;
            try {
                at = LocalDateTime.of(now.toLocalDate(), LocalTime.parse(remindAt));
            } catch (Exception badTime) {
                at = null;
            }
            if (at != null) {
                if (now.isBefore(at)) at = at.minusDays(1); // a late-evening reminder's window runs past midnight
                if (!now.isAfter(at.plusHours(REMINDER_WINDOW_HOURS))) {
                    for (int i = 0; i < onClock.size(); i++) {
                        if (!startedAt.get(i).isAfter(at)) reminderNames.add(onClock.get(i).name);
                    }
                    if (!reminderNames.isEmpty()) reminderMarker = at.toString();
                }
            }
        }

        return new Computation(closures, onClock, reminderNames, reminderMarker);
    }
}
