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
        String provider = settings.optString("weatherProvider", "open-meteo");
        String cwaKey = settings.optString("cwaApiKey", "").trim();
        if ("cwa".equals(provider) && !cwaKey.isEmpty()) {
            String county = settings.optString("cwaCity", "臺北市").trim().replaceFirst("^台", "臺");
            if (county.isEmpty()) county = "臺北市";
            if (syncCwaWeather(ctx, cwaKey, county)) {
                return true;
            }
        }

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
            weatherObj.put("source", "open-meteo");
            weatherObj.put("city", city);
            weatherObj.put("currentTemp", Math.round(current.optDouble("temperature_2m", 0)));
            weatherObj.put("currentCode", current.optInt("weather_code", 0));
            weatherObj.put("dailyByDate", dailyByDate);

            JSONObject wrapper = new JSONObject();
            wrapper.put("provider", "open-meteo");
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

    private static boolean syncCwaWeather(Context ctx, String apiKey, String county) {
        try {
            String fcUrl = "https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-C0032-001"
                    + "?Authorization=" + URLEncoder.encode(apiKey, "UTF-8")
                    + "&locationName=" + URLEncoder.encode(county, "UTF-8");
            String fcBody = httpGet(fcUrl);
            if (fcBody == null || fcBody.isEmpty()) return false;

            JSONObject fcJson = new JSONObject(fcBody);
            JSONObject records = fcJson.optJSONObject("records");
            if (records == null) return false;
            JSONArray locations = records.optJSONArray("location");
            if (locations == null || locations.length() == 0) return false;

            JSONObject loc = locations.optJSONObject(0);
            JSONArray elems = loc != null ? loc.optJSONArray("weatherElement") : null;
            if (elems == null) return false;

            String wxDesc = "多雲";
            String wxCode = "";
            int minT = 20;
            int maxT = 26;
            int pop = -1;

            for (int i = 0; i < elems.length(); i++) {
                JSONObject el = elems.optJSONObject(i);
                if (el == null) continue;
                String name = el.optString("elementName", "");
                JSONArray times = el.optJSONArray("time");
                JSONObject first = (times != null && times.length() > 0) ? times.optJSONObject(0) : null;
                JSONObject param = first != null ? first.optJSONObject("parameter") : null;
                if (param == null) continue;

                if ("Wx".equals(name)) {
                    wxDesc = param.optString("parameterName", "多雲");
                    wxCode = param.optString("parameterValue", "");
                } else if ("MinT".equals(name)) {
                    minT = (int) Math.round(Double.parseDouble(param.optString("parameterName", "20")));
                } else if ("MaxT".equals(name)) {
                    maxT = (int) Math.round(Double.parseDouble(param.optString("parameterName", "26")));
                } else if ("PoP".equals(name)) {
                    pop = (int) Math.round(Double.parseDouble(param.optString("parameterName", "0")));
                }
            }

            // 嘗試讀取署屬氣象站即時氣溫
            Integer liveTemp = null;
            try {
                String obsUrl = "https://opendata.cwa.gov.tw/api/v1/rest/datastore/O-A0003-001"
                        + "?Authorization=" + URLEncoder.encode(apiKey, "UTF-8");
                String obsBody = httpGet(obsUrl);
                if (obsBody != null && !obsBody.isEmpty()) {
                    JSONObject obsJson = new JSONObject(obsBody);
                    JSONObject obsRec = obsJson.optJSONObject("records");
                    JSONArray stations = obsRec != null ? obsRec.optJSONArray("Station") : null;
                    if (stations != null) {
                        for (int i = 0; i < stations.length(); i++) {
                            JSONObject st = stations.optJSONObject(i);
                            if (st == null) continue;
                            JSONObject geo = st.optJSONObject("GeoInfo");
                            JSONObject we = st.optJSONObject("WeatherElement");
                            if (geo != null && we != null && county.equals(geo.optString("CountyName", ""))) {
                                double t = we.optDouble("AirTemperature", -99);
                                if (t > -50 && t < 60) {
                                    liveTemp = (int) Math.round(t);
                                    break;
                                }
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
            }

            int currentTemp = liveTemp != null ? liveTemp : Math.round((minT + maxT) / 2.0f);
            int mappedWmo = mapCwaToWmo(wxCode, wxDesc);
            String icon = StorageHelper.decodeWmoIcon(mappedWmo);

            JSONObject dailyByDate = new JSONObject();
            JSONObject todayObj = new JSONObject();
            todayObj.put("code", mappedWmo);
            todayObj.put("max", maxT);
            todayObj.put("min", minT);
            if (pop >= 0) todayObj.put("rain", pop);
            dailyByDate.put(StorageHelper.formatDateKey(Calendar.getInstance()), todayObj);

            JSONObject weatherObj = new JSONObject();
            weatherObj.put("source", "cwa");
            weatherObj.put("city", county);
            weatherObj.put("currentTemp", currentTemp);
            weatherObj.put("currentCode", mappedWmo);
            weatherObj.put("customIcon", icon);
            weatherObj.put("customDesc", wxDesc);
            weatherObj.put("dailyByDate", dailyByDate);

            JSONObject wrapper = new JSONObject();
            wrapper.put("provider", "cwa");
            wrapper.put("city", county);
            wrapper.put("cachedAt", System.currentTimeMillis());
            wrapper.put("weather", weatherObj);

            StorageHelper.setRaw(ctx, StorageHelper.KEY_WEATHER, wrapper.toString());
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private static int mapCwaToWmo(String wxCode, String desc) {
        if (desc.contains("雷")) return 95;
        if (desc.contains("雪")) return 71;
        if (desc.contains("雨")) return 61;
        if (desc.contains("霧")) return 45;
        if ("1".equals(wxCode) || "晴".equals(desc)) return 0;
        if ("2".equals(wxCode) || "3".equals(wxCode) || desc.contains("晴")) return 2;
        return 3;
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
