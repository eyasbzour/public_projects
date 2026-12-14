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
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/**
 * The check behind the widget and the still-on-the-clock reminder. It reads the snapshot the app
 * handed over (native-state.json), writes what the widget shows, and posts the reminder once in its
 * evening window. It runs when the app hands one over ({@link DaftarBackgroundPlugin}) and about
 * every quarter hour, whether the app is open or not. It never writes the notebook: a shift past the
 * auto-close cap only leaves the widget here, and the app closes it on its next open.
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
    }

    @NonNull
    @Override
    public Result doWork() {
        try {
            check(getApplicationContext());
        } catch (Exception ignored) {
            // Never retried in a loop. The app runs the same check when it opens, and says what fails then.
        }
        return Result.success();
    }

    /** Runs the check now. Throws when there was something to do and a file could not be read or written. */
    static synchronized void check(Context context) throws Exception {
        File snapFile = new File(context.getFilesDir(), CapWorkerLogic.FILE_NATIVE_STATE);
        if (!snapFile.exists()) return;
        CapWorkerLogic.SnapshotInput input = CapWorkerLogic.parse(new JSONObject(readText(snapFile)));
        if (input == null) return;
        // clocked out on the widget, and only waiting for the app to write it down
        Set<String> outs = WidgetOuts.read(context).keySet();
        input.entries.removeIf(e -> outs.contains(e.id));

        LocalDateTime now = LocalDateTime.now();
        CapWorkerLogic.Computation computation = CapWorkerLogic.compute(input, now);

        if (computation.reminderMarker != null) {
            maybeRemind(context, input.remindTitle, computation.reminderNames, computation.reminderMarker);
        }

        JSONArray onClock = new JSONArray();
        for (CapWorkerLogic.OnClock entry : computation.onClock) {
            onClock.put(new JSONObject().put("id", entry.id).put("empId", entry.empId).put("name", entry.name).put("since", entry.since));
        }
        JSONObject widget = input.words.put("onClock", onClock);
        write(new File(context.getFilesDir(), CapWorkerLogic.FILE_WIDGET_STATE), widget.toString());
        DaftarWidgetProvider.Companion.updateAll(context);
    }

    private static void maybeRemind(Context context, String remindTitle, List<String> names, String reminderMarker) throws Exception {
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
        write(marker, reminderMarker);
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

    static void write(File file, String text) throws IOException {
        if (!NotebookPlugin.replace(file, text)) throw new IOException("Could not write " + file.getName());
    }
}
