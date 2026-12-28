package com.williamyang.smartcalendar;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;

public class DataSyncHelper {
    private static volatile String lastError = "";

    public static String getLastError() {
        return lastError;
    }

    public static boolean syncNow(Context ctx) {
        WeatherHelper.fetch(ctx);
        boolean ok = fetchCalendar(ctx);
        StorageHelper.setSyncResult(ctx, ok);
        return ok;
    }

    private static boolean fetchCalendar(Context ctx) {
        String baseUrl = StorageHelper.getGasUrl(ctx);
        String token = StorageHelper.getGasToken(ctx);
        if (baseUrl == null || baseUrl.trim().isEmpty()) {
            lastError = "缺少 Web App 網址";
            return false;
        }

        try {
            LocalDate today = LocalDate.now();
            LocalDate targetMonth = today.plusMonths(StorageHelper.getMonthOffset(ctx)).withDayOfMonth(1);
            LocalDate start = targetMonth.minusDays(10);
            LocalDate end = targetMonth.plusMonths(1).plusDays(45);

            String cleanBase = baseUrl.trim();
            String sep = cleanBase.contains("?") ? "&" : "?";
            String fullUrl = cleanBase + sep
                + "action=sync"
                + "&token=" + URLEncoder.encode(token == null ? "" : token.trim(), "UTF-8")
                + "&start=" + start.toString()
                + "&end=" + end.toString();

            HttpResponseResult res = fetchWithRedirects(fullUrl, 6);
            if (res.code < 200 || res.code >= 300) {
                lastError = "HTTP " + res.code + ": " + preview(res.body);
                return false;
            }

            String trimmed = res.body == null ? "" : res.body.trim();
            if (trimmed.isEmpty()) {
                lastError = "伺服器回傳空白";
                return false;
            }
            if (trimmed.startsWith("<")) {
                lastError = "回傳 HTML（可能需重新部署或權限非公開）";
                return false;
            }

            Object parsed = new JSONTokener(trimmed).nextValue();
            JSONArray events = new JSONArray();
            JSONArray tasks = new JSONArray();

            if (parsed instanceof JSONObject) {
                JSONObject resp = (JSONObject) parsed;
                if (resp.has("error") && !resp.isNull("error")) {
                    lastError = "API 錯誤: " + resp.optString("error");
                    return false;
                }
                JSONObject container = resp.has("data") && resp.optJSONObject("data") != null
                    ? resp.optJSONObject("data")
                    : resp;

                events = firstArray(container, resp, "events", "calendarEvents", "items");
                tasks = firstArray(container, resp, "tasks", "todos");
            } else if (parsed instanceof JSONArray) {
                events = (JSONArray) parsed;
            } else {
                lastError = "無法辨識的 JSON 格式";
                return false;
            }

            String timeStr = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"));
            StorageHelper.saveCache(
                ctx,
                events.toString(),
                tasks.toString(),
                "更新於 " + timeStr
            );
            lastError = "";
            return true;
        } catch (Exception e) {
            String msg = e.getMessage();
            lastError = e.getClass().getSimpleName() + (msg != null && !msg.isEmpty() ? ": " + msg : "");
            return false;
        }
    }

    private static HttpResponseResult fetchWithRedirects(String targetUrl, int maxRedirects) throws Exception {
        String current = targetUrl;
        for (int i = 0; i <= maxRedirects; i++) {
            URL url = new URL(current);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(25000);
            conn.setInstanceFollowRedirects(false);
            conn.setRequestProperty("Accept", "application/json, text/plain, */*");
            conn.setRequestProperty("User-Agent", "SmartCalendarWidget/3.0");

            int code = conn.getResponseCode();
            if (code == 301 || code == 302 || code == 303 || code == 307 || code == 308) {
                String location = conn.getHeaderField("Location");
                conn.disconnect();
                if (location == null || location.trim().isEmpty()) {
                    return new HttpResponseResult(code, "缺少 Location 轉址標頭");
                }
                current = new URL(url, location.trim()).toString();
                continue;
            }

            InputStream stream = (code >= 200 && code < 300) ? conn.getInputStream() : conn.getErrorStream();
            String body = readStream(stream);
            conn.disconnect();
            return new HttpResponseResult(code, body);
        }
        return new HttpResponseResult(302, "轉址次數超過上限");
    }

    private static String readStream(InputStream stream) throws Exception {
        if (stream == null) return "";
        StringBuilder sb = new StringBuilder();
        try (BufferedReader br = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line).append('\n');
            }
        }
        return sb.toString().trim();
    }

    private static JSONArray firstArray(JSONObject primary, JSONObject fallback, String... keys) {
        for (String key : keys) {
            JSONArray arr = primary.optJSONArray(key);
            if (arr != null) return arr;
        }
        for (String key : keys) {
            JSONArray arr = fallback.optJSONArray(key);
            if (arr != null) return arr;
        }
        return new JSONArray();
    }

    private static String preview(String text) {
        if (text == null) return "";
        String clean = text.replaceAll("\\s+", " ").trim();
        return clean.length() > 120 ? clean.substring(0, 120) + "..." : clean;
    }

    private static class HttpResponseResult {
        final int code;
        final String body;

        HttpResponseResult(int code, String body) {
            this.code = code;
            this.body = body;
        }
    }
}
