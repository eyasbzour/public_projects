package app.daftar.timecard;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Periodic background check, about every quarter hour and whenever the app last configured it.
 * Reads the snapshot the app leaves in its files (native-state.json), closes any shift past the
 * auto-close cap into pending-closures.json for the app to merge on its next open, refreshes
 * the widget's snapshot, and posts the still-on-the-clock reminder once in its evening window.
 * Everything here is a nudge or bookkeeping: failures are swallowed, never retried in loops.
 */
public class CapWorker extends Worker {
    private static final String CHANNEL = "daftar-reminders";
    private static final int NOTIF_ID = 7719;
    private static final DateTimeFormatter HHMM = DateTimeFormatter.ofPattern("HH:mm");

    public CapWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    static void enqueue(Context context) {
        PeriodicWorkRequest periodic = new PeriodicWorkRequest.Builder(CapWorker.class, 15, TimeUnit.MINUTES).build();
        WorkManager.getInstance(context).enqueueUniquePeriodicWork("daftar-cap-check", ExistingPeriodicWorkPolicy.KEEP, periodic);
        OneTimeWorkRequest once = new OneTimeWorkRequest.Builder(CapWorker.class).build();
        WorkManager.getInstance(context).enqueueUniqueWork("daftar-cap-check-once", ExistingWorkPolicy.REPLACE, once);
    }

    @NonNull
    @Override
    public Result doWork() {
        try {
            runChecks();
        } catch (Exception ignored) {
            // A damaged snapshot or a missing file must never loop retries.
        }
        return Result.success();
    }

    private void runChecks() throws Exception {
        Context context = getApplicationContext();
        File snapFile = new File(context.getFilesDir(), "native-state.json");
        if (!snapFile.exists()) return;
        JSONObject snap = new JSONObject(readText(snapFile));
        double capHrs = snap.optDouble("autoOutHrs", 0);
        String remindAt = snap.optString("remindAt", "");
        String remindTitle = snap.optString("remindTitle", "");
        JSONArray entries = snap.optJSONArray("entries");
        if (entries == null) return;

        Map<String, String> names = new HashMap<>();
        JSONArray employees = snap.optJSONArray("employees");
        if (employees != null) {
            for (int i = 0; i < employees.length(); i++) {
                JSONObject e = employees.optJSONObject(i);
                if (e != null) names.put(e.optString("id"), e.optString("name"));
            }
        }

        LocalDateTime now = LocalDateTime.now();
        JSONArray closures = new JSONArray();
        List<String> openNames = new ArrayList<>();
        List<String> openSince = new ArrayList<>();

        for (int i = 0; i < entries.length(); i++) {
            JSONObject e = entries.optJSONObject(i);
            if (e == null) continue;
            String start = e.optString("start", "");
            boolean hasHours = e.has("hours") && !e.isNull("hours");
            if (start.isEmpty() || !e.optString("end", "").isEmpty() || hasHours) continue;
            LocalDateTime startDt;
            try {
                startDt = LocalDate.parse(e.optString("date")).atTime(LocalTime.parse(start));
            } catch (Exception badEntry) {
                continue;
            }
            long ageMin = Duration.between(startDt, now).toMinutes();
            if (ageMin < 0) continue;
            if (capHrs > 0 && capHrs < 24 && ageMin > capHrs * 60) {
                String end = startDt.plusMinutes(Math.round(capHrs * 60)).format(HHMM);
                closures.put(new JSONObject().put("id", e.optString("id")).put("end", end));
            } else if (ageMin <= 1440) {
                openNames.add(names.getOrDefault(e.optString("empId"), "?"));
                openSince.add(start);
            }
        }

        if (closures.length() > 0) {
            JSONObject pending = new JSONObject().put("closures", closures);
            writeText(new File(context.getFilesDir(), "pending-closures.json"), pending.toString());
        }

        JSONObject widget = new JSONObject().put("updatedAt", Instant.now().toString());
        JSONArray onClock = new JSONArray();
        for (int i = 0; i < openNames.size(); i++) {
            onClock.put(new JSONObject().put("name", openNames.get(i)).put("since", openSince.get(i)));
        }
        widget.put("onClock", onClock);
        writeText(new File(context.getFilesDir(), "widget-state.json"), widget.toString());
        DaftarWidgetProvider.Companion.updateAll(context);

        maybeRemind(context, remindAt, remindTitle, openNames, now);
    }

    private void maybeRemind(Context context, String remindAt, String remindTitle, List<String> openNames, LocalDateTime now) throws Exception {
        if (remindAt.isEmpty() || openNames.isEmpty()) return;
        LocalDateTime at;
        try {
            at = LocalDateTime.of(now.toLocalDate(), LocalTime.parse(remindAt));
        } catch (Exception badTime) {
            return;
        }
        if (now.isBefore(at)) at = at.minusDays(1); // a late-evening reminder's window runs past midnight
        if (now.isAfter(at.plusHours(3))) return;

        File marker = new File(context.getFilesDir(), "remind-marker.txt");
        String posted = marker.exists() ? readText(marker).trim() : "";
        if (posted.equals(at.toString()) || posted.equals(at.toLocalDate().toString())) return;

        NotificationManagerCompat nm = NotificationManagerCompat.from(context);
        if (!nm.areNotificationsEnabled()) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager sys = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (sys != null) {
                sys.createNotificationChannel(new NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_DEFAULT));
            }
        }

        String shown = String.join(", ", openNames.subList(0, Math.min(3, openNames.size())));
        if (openNames.size() > 3) shown += " +" + (openNames.size() - 3);
        Intent open = new Intent(context, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(
            context, NOTIF_ID, open,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_daftar)
            .setContentTitle(remindTitle.isEmpty() ? "Still on the clock" : remindTitle)
            .setContentText(shown)
            .setContentIntent(pi)
            .setAutoCancel(true)
            .setColor(0xFF1D6B43);
        nm.notify(NOTIF_ID, builder.build());
        writeText(marker, at.toString());
    }

    private static String readText(File file) throws Exception {
        StringBuilder sb = new StringBuilder();
        try (BufferedReader reader = new BufferedReader(new InputStreamReader(new FileInputStream(file), StandardCharsets.UTF_8))) {
            char[] buf = new char[4096];
            int n;
            while ((n = reader.read(buf)) >= 0) sb.append(buf, 0, n);
        }
        return sb.toString();
    }

    private static void writeText(File file, String text) throws Exception {
        try (OutputStreamWriter writer = new OutputStreamWriter(new java.io.FileOutputStream(file), StandardCharsets.UTF_8)) {
            writer.write(text);
        }
    }
}
