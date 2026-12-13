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
        public final String subMore;
        public final Map<String, String> employeeNames;
        public final List<EntryInput> entries;

        public SnapshotInput(double capHrs, String remindAt, String remindTitle, String subNone,
                             String subMany, String subMore, Map<String, String> employeeNames,
                             List<EntryInput> entries) {
            this.capHrs = capHrs;
            this.remindAt = remindAt;
            this.remindTitle = remindTitle;
            this.subNone = subNone;
            this.subMany = subMany;
            this.subMore = subMore;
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

        public EntryInput(String id, String empId, String date, String start, String end, boolean hasHours) {
            this.id = id;
            this.empId = empId;
            this.date = date;
            this.start = start;
            this.end = end;
            this.hasHours = hasHours;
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
        public final String name;
        public final String since;

        public OnClock(String name, String since) {
            this.name = name;
            this.since = since;
        }
    }

    public static final class Computation {
        public final List<Closure> closures;
        public final List<OnClock> onClock;
        /** Null = don't post a reminder; otherwise the marker string to compare/write. */
        public final String reminderMarker;

        public Computation(List<Closure> closures, List<OnClock> onClock, String reminderMarker) {
            this.closures = closures;
            this.onClock = onClock;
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
                e.has("hours") && !e.isNull("hours")
            ));
        }

        return new SnapshotInput(
            snap.optDouble("autoOutHrs", 0),
            snap.optString("remindAt", ""),
            snap.optString("remindTitle", ""),
            snap.optString("subNone", ""),
            snap.optString("subMany", ""),
            snap.optString("subMore", ""),
            names,
            entryList
        );
    }

    public static Computation compute(SnapshotInput in, LocalDateTime now) {
        List<Closure> closures = new ArrayList<>();
        List<OnClock> onClock = new ArrayList<>();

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
                if (in.capHrs > 0 && in.capHrs < MAX_CAP_HOURS && ageMin > in.capHrs * 60) {
                    String closureEnd = startDt.plusMinutes(Math.round(in.capHrs * 60)).format(HHMM);
                    closures.add(new Closure(e.id, closureEnd));
                } else if (ageMin <= LIVE_WINDOW_MINUTES) {
                    String name = in.employeeNames == null ? "?" : in.employeeNames.getOrDefault(e.empId, "?");
                    onClock.add(new OnClock(name, start));
                }
            }
        }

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
                    reminderMarker = at.toString();
                }
            }
        }

        return new Computation(closures, onClock, reminderMarker);
    }
}
