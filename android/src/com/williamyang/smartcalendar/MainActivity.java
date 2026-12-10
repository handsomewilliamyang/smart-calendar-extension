package com.williamyang.smartcalendar;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

public class MainActivity extends Activity {
    public static final String EXTRA_DATE = "extra_date";
    public static final String EXTRA_ACTION = "extra_action";

    private static final String APP_HOST = "handsomewilliamyang.github.io";
    private static final String APP_BASE_URL = "https://handsomewilliamyang.github.io/smart-calendar-extension/";

    private FrameLayout rootContainer;
    private WebView webView;
    private boolean pageLoaded = false;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        rootContainer = new FrameLayout(this);
        rootContainer.setBackgroundColor(Color.parseColor("#151618"));

        // 確保在 Android 15+ Edge-to-Edge 下不與狀態列 / 導覽列重疊
        rootContainer.setOnApplyWindowInsetsListener((v, insets) -> {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.ime()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else {
                @SuppressWarnings("deprecation")
                int top = insets.getSystemWindowInsetTop();
                @SuppressWarnings("deprecation")
                int bottom = insets.getSystemWindowInsetBottom();
                @SuppressWarnings("deprecation")
                int left = insets.getSystemWindowInsetLeft();
                @SuppressWarnings("deprecation")
                int right = insets.getSystemWindowInsetRight();
                v.setPadding(left, top, right, bottom);
            }
            return insets;
        });

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
        ));
        rootContainer.addView(webView);
        setContentView(rootContainer);

        // 套用上次儲存的主題顏色至狀態列
        JSONObject savedSettings = StorageHelper.getJsonObject(this, StorageHelper.KEY_SETTINGS);
        applySystemBarTheme(savedSettings.optString("theme", "dark"));

        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setDatabaseEnabled(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        ws.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        ws.setSupportMultipleWindows(false);

        webView.addJavascriptInterface(new AndroidBridge(), "AndroidBridge");
        webView.setWebChromeClient(new WebChromeClient());
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String host = uri.getHost();
                if (host != null && host.equalsIgnoreCase(APP_HOST)) {
                    return false;
                }
                openExternalUri(uri);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                pageLoaded = true;
            }
        });

        webView.loadUrl(buildLaunchUrl(getIntent()));
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (intent == null) return;

        String date = intent.getStringExtra(EXTRA_DATE);
        String action = intent.getStringExtra(EXTRA_ACTION);

        if (pageLoaded && webView != null) {
            if (date != null && date.matches("\\d{4}-\\d{2}-\\d{2}")) {
                webView.evaluateJavascript(
                        "window.smartCalSelectDate && window.smartCalSelectDate('" + date + "');",
                        null
                );
            }
            if ("add".equals(action)) {
                webView.evaluateJavascript(
                        "window.smartCalOpenAdd && window.smartCalOpenAdd('event');",
                        null
                );
            }
        } else if (webView != null) {
            webView.loadUrl(buildLaunchUrl(intent));
        }
    }

    @Override
    protected void onPause() {
        super.onPause();
        // 離開 App 回到桌面時確保小工具立即反映最新變更
        SmartCalendarWidgetProvider.requestLocalUpdate(this);
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    private String buildLaunchUrl(Intent intent) {
        StringBuilder sb = new StringBuilder(APP_BASE_URL);
        sb.append("?t=").append(System.currentTimeMillis());
        if (intent != null) {
            String date = intent.getStringExtra(EXTRA_DATE);
            if (date != null && date.matches("\\d{4}-\\d{2}-\\d{2}")) {
                sb.append("&date=").append(date);
            }
            String action = intent.getStringExtra(EXTRA_ACTION);
            if ("add".equals(action)) {
                sb.append("&action=add");
            }
        }
        return sb.toString();
    }

    private void openExternalUri(Uri uri) {
        try {
            Intent viewIntent = new Intent(Intent.ACTION_VIEW, uri);
            viewIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            startActivity(viewIntent);
        } catch (Exception ignored) {
        }
    }

    private void applySystemBarTheme(String theme) {
        boolean isLight = "light".equalsIgnoreCase(theme);
        int bgColor = Color.parseColor(isLight ? "#FAF9F6" : "#151618");

        runOnUiThread(() -> {
            if (rootContainer != null) {
                rootContainer.setBackgroundColor(bgColor);
            }
            Window window = getWindow();
            if (window == null) return;
            window.setStatusBarColor(bgColor);
            window.setNavigationBarColor(bgColor);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowInsetsController ctrl = window.getInsetsController();
                if (ctrl != null) {
                    int flags = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                            | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    ctrl.setSystemBarsAppearance(isLight ? flags : 0, flags);
                }
            } else {
                @SuppressWarnings("deprecation")
                int vis = window.getDecorView().getSystemUiVisibility();
                @SuppressWarnings("deprecation")
                int lightFlag = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (isLight) {
                    vis |= lightFlag;
                } else {
                    vis &= ~lightFlag;
                }
                @SuppressWarnings("deprecation")
                int finalVis = vis;
                window.getDecorView().setSystemUiVisibility(finalVis);
            }
        });
    }

    private final class AndroidBridge {
        @JavascriptInterface
        public String storageGet(String key) {
            return StorageHelper.getRaw(MainActivity.this, key);
        }

        @JavascriptInterface
        public void storageSet(String key, String jsonValue) {
            StorageHelper.setRaw(MainActivity.this, key, jsonValue);
            if (StorageHelper.KEY_CACHE.equals(key)
                    || StorageHelper.KEY_SETTINGS.equals(key)
                    || StorageHelper.KEY_WEATHER.equals(key)) {
                SmartCalendarWidgetProvider.requestLocalUpdate(MainActivity.this);
            }
        }

        @JavascriptInterface
        public void setTheme(String theme) {
            applySystemBarTheme(theme);
        }

        @JavascriptInterface
        public void openExternalUrl(String url) {
            if (url == null || url.trim().isEmpty()) return;
            openExternalUri(Uri.parse(url.trim()));
        }
    }
}
