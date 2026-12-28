package com.williamyang.smartcalendar;

import android.content.Context;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONObject;

public class WeatherHelper {
    static final String[] CITIES = {"台北", "桃園", "台中", "台南", "高雄"};
    private static final double[][] POS = {
        {25.033, 121.565}, {24.994, 121.301}, {24.148, 120.674}, {22.999, 120.227}, {22.627, 120.301}
    };

    /** 須在背景執行緒呼叫；失敗時保留上一次的天氣 */
    static void fetch(Context ctx) {
        int i = StorageHelper.getCity(ctx);
        HttpURLConnection c = null;
        try {
            c = (HttpURLConnection) new URL("https://api.open-meteo.com/v1/forecast?latitude=" + POS[i][0]
                + "&longitude=" + POS[i][1] + "&current=temperature_2m,weather_code").openConnection();
            c.setConnectTimeout(5000);
            c.setReadTimeout(5000);
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            try (InputStream in = c.getInputStream()) {
                byte[] buf = new byte[1024];
                for (int n; (n = in.read(buf)) > 0; ) out.write(buf, 0, n);
            }
            JSONObject cur = new JSONObject(out.toString("UTF-8")).getJSONObject("current");
            int code = cur.getInt("weather_code");
            String icon = code == 0 ? "☀️" : code <= 3 ? "⛅" : code <= 48 ? "🌫️"
                : code >= 95 ? "⛈️" : "🌧️";
            StorageHelper.setString(ctx, "weather_text",
                icon + " " + CITIES[i] + " " + Math.round(cur.getDouble("temperature_2m")) + "°C");
        } catch (Exception ignored) {
        } finally {
            if (c != null) c.disconnect();
        }
    }
}
