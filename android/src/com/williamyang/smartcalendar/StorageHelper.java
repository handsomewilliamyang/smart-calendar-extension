package com.williamyang.smartcalendar;

import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

public final class StorageHelper {
    public static final String PREFS_NAME = "smart_calendar_prefs";
    public static final String KEY_SETTINGS = "smartcal_settings_v1";
    public static final String KEY_CACHE = "smartcal_cache_v1";
    public static final String KEY_WEATHER = "smartcal_weather_cache_v1";

    private StorageHelper() {}

    public static SharedPreferences prefs(Context ctx) {
        return ctx.getApplicationContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
    }

    public static String getRaw(Context ctx, String key) {
        return prefs(ctx).getString(key, null);
    }

    public static void setRaw(Context ctx, String key, String json) {
        prefs(ctx).edit().putString(key, json).apply();
    }

    public static JSONObject getJsonObject(Context ctx, String key) {
        String raw = getRaw(ctx, key);
        if (raw == null || raw.isEmpty()) return new JSONObject();
        try {
            return new JSONObject(raw);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    public static boolean isConfigured(Context ctx) {
        JSONObject s = getJsonObject(ctx, KEY_SETTINGS);
        String url = s.optString("gasUrl", "").trim();
        String token = s.optString("gasToken", "").trim();
        return !url.isEmpty() && !token.isEmpty();
    }

    public static Set<String> getHiddenCalendars(JSONObject settings) {
        Set<String> set = new HashSet<>();
        JSONArray arr = settings.optJSONArray("hiddenCalendars");
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                String v = arr.optString(i, "");
                if (!v.isEmpty()) set.add(v);
            }
        }
        return set;
    }

    public static Map<String, String> getColorOverrides(JSONObject settings) {
        Map<String, String> map = new HashMap<>();
        JSONObject obj = settings.optJSONObject("calendarColorOverrides");
        if (obj != null) {
            Iterator<String> keys = obj.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                String v = obj.optString(k, "");
                if (!v.isEmpty()) map.put(k, v);
            }
        }
        return map;
    }

    public static List<JSONObject> getAllCachedEvents(Context ctx) {
        JSONObject cache = getJsonObject(ctx, KEY_CACHE);
        List<JSONObject> list = new ArrayList<>();
        Set<String> seen = new HashSet<>();

        // 先讀取當前快取 events
        collectEvents(cache.optJSONArray("events"), list, seen);

        // 再補齊多月快取，確保跨月時本週條與未來 7 天清單完整
        JSONObject months = cache.optJSONObject("months");
        if (months != null) {
            Iterator<String> keys = months.keys();
            while (keys.hasNext()) {
                JSONObject entry = months.optJSONObject(keys.next());
                if (entry != null) {
                    collectEvents(entry.optJSONArray("events"), list, seen);
                }
            }
        }
        return list;
    }

    private static void collectEvents(JSONArray arr, List<JSONObject> out, Set<String> seen) {
        if (arr == null) return;
        for (int i = 0; i < arr.length(); i++) {
            JSONObject ev = arr.optJSONObject(i);
            if (ev == null) continue;
            String dedupe = ev.optString("id", "") + "|" + ev.optString("startDate", "") + "|" + ev.optString("startTime", "");
            if (seen.add(dedupe)) {
                out.add(ev);
            }
        }
    }

    public static List<JSONObject> getAllCachedTasks(Context ctx) {
        JSONObject cache = getJsonObject(ctx, KEY_CACHE);
        JSONArray arr = cache.optJSONArray("tasks");
        List<JSONObject> list = new ArrayList<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                JSONObject t = arr.optJSONObject(i);
                if (t != null) list.add(t);
            }
        }
        return list;
    }

    public static String resolveEventColorHex(JSONObject ev, Map<String, String> overrides) {
        String calId = ev.optString("calendarId", "");
        String calName = ev.optString("calendarName", "");
        String evColorId = ev.optString("eventColorId", "");
        if (evColorId.isEmpty()) {
            if (!calId.isEmpty() && overrides.containsKey(calId)) {
                return overrides.get(calId);
            }
            if (!calName.isEmpty() && overrides.containsKey(calName)) {
                return overrides.get(calName);
            }
        }
        String c = ev.optString("color", "");
        if (!c.isEmpty()) return c;
        return ev.optBoolean("isBill", false) ? "#DC2626" : "#2563EB";
    }

    public static int parseColorSafe(String hex, int fallback) {
        if (hex == null || hex.trim().isEmpty()) return fallback;
        try {
            return Color.parseColor(hex.trim());
        } catch (Exception e) {
            return fallback;
        }
    }

    public static String formatDateKey(Calendar cal) {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        return sdf.format(cal.getTime());
    }

    public static String formatDateKey(Date date) {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        return sdf.format(date);
    }

    public static String decodeWmoIcon(int code) {
        if (code == 0) return "☀️";
        if (code == 1) return "🌤️";
        if (code == 2) return "⛅";
        if (code == 3) return "☁️";
        if (code == 45 || code == 48) return "🌫️";
        if ((code >= 51 && code <= 57) || (code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "🌧️";
        if ((code >= 71 && code <= 77) || code == 85 || code == 86) return "❄️";
        if (code >= 95) return "⛈️";
        return "🌤️";
    }
}
