package app.daftar.timecard;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.PluginMethod;

/**
 * Keeps the periodic background check scheduled. Called from the web side whenever open
 * shifts or the reminder settings change; also enqueued when the plugin loads, so a
 * worker configured once keeps running across app updates.
 */
@CapacitorPlugin(name = "DaftarBackground")
public class DaftarBackgroundPlugin extends Plugin {
    @Override
    public void load() {
        super.load();
        try { CapWorker.enqueue(getContext()); } catch (Exception ignored) { /* a failed schedule must not crash bridge init */ }
    }

    @PluginMethod
    public void configure(PluginCall call) {
        try { CapWorker.enqueue(getContext()); } catch (Exception ignored) { /* the on-open checks still apply */ }
        call.resolve();
    }
}
