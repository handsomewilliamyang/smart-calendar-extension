package com.williamyang.smartcalendar;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class SmartCalendarWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_WIDGET_REFRESH = "com.williamyang.smartcalendar.ACTION_WIDGET_REFRESH";
    public static final String ACTION_WIDGET_LOCAL_UPDATE = "com.williamyang.smartcalendar.ACTION_WIDGET_LOCAL_UPDATE";

    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();
    private static final String[] WEEKDAYS_ZH = {"日", "一", "二", "三", "四", "五", "六"};

    private static final int[] DAY_COL_IDS = {
            R.id.dayCol0, R.id.dayCol1, R.id.dayCol2, R.id.dayCol3, R.id.dayCol4, R.id.dayCol5, R.id.dayCol6
    };
    private static final int[] DAY_DOW_IDS = {
            R.id.dayDow0, R.id.dayDow1, R.id.dayDow2, R.id.dayDow3, R.id.dayDow4, R.id.dayDow5, R.id.dayDow6
    };
    private static final int[] DAY_NUM_IDS = {
            R.id.dayNum0, R.id.dayNum1, R.id.dayNum2, R.id.dayNum3, R.id.dayNum4, R.id.dayNum5, R.id.dayNum6
    };
    private static final int[] DAY_DOT_IDS = {
            R.id.dayDot0, R.id.dayDot1, R.id.dayDot2, R.id.dayDot3, R.id.dayDot4, R.id.dayDot5, R.id.dayDot6
    };

    static final class WidgetTheme {
        final boolean isLight;
        final int bgRes;
        final int cardRes;
        final int pillRes;
        final int badgeBgRes;
        final int primaryText;
        final int secondaryText;
        final int weekendText;
        final int pillText;

        WidgetTheme(boolean isLight, int bgRes, int cardRes, int pillRes, int badgeBgRes,
                    int primaryText, int secondaryText, int weekendText, int pillText) {
            this.isLight = isLight;
            this.bgRes = bgRes;
            this.cardRes = cardRes;
            this.pillRes = pillRes;
            this.badgeBgRes = badgeBgRes;
            this.primaryText = primaryText;
            this.secondaryText = secondaryText;
            this.weekendText = weekendText;
            this.pillText = pillText;
        }
    }

    static WidgetTheme resolveWidgetTheme(JSONObject settings) {
        String style = settings != null ? settings.optString("widgetStyle", "glass-dark") : "glass-dark";
        if ("glass-light".equals(style)) {
            return new WidgetTheme(
                    true,
                    R.drawable.widget_bg_glass_light,
                    R.drawable.widget_card_glass_light,
                    R.drawable.widget_pill_glass_light,
                    R.drawable.widget_badge_light,
                    Color.parseColor("#0F172A"),
                    Color.parseColor("#334155"),
                    Color.parseColor("#D97706"),
                    Color.parseColor("#0F172A")
            );
        }
        if ("solid-light".equals(style)) {
            return new WidgetTheme(
                    true,
                    R.drawable.widget_bg_solid_light,
                    R.drawable.widget_card_solid_light,
                    R.drawable.widget_pill_solid_light,
                    R.drawable.widget_badge_light,
                    Color.parseColor("#1C1917"),
                    Color.parseColor("#57534E"),
                    Color.parseColor("#D97706"),
                    Color.parseColor("#1C1917")
            );
        }
        if ("solid-dark".equals(style)) {
            return new WidgetTheme(
                    false,
                    R.drawable.widget_bg,
                    R.drawable.widget_card_bg,
                    R.drawable.widget_pill_bg,
                    R.drawable.widget_badge_bg,
                    Color.parseColor("#F4F6FA"),
                    Color.parseColor("#9AA4B2"),
                    Color.parseColor("#F59E0B"),
                    Color.parseColor("#E5E9F0")
            );
        }
        // 預設：暗色毛玻璃 (glass-dark)
        return new WidgetTheme(
                false,
                R.drawable.widget_bg_glass_dark,
                R.drawable.widget_card_glass_dark,
                R.drawable.widget_pill_glass_dark,
                R.drawable.widget_badge_bg,
                Color.parseColor("#F8FAFC"),
                Color.parseColor("#D8E0EC"),
                Color.parseColor("#FBBF24"),
                Color.parseColor("#F8FAFC")
        );
    }

    public static void requestLocalUpdate(Context ctx) {
        Context appCtx = ctx.getApplicationContext();
        AppWidgetManager mgr = AppWidgetManager.getInstance(appCtx);
        ComponentName cn = new ComponentName(appCtx, SmartCalendarWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        if (ids == null || ids.length == 0) return;

        for (int id : ids) {
            updateSingleWidget(appCtx, mgr, id, false);
        }
        mgr.notifyAppWidgetViewDataChanged(ids, R.id.widgetAgendaList);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            updateSingleWidget(context, appWidgetManager, id, false);
        }
        appWidgetManager.notifyAppWidgetViewDataChanged(appWidgetIds, R.id.widgetAgendaList);

        PendingResult pendingResult = goAsync();
        Context appCtx = context.getApplicationContext();
        EXECUTOR.execute(() -> {
            try {
                DataSyncHelper.syncAll(appCtx);
                AppWidgetManager mgr = AppWidgetManager.getInstance(appCtx);
                for (int id : appWidgetIds) {
                    updateSingleWidget(appCtx, mgr, id, false);
                }
                mgr.notifyAppWidgetViewDataChanged(appWidgetIds, R.id.widgetAgendaList);
            } finally {
                pendingResult.finish();
            }
        });
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null || intent.getAction() == null) return;

        String action = intent.getAction();
        Context appCtx = context.getApplicationContext();
        AppWidgetManager mgr = AppWidgetManager.getInstance(appCtx);
        ComponentName cn = new ComponentName(appCtx, SmartCalendarWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        if (ids == null || ids.length == 0) return;

        if (ACTION_WIDGET_LOCAL_UPDATE.equals(action)) {
            for (int id : ids) {
                updateSingleWidget(appCtx, mgr, id, false);
            }
            mgr.notifyAppWidgetViewDataChanged(ids, R.id.widgetAgendaList);
            return;
        }

        if (ACTION_WIDGET_REFRESH.equals(action)) {
            for (int id : ids) {
                updateSingleWidget(appCtx, mgr, id, true);
            }
            PendingResult pendingResult = goAsync();
            EXECUTOR.execute(() -> {
                try {
                    DataSyncHelper.syncAll(appCtx);
                    for (int id : ids) {
                        updateSingleWidget(appCtx, mgr, id, false);
                    }
                    mgr.notifyAppWidgetViewDataChanged(ids, R.id.widgetAgendaList);
                } finally {
                    pendingResult.finish();
                }
            });
        }
    }

    static void updateSingleWidget(Context ctx, AppWidgetManager mgr, int widgetId, boolean isSyncing) {
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_smart_calendar);

        Calendar today = Calendar.getInstance();
        String todayKey = StorageHelper.formatDateKey(today);
        int monthNum = today.get(Calendar.MONTH) + 1;
        int dayNum = today.get(Calendar.DAY_OF_MONTH);
        int dowIdx = today.get(Calendar.DAY_OF_WEEK) - 1;

        boolean configured = StorageHelper.isConfigured(ctx);
        JSONObject settings = StorageHelper.getJsonObject(ctx, StorageHelper.KEY_SETTINGS);
        JSONObject cache = StorageHelper.getJsonObject(ctx, StorageHelper.KEY_CACHE);
        JSONObject weatherWrap = StorageHelper.getJsonObject(ctx, StorageHelper.KEY_WEATHER);

        WidgetTheme theme = resolveWidgetTheme(settings);

        // 套用動態外觀風格（暗色毛玻璃 / 亮色毛玻璃 / 實色深色 / 實色淺色）
        views.setInt(R.id.widgetRoot, "setBackgroundResource", theme.bgRes);
        views.setInt(R.id.widgetWeekStrip, "setBackgroundResource", theme.cardRes);
        views.setInt(R.id.widgetEmptyView, "setBackgroundResource", theme.cardRes);
        views.setInt(R.id.widgetWeatherPill, "setBackgroundResource", theme.pillRes);
        views.setInt(R.id.widgetRefreshBtn, "setBackgroundResource", theme.pillRes);

        views.setTextViewText(R.id.widgetDateTitle, monthNum + "月 " + dayNum + "日 週" + WEEKDAYS_ZH[dowIdx]);
        views.setTextColor(R.id.widgetDateTitle, theme.primaryText);
        views.setTextColor(R.id.widgetSummarySub, theme.secondaryText);
        views.setTextColor(R.id.widgetWeatherPill, theme.pillText);
        views.setTextColor(R.id.widgetRefreshBtn, theme.pillText);
        views.setTextColor(R.id.widgetEmptyView, theme.secondaryText);
        views.setTextColor(R.id.widgetStatusDot, configured ? Color.parseColor("#22C55E") : Color.parseColor("#F59E0B"));

        // 天氣膠囊（支援台灣中央氣象署 CWA 與 Open-Meteo）
        boolean useCwa = "cwa".equals(settings.optString("weatherProvider", "open-meteo"))
                && !settings.optString("cwaApiKey", "").trim().isEmpty();
        String city = useCwa
                ? settings.optString("cwaCity", "臺北市")
                : settings.optString("weatherCity", "台北");
        JSONObject w = weatherWrap.optJSONObject("weather");
        if (w != null && w.has("currentTemp")) {
            String customIcon = w.optString("customIcon", "");
            String icon = !customIcon.isEmpty() ? customIcon : StorageHelper.decodeWmoIcon(w.optInt("currentCode", 0));
            long temp = Math.round(w.optDouble("currentTemp", 0));
            views.setTextViewText(R.id.widgetWeatherPill, icon + " " + temp + "° " + city);
        } else {
            views.setTextViewText(R.id.widgetWeatherPill, "☀️ " + city);
        }

        // 統計今日繳費 / 行程 / 待辦，並建立本週 7 天圓點索引
        Set<String> hiddenCals = StorageHelper.getHiddenCalendars(settings);
        Map<String, String> colorOverrides = StorageHelper.getColorOverrides(settings);
        List<JSONObject> allEvents = StorageHelper.getAllCachedEvents(ctx);
        List<JSONObject> allTasks = StorageHelper.getAllCachedTasks(ctx);

        int todayBills = 0;
        int todayEvents = 0;
        int todayTasks = 0;
        Map<String, Integer> dayDotColor = new HashMap<>();

        for (JSONObject ev : allEvents) {
            String calId = ev.optString("calendarId", "");
            String calName = ev.optString("calendarName", "");
            if (hiddenCals.contains(calId) || hiddenCals.contains(calName)) continue;

            String startDate = ev.optString("startDate", "");
            String endDate = ev.optString("endDate", startDate);
            if (endDate.isEmpty() || endDate.compareTo(startDate) < 0) endDate = startDate;
            boolean isBill = ev.optBoolean("isBill", false);

            if (!startDate.isEmpty() && todayKey.compareTo(startDate) >= 0 && todayKey.compareTo(endDate) <= 0) {
                if (isBill) todayBills++;
                else todayEvents++;
            }

            if (!startDate.isEmpty()) {
                int evColor = StorageHelper.parseColorSafe(
                        StorageHelper.resolveEventColorHex(ev, colorOverrides),
                        isBill ? Color.parseColor("#DC2626") : Color.parseColor("#3B82F6")
                );
                if (isBill || !dayDotColor.containsKey(startDate)) {
                    dayDotColor.put(startDate, evColor);
                }
            }
        }

        for (JSONObject t : allTasks) {
            if (t.optBoolean("completed", false)) continue;
            String due = t.optString("dueDate", "");
            if (todayKey.equals(due)) {
                todayTasks++;
            }
            if (!due.isEmpty() && !dayDotColor.containsKey(due)) {
                dayDotColor.put(due, Color.parseColor("#10B981"));
            }
        }

        // 狀態副標題
        if (isSyncing) {
            views.setTextViewText(R.id.widgetSummarySub, "正在同步 Google 行事曆與天氣…");
        } else if (!configured) {
            views.setTextViewText(R.id.widgetSummarySub, "尚未綁定 GAS · 點此開啟設定");
        } else {
            StringBuilder sub = new StringBuilder();
            if (todayBills > 0) sub.append("💳 ").append(todayBills).append(" 繳費");
            if (todayEvents > 0) {
                if (sub.length() > 0) sub.append(" · ");
                sub.append("📅 ").append(todayEvents).append(" 行程");
            }
            if (todayTasks > 0) {
                if (sub.length() > 0) sub.append(" · ");
                sub.append("✅ ").append(todayTasks).append(" 待辦");
            }
            if (sub.length() == 0) {
                sub.append("今日無排程");
            }
            String syncTime = formatShortSyncTime(cache.optString("lastSyncAt", ""));
            if (!syncTime.isEmpty()) {
                sub.append(" · ").append(syncTime);
            }
            views.setTextViewText(R.id.widgetSummarySub, sub.toString());
        }

        // 渲染本週 7 天迷你條
        int weekStartsOn = settings.optInt("weekStartsOn", 0);
        Calendar weekStart = (Calendar) today.clone();
        int currentDow = weekStart.get(Calendar.DAY_OF_WEEK) - 1;
        int offset = (currentDow - weekStartsOn + 7) % 7;
        weekStart.add(Calendar.DAY_OF_MONTH, -offset);

        for (int i = 0; i < 7; i++) {
            Calendar d = (Calendar) weekStart.clone();
            d.add(Calendar.DAY_OF_MONTH, i);
            String dKey = StorageHelper.formatDateKey(d);
            int dDow = d.get(Calendar.DAY_OF_WEEK) - 1;
            boolean isToday = dKey.equals(todayKey);
            boolean isWeekend = (dDow == 0 || dDow == 6);

            views.setTextViewText(DAY_DOW_IDS[i], WEEKDAYS_ZH[dDow]);
            views.setTextColor(DAY_DOW_IDS[i], isWeekend ? theme.weekendText : theme.secondaryText);

            views.setTextViewText(DAY_NUM_IDS[i], String.valueOf(d.get(Calendar.DAY_OF_MONTH)));
            if (isToday) {
                views.setInt(DAY_NUM_IDS[i], "setBackgroundResource", R.drawable.widget_today_bg);
                views.setTextColor(DAY_NUM_IDS[i], Color.WHITE);
            } else {
                views.setInt(DAY_NUM_IDS[i], "setBackgroundResource", 0);
                views.setTextColor(DAY_NUM_IDS[i], theme.primaryText);
            }

            if (dayDotColor.containsKey(dKey)) {
                views.setViewVisibility(DAY_DOT_IDS[i], View.VISIBLE);
                views.setTextColor(DAY_DOT_IDS[i], dayDotColor.get(dKey));
            } else {
                views.setViewVisibility(DAY_DOT_IDS[i], View.INVISIBLE);
            }

            Intent dayIntent = new Intent(ctx, MainActivity.class);
            dayIntent.putExtra(MainActivity.EXTRA_DATE, dKey);
            dayIntent.setData(Uri.parse("smartcal://day/" + dKey));
            PendingIntent dayPi = PendingIntent.getActivity(
                    ctx,
                    100 + widgetId * 10 + i,
                    dayIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(DAY_COL_IDS[i], dayPi);
        }

        // 點標題 / 天氣 / 空狀態 → 開啟主 App
        Intent openAppIntent = new Intent(ctx, MainActivity.class);
        PendingIntent openAppPi = PendingIntent.getActivity(
                ctx, 10 + widgetId, openAppIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widgetHeaderLeft, openAppPi);
        views.setOnClickPendingIntent(R.id.widgetWeatherPill, openAppPi);
        views.setOnClickPendingIntent(R.id.widgetEmptyView, openAppPi);

        // 點「+」按鈕 → 直接開啟 App 並跳出新增視窗
        Intent addIntent = new Intent(ctx, MainActivity.class);
        addIntent.putExtra(MainActivity.EXTRA_ACTION, "add");
        addIntent.setData(Uri.parse("smartcal://add"));
        PendingIntent addPi = PendingIntent.getActivity(
                ctx, 20 + widgetId, addIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widgetAddBtn, addPi);

        // 點「↻」按鈕 → 立即背景同步
        Intent refreshIntent = new Intent(ctx, SmartCalendarWidgetProvider.class);
        refreshIntent.setAction(ACTION_WIDGET_REFRESH);
        PendingIntent refreshPi = PendingIntent.getBroadcast(
                ctx, 30 + widgetId, refreshIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widgetRefreshBtn, refreshPi);

        // 綁定下方可捲動行程清單
        Intent svcIntent = new Intent(ctx, SmartCalendarWidgetService.class);
        svcIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
        svcIntent.setData(Uri.parse(svcIntent.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.widgetAgendaList, svcIntent);
        views.setEmptyView(R.id.widgetAgendaList, R.id.widgetEmptyView);

        // 清單列點擊模板（顯式 Intent + FLAG_MUTABLE，支援帶入點選列的日期 EXTRA_DATE）
        Intent listClickIntent = new Intent(ctx, MainActivity.class);
        int listPiFlags = PendingIntent.FLAG_UPDATE_CURRENT
                | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
                ? PendingIntent.FLAG_MUTABLE
                : 0);
        PendingIntent listClickPi = PendingIntent.getActivity(
                ctx, 40 + widgetId, listClickIntent, listPiFlags
        );
        views.setPendingIntentTemplate(R.id.widgetAgendaList, listClickPi);

        mgr.updateAppWidget(widgetId, views);
    }

    private static String formatShortSyncTime(String iso) {
        if (iso == null || iso.isEmpty()) return "";
        try {
            SimpleDateFormat in = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss", Locale.US);
            in.setTimeZone(TimeZone.getTimeZone("UTC"));
            Date parsed = in.parse(iso.substring(0, Math.min(19, iso.length())));
            if (parsed == null) return "";
            SimpleDateFormat out = new SimpleDateFormat("HH:mm", Locale.getDefault());
            return out.format(parsed);
        } catch (Exception e) {
            return "";
        }
    }
}
