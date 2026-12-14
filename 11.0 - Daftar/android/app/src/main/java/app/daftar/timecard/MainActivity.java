package app.daftar.timecard;

import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.view.animation.PathInterpolator;
import android.webkit.WebView;
import android.window.SplashScreenView;
import androidx.core.splashscreen.SplashScreen;
import androidx.core.splashscreen.SplashScreenViewProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.WebViewListener;

public class MainActivity extends BridgeActivity {

    /** The splash goes after this long even if the page has not drawn, so it can never get stuck. */
    private static final long SPLASH_LIMIT_MS = 5000;

    private boolean pageDrawn = false;
    /** The very first start, when the page has its Opening up (components/Wordmark.tsx). */
    private boolean opening = false;
    private SplashScreenViewProvider splash;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // The background cap/reminder worker, driven from lib/background.ts on the web side.
        registerPlugin(DaftarBackgroundPlugin.class);
        // The notebook's file on the phone, for lib/store.ts.
        registerPlugin(NotebookPlugin.class);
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
                    view.evaluateJavascript("!!document.querySelector('.opening')", (answer) -> {
                        opening = "true".equals(answer);
                        view.postVisualStateCallback(0, new WebView.VisualStateCallback() {
                            @Override
                            public void onComplete(long requestId) {
                                // ready for the next frame: go once that one is out
                                view.postOnAnimation(() -> view.postOnAnimation(() -> removeSplash()));
                            }
                        });
                    });
                }
            }
        );
        super.onCreate(savedInstanceState);
        keepSplashOverBars();
        // after Capacitor, which has just queued the page's dark icons: white ones for as long as they are on green
        new Handler(Looper.getMainLooper()).post(() -> { if (!pageDrawn) setBarIcons(true); });
        getBridge().getWebView().postDelayed(this::removeSplash, SPLASH_LIMIT_MS);
        // The page stays inside the status and navigation bars, which the theme asks for.
        // Drawing under them needs safe-area numbers that some phones and old WebViews do not
        // report, and the tab bar then ends up behind the back/home/menu buttons.
        // The WebView ignores the phone's font size setting; follow it like a native app would.
        // Changing that setting recreates the activity, so this runs again with the new scale.
        float fontScale = getResources().getConfiguration().fontScale;
        getBridge().getWebView().getSettings().setTextZoom(Math.round(fontScale * 100));
    }

    /**
     * Capacitor keeps the page between the system bars by padding the window, which squeezes the
     * splash in there too, with a strip above and below. Stretches it back over the bars before each
     * frame: the system puts the splash in the window, and draws it, before it tells the listener above.
     */
    private void keepSplashOverBars() {
        ViewGroup window = (ViewGroup) getWindow().getDecorView();
        window.setClipToPadding(false);
        window.getViewTreeObserver().addOnPreDrawListener(new ViewTreeObserver.OnPreDrawListener() {
            @Override
            public boolean onPreDraw() {
                if (pageDrawn && splash == null) { // gone, or swinging open and already in place
                    window.getViewTreeObserver().removeOnPreDrawListener(this);
                    return true;
                }
                for (int i = 0; i < window.getChildCount(); i++) {
                    View view = window.getChildAt(i);
                    boolean isSplash = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                        ? view instanceof SplashScreenView
                        : splash != null && view == splash.getView();
                    if (!isSplash) continue;
                    ViewGroup.MarginLayoutParams at = (ViewGroup.MarginLayoutParams) view.getLayoutParams();
                    int left = -window.getPaddingLeft(), top = -window.getPaddingTop();
                    int right = -window.getPaddingRight(), bottom = -window.getPaddingBottom();
                    if (at.leftMargin == left && at.topMargin == top && at.rightMargin == right && at.bottomMargin == bottom) continue;
                    at.setMargins(left, top, right, bottom);
                    view.setLayoutParams(at);
                    return false; // not this frame: lay it out first
                }
                return true;
            }
        });
    }

    private void removeSplash() {
        pageDrawn = true;
        // the pencil waits for this, so it starts on an open page
        if (opening) getBridge().getWebView().evaluateJavascript("window.dispatchEvent(new Event('coveropen'))", null);
        if (splash == null) return;
        SplashScreenViewProvider cover = splash;
        splash = null;
        if (opening) {
            openCover(cover);
        } else {
            cover.remove();
            setBarIcons(false);
        }
    }

    /** The clock, battery and buttons: white on the green splash, or as the page's theme needs. */
    private void setBarIcons(boolean onSplash) {
        int night = getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        boolean dark = !onSplash && night != Configuration.UI_MODE_NIGHT_YES;
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(dark);
        bars.setAppearanceLightNavigationBars(dark);
    }

    /**
     * The first start: the splash is the notebook's cover and swings open on the page, from the right
     * as an Arabic notebook does. The splash itself, because it also covers the system bars, which a
     * copy of it in the page could not. The web version, with no splash, draws its own (.opening-cover).
     */
    private void openCover(SplashScreenViewProvider cover) {
        View view = cover.getView();
        view.setPivotX(view.getWidth());
        view.setPivotY(view.getHeight() / 2f);
        // four screens away, so the cover swings aside rather than at the eye; the unit is 1/72 inch of pixels
        view.setCameraDistance(4f * view.getWidth() * getResources().getDisplayMetrics().densityDpi / 72);
        view.animate()
            .rotationY(90)
            .setDuration(760)
            .setInterpolator(new PathInterpolator(0.77f, 0f, 0.175f, 1f))
            .withLayer()
            .withEndAction(() -> {
                cover.remove();
                setBarIcons(false);
            });
        view.postDelayed(() -> setBarIcons(false), 380); // halfway, when most of the page shows
    }
}
