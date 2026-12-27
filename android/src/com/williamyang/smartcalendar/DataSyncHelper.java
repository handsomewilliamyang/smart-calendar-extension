package com.williamyang.smartcalendar;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.format.DateTimeFormatter;

public class DataSyncHelper {

    public static boolean syncNow(Context ctx) {
        String baseUrl = StorageHelper.getGasUrl(ctx);
        String token = StorageHelper.getGasToken(ctx);
        if (baseUrl == null || baseUrl.isEmpty()) return false;

        try {
            LocalDate today = LocalDate.now();
            LocalDate targetMonth = today.plusMonths(StorageHelper.getMonthOffset(ctx)).withDayOfMonth(1);
            LocalDate start = targetMonth.minusDays(10);
            LocalDate end = targetMonth.plusMonths(1).plusDays(21);

            String sep = baseUrl.contains("?") ? "&" : "?";
            String fullUrl = baseUrl + sep
                + "action=sync"
                + "&token=" + URLEncoder.encode(token, "UTF-8")
                + "&start=" + start.toString()
                + "&end=" + end.toString();

            URL url = new URL(fullUrl);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(20000);
            conn.setInstanceFollowRedirects(true);

            int code = conn.getResponseCode();
            if (code != 200) return false;

            BufferedReader br = new BufferedReader(
                new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8)
            );
            StringBuilder sb = new StringBuilder();
            String line;
            while ((line = br.readLine()) != null) {
                sb.append(line);
            }
            br.close();

            JSONObject resp = new JSONObject(sb.toString());
            if (resp.has("error")) return false;

            JSONArray events = resp.optJSONArray("events");
            JSONArray tasks = resp.optJSONArray("tasks");
            String timeStr = LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"));

            StorageHelper.saveCache(
                ctx,
                events != null ? events.toString() : "[]",
                tasks != null ? tasks.toString() : "[]",
                "更新於 " + timeStr
            );
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
