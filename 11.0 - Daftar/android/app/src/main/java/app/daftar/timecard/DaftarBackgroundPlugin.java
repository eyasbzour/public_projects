package app.daftar.timecard;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.PluginMethod;

import java.io.File;

/**
 * Takes what the widget and the reminder go by from the app (lib/background.ts), and keeps the
 * periodic check scheduled, so it goes on running across app updates.
 */
@CapacitorPlugin(name = "DaftarBackground")
public class DaftarBackgroundPlugin extends Plugin {
    @Override
    public void load() {
        super.load();
        try { CapWorker.enqueue(getContext()); } catch (Exception ignored) { /* a failed schedule must not crash bridge init */ }
    }

    /** Keeps the snapshot and draws the widget from it. Rejects when either could not be done. */
    @PluginMethod
    public void configure(PluginCall call) {
        try {
            CapWorker.write(new File(getContext().getFilesDir(), CapWorkerLogic.FILE_NATIVE_STATE), call.getString("snapshot"));
            CapWorker.check(getContext());
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not update the widget and reminders", e);
        }
    }
}
