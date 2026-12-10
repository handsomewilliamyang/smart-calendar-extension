package com.williamyang.smartcalendar;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;

public final class DataSyncHelper {
    private DataSyncHelper() {}

    public static boolean syncAll(Context ctx) {
        boolean anySuccess = false;
        if (syncGasData(ctx)) anySuccess = true;
        if (syncWeather(ctx)) anySuccess = true;
        return anySuccess;
    }

    public static boolean syncGasData(Context ctx) {
        JSONObject settings = StorageHelper.getJsonObject(ctx, StorageHelper.KEY_SETTINGS);
        String gasUrl = settings.optString("gasUrl", "").trim();
        String gasToken = settings.optString("gasToken", "").trim();
        if (gasUrl.isEmpty() || gasToken.isEmpty()) return false;

        try {
            Calendar startCal = Calendar.getInstance();
            startCal.add(Calendar.DAY_OF_MONTH, -7);
            Calendar endCal = Calendar.getInstance();
            endCal.add(Calendar.DAY_OF_MONTH, 35);

            String startStr = StorageHelper.formatDateKey(startCal);
            String endStr = StorageHelper.formatDateKey(endCal);

            String sep = gasUrl.contains("?") ? "&" : "?";
            String fullUrl = gasUrl + sep
                    + "action=getMonthData"
                    + "&token=" + URLEncoder.encode(gasToken, "UTF-8")
                    + "&start=" + URLEncoder.encode(startStr, "UTF-8")
                    + "&end=" + URLEncoder.encode(endStr, "UTF-8");

            String body = httpGet(fullUrl);
            if (body == null || body.isEmpty()) return false;

            JSONObject resp = new JSONObject(body);
            if (!resp.optBoolean("ok", false)) return false;

            JSONObject existing = StorageHelper.getJsonObject(ctx, StorageHelper.KEY_CACHE);
            JSONObject months = existing.optJSONObject("months");
            if (months == null) months = new JSONObject();

            SimpleDateFormat isoFmt = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
            isoFmt.setTimeZone(TimeZone.getTimeZone("UTC"));
            String nowIso = isoFmt.format(new Date());

            JSONArray events = resp.optJSONArray("events");
            if (events == null) events = new JSONArray();

            Calendar today = Calendar.getInstance();
            String monthKey = String.format(Locale.US, "%04d-%02d",
                    today.get(Calendar.YEAR), today.get(Calendar.MONTH) + 1);
            JSONObject monthEntry = new JSONObject();
            monthEntry.put("events", events);
            monthEntry.put("syncedAt", nowIso);
            months.put(monthKey, monthEntry);

            JSONObject nextCache = new JSONObject();
            nextCache.put("calendars", resp.optJSONArray("calendars") != null ? resp.optJSONArray("calendars") : new JSONArray());
            nextCache.put("events", events);
            nextCache.put("months", months);
            nextCache.put("tasks", resp.optJSONArray("tasks") != null ? resp.optJSONArray("tasks") : new JSONArray());
            nextCache.put("taskLists", resp.optJSONArray("taskLists") != null ? resp.optJSONArray("taskLists") : new JSONArray());
            nextCache.put("lastSyncAt", nowIso);
            if (resp.has("apiVersion")) {
                nextCache.put("gasApiVersion", resp.optString("apiVersion", ""));
            }

            StorageHelper.setRaw(ctx, StorageHelper.KEY_CACHE, nextCache.toString());
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean syncWeather(Context ctx) {
        JSONObject settings = StorageHelper.getJsonObject(ctx, StorageHelper.KEY_SETTINGS);
        double lat = settings.optDouble("weatherLat", 25.033);
        double lon = settings.optDouble("weatherLon", 121.5654);
        String city = settings.optString("weatherCity", "台北");

        try {
            String url = "https://api.open-meteo.com/v1/forecast"
                    + "?latitude=" + lat
                    + "&longitude=" + lon
                    + "&current=temperature_2m,weather_code"
                    + "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
                    + "&timezone=auto&forecast_days=7";

            String body = httpGet(url);
            if (body == null || body.isEmpty()) return false;

            JSONObject data = new JSONObject(body);
            JSONObject current = data.optJSONObject("current");
            if (current == null) return false;

            JSONObject dailyByDate = new JSONObject();
            JSONObject daily = data.optJSONObject("daily");
            if (daily != null) {
                JSONArray times = daily.optJSONArray("time");
                JSONArray codes = daily.optJSONArray("weather_code");
                JSONArray maxs = daily.optJSONArray("temperature_2m_max");
                JSONArray mins = daily.optJSONArray("temperature_2m_min");
                JSONArray rains = daily.optJSONArray("precipitation_probability_max");
                if (times != null) {
                    for (int i = 0; i < times.length(); i++) {
                        JSONObject d = new JSONObject();
                        if (codes != null) d.put("code", codes.optInt(i, 0));
                        if (maxs != null) d.put("max", Math.round(maxs.optDouble(i, 0)));
                        if (mins != null) d.put("min", Math.round(mins.optDouble(i, 0)));
                        if (rains != null && !rains.isNull(i)) d.put("rain", rains.optInt(i, 0));
                        dailyByDate.put(times.optString(i), d);
                    }
                }
            }

            JSONObject weatherObj = new JSONObject();
            weatherObj.put("currentTemp", Math.round(current.optDouble("temperature_2m", 0)));
            weatherObj.put("currentCode", current.optInt("weather_code", 0));
            weatherObj.put("dailyByDate", dailyByDate);

            JSONObject wrapper = new JSONObject();
            wrapper.put("lat", lat);
            wrapper.put("lon", lon);
            wrapper.put("city", city);
            wrapper.put("cachedAt", System.currentTimeMillis());
            wrapper.put("weather", weatherObj);

            StorageHelper.setRaw(ctx, StorageHelper.KEY_WEATHER, wrapper.toString());
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static String httpGet(String urlStr) throws Exception {
        String currentUrl = urlStr;
        for (int redirect = 0; redirect < 6; redirect++) {
            HttpURLConnection conn = (HttpURLConnection) new URL(currentUrl).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(15000);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("User-Agent", "SmartCalendarAndroid/1.7.0");

            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String loc = conn.getHeaderField("Location");
                conn.disconnect();
                if (loc == null || loc.isEmpty()) return null;
                currentUrl = new URL(new URL(currentUrl), loc).toString();
                continue;
            }

            InputStream is = (code >= 200 && code < 300) ? conn.getInputStream() : conn.getErrorStream();
            if (is == null) {
                conn.disconnect();
                return null;
            }
            BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line);
            }
            br.close();
            conn.disconnect();
            return (code >= 200 && code < 300) ? sb.toString() : null;
        }
        return null;
    }
}
