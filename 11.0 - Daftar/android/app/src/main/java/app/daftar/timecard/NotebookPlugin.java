package app.daftar.timecard;

import android.system.Os;
import android.system.OsConstants;
import android.webkit.JavascriptInterface;
import com.getcapacitor.Plugin;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileDescriptor;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * The notebook's own file. The WebView's storage does not wait for a save to reach the disk, so a
 * power cut could take the last saves, and leave a hole that swallowed later ones too. lib/store.ts
 * calls read() and write() directly, as window.DaftarNotebook: it needs the notebook before the
 * first screen, sooner than an ordinary plugin call could answer.
 */
@CapacitorPlugin(name = "Notebook")
public class NotebookPlugin extends Plugin {

    private static final String NAME = "notebook.json";

    @Override
    public void load() {
        super.load();
        getBridge().getWebView().addJavascriptInterface(this, "DaftarNotebook"); // plugins load before the page does
    }

    /** The saved notebook, "" when there is none yet, or "unreadable", which the page takes for a damaged one. */
    @JavascriptInterface
    public synchronized String read() {
        File file = new File(getContext().getFilesDir(), NAME);
        if (!file.exists()) return "";
        try (InputStream in = new FileInputStream(file)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[65536];
            for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
            return out.toString("UTF-8");
        } catch (Exception e) {
            return "unreadable";
        }
    }

    /** Replaces the notebook. False when it could not, and then the last one is still there. */
    @JavascriptInterface
    public synchronized boolean write(String text) {
        return replace(new File(getContext().getFilesDir(), NAME), text);
    }

    /**
     * Writes a file and returns once it is on the disk. The text goes beside the old file, which
     * the rename then replaces in one step, so there is always a whole one to read.
     */
    static boolean replace(File file, String text) {
        File dir = file.getParentFile();
        File fresh = new File(dir, file.getName() + ".tmp");
        try {
            try (FileOutputStream out = new FileOutputStream(fresh)) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
                out.getFD().sync();
            }
            Os.rename(fresh.getPath(), file.getPath());
            // the rename itself is only on the disk once the folder is
            FileDescriptor folder = Os.open(dir.getPath(), OsConstants.O_RDONLY, 0);
            try {
                Os.fsync(folder);
            } finally {
                Os.close(folder);
            }
            return true;
        } catch (Exception e) {
            fresh.delete(); // half a file would only take up room
            return false;
        }
    }
}
