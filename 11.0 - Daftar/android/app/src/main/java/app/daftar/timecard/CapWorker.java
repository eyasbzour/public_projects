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
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/**
 * Periodic background check, about every quarter hour and whenever the app last configured it.
 * Reads the snapshot the app leaves in its files (native-state.json), closes any shift past the
 * auto-close cap into pending-closures.json for the app to merge on its next open, refreshes
 * the widget's snapshot, and posts the still-on-the-clock reminder once in its evening window.
 * Everything here is a nudge or bookkeeping: failures are swallowed, never retried in loops.
 * The decisions live in {@link CapWorkerLogic}; this class only does file and notification I/O.
 */
public class CapWorker extends Worker {
    private static final String CHANNEL = "daftar-reminders";
    private static final int NOTIF_ID = 7719;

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
        File snapFile = new File(context.getFilesDir(), CapWorkerLogic.FILE_NATIVE_STATE);
        if (!snapFile.exists()) return;
        JSONObject snap = new JSONObject(readText(snapFile));
        CapWorkerLogic.SnapshotInput input = CapWorkerLogic.parse(snap);
        if (input == null) return;
        // clocked out on the widget, and only waiting for the app to write it down
        Set<String> outs = WidgetOuts.read(context).keySet();
        input.entries.removeIf(e -> outs.contains(e.id));

        LocalDateTime now = LocalDateTime.now();
        CapWorkerLogic.Computation computation = CapWorkerLogic.compute(input, now);

        if (!computation.closures.isEmpty()) {
            JSONArray closures = new JSONArray();
            for (CapWorkerLogic.Closure closure : computation.closures) {
                closures.put(new JSONObject().put("id", closure.id).put("end", closure.end));
            }
            JSONObject pending = new JSONObject().put("closures", closures);
            writeText(new File(context.getFilesDir(), CapWorkerLogic.FILE_PENDING_CLOSURES), pending.toString());
        }

        JSONObject widget = new JSONObject()
            .put("updatedAt", Instant.now().toString())
            // Patterns ({n} unsubstituted); written even when empty, the provider falls back to English.
            .put("subNone", input.subNone)
            .put("subMany", input.subMany)
            .put("out", input.out)
            .put("undo", input.undo)
            .put("failed", input.failed)
            .put("am", input.am)
            .put("pm", input.pm);
        JSONArray onClock = new JSONArray();
        for (CapWorkerLogic.OnClock entry : computation.onClock) {
            onClock.put(new JSONObject().put("id", entry.id).put("empId", entry.empId).put("name", entry.name).put("since", entry.since));
        }
        widget.put("onClock", onClock);
        writeText(new File(context.getFilesDir(), CapWorkerLogic.FILE_WIDGET_STATE), widget.toString());
        DaftarWidgetProvider.Companion.updateAll(context);

        if (computation.reminderMarker != null) {
            maybeRemind(context, input.remindTitle, computation.reminderNames, computation.reminderMarker);
        }
    }

    private void maybeRemind(Context context, String remindTitle, List<String> names, String reminderMarker) throws Exception {
        File marker = new File(context.getFilesDir(), "remind-marker.txt");
        String posted = marker.exists() ? readText(marker).trim() : "";
        String markerDate = LocalDateTime.parse(reminderMarker).toLocalDate().toString();
        if (posted.equals(reminderMarker) || posted.equals(markerDate)) return;

        NotificationManagerCompat nm = NotificationManagerCompat.from(context);
        if (!nm.areNotificationsEnabled()) return;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager sys = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (sys != null) {
                sys.createNotificationChannel(new NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_DEFAULT));
            }
        }

        String shown = String.join(", ", names.subList(0, Math.min(3, names.size())));
        if (names.size() > 3) shown += " +" + (names.size() - 3);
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
        writeText(marker, reminderMarker);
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
