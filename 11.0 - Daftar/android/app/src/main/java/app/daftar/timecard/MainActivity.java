package app.daftar.timecard;

import android.os.Bundle;
import android.webkit.WebView;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.splashscreen.SplashScreenViewProvider;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    /** The splash goes after this long even if the page has not drawn, so it can never get stuck. */
    private static final long SPLASH_LIMIT_MS = 5000;

    private boolean pageDrawn = false;
    private SplashScreenViewProvider splash;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // The background cap/reminder worker, driven from lib/background.ts on the web side.
        registerPlugin(DaftarBackgroundPlugin.class);
        // Leave the splash on top until the page under it has drawn, or a blank white screen shows in
        // between. (setKeepOnScreenCondition would not do: it stops the page from drawing meanwhile.)
        SplashScreen.installSplashScreen(this).setOnExitAnimationListener((view) -> {
            splash = view;
            if (pageDrawn) removeSplash();
        });
        bridgeBuilder.addWebViewListener(
            new WebViewListener() {
                @Override
                public void onPageLoaded(WebView view) {
                    // answers once the app has put its content in the page; then wait for it to be drawn
                    view.evaluateJavascript("0", (answer) ->
                        view.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                            @Override
                            public void onComplete(long requestId) {
                                // ready for the next frame: go once that one is out
                                view.postOnAnimation(() -> view.postOnAnimation(() -> removeSplash()));
                            }
                        })
                    );
                }
            }
        );
        super.onCreate(savedInstanceState);
        getBridge().getWebView().postDelayed(this::removeSplash, SPLASH_LIMIT_MS);
        // The page stays inside the status and navigation bars, which the theme asks for.
        // Drawing under them needs safe-area numbers that some phones and old WebViews do not
        // report, and the tab bar then ends up behind the back/home/menu buttons.
        // The WebView ignores the phone's font size setting; follow it like a native app would.
        // Changing that setting recreates the activity, so this runs again with the new scale.
        float fontScale = getResources().getConfiguration().fontScale;
        getBridge().getWebView().getSettings().setTextZoom(Math.round(fontScale * 100));
    }

    private void removeSplash() {
        pageDrawn = true;
        if (splash != null) splash.remove();
        splash = null;
    }
}
