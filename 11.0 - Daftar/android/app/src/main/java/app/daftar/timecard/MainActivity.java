package app.daftar.timecard;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // The background cap/reminder worker, driven from lib/background.ts on the web side.
        registerPlugin(DaftarBackgroundPlugin.class);
        super.onCreate(savedInstanceState);
        // The page stays inside the status and navigation bars, which the theme asks for.
        // Drawing under them needs safe-area numbers that some phones and old WebViews do not
        // report, and the tab bar then ends up behind the back/home/menu buttons.
        // The WebView ignores the phone's font size setting; follow it like a native app would.
        // Changing that setting recreates the activity, so this runs again with the new scale.
        float fontScale = getResources().getConfiguration().fontScale;
        getBridge().getWebView().getSettings().setTextZoom(Math.round(fontScale * 100));
    }
}
