package com.williamyang.smartcalendar;

import android.content.Context;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.Set;

public class StorageHelper {
    private static final String PREF_NAME = "smartcal_android_prefs";
    private static final String KEY_GAS_URL = "gas_url";
    private static final String KEY_GAS_TOKEN = "gas_token";
    private static final String KEY_WIDGET_STYLE = "widget_style";
    private static final String KEY_CACHED_EVENTS = "cached_events_json";
    private static final String KEY_CACHED_TASKS = "cached_tasks_json";
    private static final String KEY_LAST_SYNC = "last_sync_label";
    private static final String KEY_MONTH_OFFSET = "month_offset";
    private static final String KEY_SELECTED_DATE = "selected_date_iso";
    private static final String KEY_WEEK_START = "week_start";
    private static final String KEY_HIDDEN_CALS = "hidden_calendars_json";

    private static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE);
    }

    public static String getGasUrl(Context ctx) {
        return prefs(ctx).getString(KEY_GAS_URL, "");
    }

    public static String getGasToken(Context ctx) {
        return prefs(ctx).getString(KEY_GAS_TOKEN, "");
    }

    public static void saveConnection(Context ctx, String url, String token) {
        prefs(ctx).edit()
            .putString(KEY_GAS_URL, url == null ? "" : url.trim())
            .putString(KEY_GAS_TOKEN, token == null ? "" : token.trim())
            .apply();
    }

    public static String getWidgetStyle(Context ctx) {
        return prefs(ctx).getString(KEY_WIDGET_STYLE, "glass-dark");
    }

    public static void setWidgetStyle(Context ctx, String style) {
        prefs(ctx).edit().putString(KEY_WIDGET_STYLE, style).apply();
    }

    public static int getWeekStart(Context ctx) {
        return prefs(ctx).getInt(KEY_WEEK_START, 1); // 1 = 週一, 0 = 週日
    }

    public static void setWeekStart(Context ctx, int ws) {
        prefs(ctx).edit().putInt(KEY_WEEK_START, ws).apply();
    }

    public static int getMonthOffset(Context ctx) {
        return prefs(ctx).getInt(KEY_MONTH_OFFSET, 0);
    }

    public static void setMonthOffset(Context ctx, int offset) {
        prefs(ctx).edit().putInt(KEY_MONTH_OFFSET, offset).apply();
    }

    public static LocalDate getSelectedDate(Context ctx) {
        String iso = prefs(ctx).getString(KEY_SELECTED_DATE, "");
        try {
            if (!iso.isEmpty()) return LocalDate.parse(iso);
        } catch (Exception ignored) {}
        return LocalDate.now();
    }

    public static void setSelectedDate(Context ctx, LocalDate d) {
        prefs(ctx).edit().putString(KEY_SELECTED_DATE, d.toString()).apply();
    }

    public static void saveCache(Context ctx, String eventsJson, String tasksJson, String syncLabel) {
        prefs(ctx).edit()
            .putString(KEY_CACHED_EVENTS, eventsJson)
            .putString(KEY_CACHED_TASKS, tasksJson)
            .putString(KEY_LAST_SYNC, syncLabel)
            .apply();
    }

    public static String getCachedEvents(Context ctx) {
        return prefs(ctx).getString(KEY_CACHED_EVENTS, "[]");
    }

    public static String getCachedTasks(Context ctx) {
        return prefs(ctx).getString(KEY_CACHED_TASKS, "[]");
    }

    public static String getLastSync(Context ctx) {
        return prefs(ctx).getString(KEY_LAST_SYNC, "尚未同步");
    }

    public static Set<String> getHiddenCalendars(Context ctx) {
        Set<String> set = new HashSet<>();
        try {
            JSONArray arr = new JSONArray(prefs(ctx).getString(KEY_HIDDEN_CALS, "[]"));
            for (int i = 0; i < arr.length(); i++) {
                set.add(arr.optString(i));
            }
        } catch (Exception ignored) {}
        return set;
    }

    public static boolean importBackupJson(Context ctx, String rawJson) {
        try {
            JSONObject root = new JSONObject(rawJson.trim());
            JSONObject s = root.has("settings") ? root.getJSONObject("settings") : root;
            String url = s.optString("gasUrl", s.optString("webAppUrl", ""));
            String token = s.optString("gasToken", s.optString("apiToken", ""));
            if (url.isEmpty()) return false;

            SharedPreferences.Editor ed = prefs(ctx).edit();
            ed.putString(KEY_GAS_URL, url.trim());
            ed.putString(KEY_GAS_TOKEN, token.trim());

            String wStyle = s.optString("androidWidgetStyle", "");
            if (wStyle.isEmpty()) {
                String theme = s.optString("theme", "dark");
                wStyle = "light".equals(theme) ? "glass-light" : "glass-dark";
            }
            ed.putString(KEY_WIDGET_STYLE, wStyle);

            if (s.has("weekStart")) {
                ed.putInt(KEY_WEEK_START, s.optInt("weekStart", 1));
            }
            if (s.has("hiddenCalendars")) {
                ed.putString(KEY_HIDDEN_CALS, s.getJSONArray("hiddenCalendars").toString());
            }
            ed.apply();
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
