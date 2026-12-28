package com.williamyang.smartcalendar;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;

public class MainActivity extends Activity {
    private EditText urlInput;
    private EditText tokenInput;
    private EditText backupJsonInput;
    private TextView statusLabel;
    private LinearLayout settingsBox;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.parseColor("#151618"));

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(48, 64, 48, 64);
        scroll.addView(root);

        TextView title = new TextView(this);
        title.setText("📅 Smart Calendar 月曆桌面小工具");
        title.setTextColor(Color.parseColor("#F8FAFC"));
        title.setTextSize(21f);
        root.addView(title);

        TextView sub = new TextView(this);
        sub.setText("上方面板顯示完整月曆＋紅綠小圓點，下方自動列出近期行程、倒數時間與帳單，支援透明毛玻璃與自由縮放。");
        sub.setTextColor(Color.parseColor("#94A3B8"));
        sub.setTextSize(13f);
        sub.setPadding(0, 12, 0, 28);
        root.addView(sub);

        root.addView(label("方式一：一鍵貼上網頁版「設定備份碼（JSON）」匯入"));
        backupJsonInput = inputBox("在電腦版「設定 → 日曆 → 複製設定備份碼」後貼在此處…", 3);
        root.addView(backupJsonInput);

        Button importBtn = actionBtn("📥 匯入備份碼並立即同步", "#2563EB");
        importBtn.setOnClickListener(v -> {
            String raw = backupJsonInput.getText().toString();
            if (StorageHelper.importBackupJson(this, raw)) {
                urlInput.setText(StorageHelper.getGasUrl(this));
                tokenInput.setText(StorageHelper.getGasToken(this));
                backupJsonInput.setText("");
                triggerSync("已匯入備份設定，正在同步整月行程…");
            } else {
                Toast.makeText(this, "備份碼格式不正確或缺少 Web App 網址", Toast.LENGTH_SHORT).show();
            }
        });
        root.addView(importBtn);

        TextView sec2 = label("方式二：手動輸入 Google Apps Script 連線");
        sec2.setPadding(0, 32, 0, 8);
        root.addView(sec2);

        urlInput = inputBox("https://script.google.com/macros/s/.../exec", 1);
        urlInput.setText(StorageHelper.getGasUrl(this));
        root.addView(urlInput);

        tokenInput = inputBox("API Token（與 Code.gs 設定一致）", 1);
        tokenInput.setText(StorageHelper.getGasToken(this));
        root.addView(tokenInput);

        Button saveSyncBtn = actionBtn("💾 儲存連線並同步月曆小工具", "#D94F3D");
        saveSyncBtn.setOnClickListener(v -> {
            StorageHelper.saveConnection(
                this,
                urlInput.getText().toString(),
                tokenInput.getText().toString()
            );
            triggerSync("已儲存設定，正在同步整月行程…");
        });
        root.addView(saveSyncBtn);

        TextView sec3 = label("外觀風格與每週起始日");
        sec3.setPadding(0, 32, 0, 12);
        root.addView(sec3);

        LinearLayout styleRow = new LinearLayout(this);
        styleRow.setOrientation(LinearLayout.HORIZONTAL);
        String[][] styles = {
            {"半透明暗色", "glass-dark"},
            {"半透明亮色", "glass-light"},
            {"實色深色", "solid-dark"},
            {"實色淺色", "solid-light"}
        };
        for (String[] pair : styles) {
            Button b = new Button(this);
            b.setText(pair[0]);
            b.setTextSize(11f);
            b.setTextColor(Color.WHITE);
            b.setBackgroundColor(Color.parseColor("#262A32"));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
            lp.setMargins(6, 0, 6, 0);
            b.setLayoutParams(lp);
            b.setOnClickListener(v -> {
                StorageHelper.setWidgetStyle(this, pair[1]);
                SmartCalendarWidgetProvider.refreshAllWidgets(this);
                Toast.makeText(this, "已切換為「" + pair[0] + "」", Toast.LENGTH_SHORT).show();
            });
            styleRow.addView(b);
        }
        root.addView(styleRow);

        LinearLayout wkRow = new LinearLayout(this);
        wkRow.setOrientation(LinearLayout.HORIZONTAL);
        wkRow.setPadding(0, 12, 0, 8);
        Button monBtn = new Button(this);
        monBtn.setText("每週從「週一」開始");
        monBtn.setTextColor(Color.WHITE);
        monBtn.setBackgroundColor(Color.parseColor("#262A32"));
        LinearLayout.LayoutParams lp1 = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        lp1.setMargins(6, 0, 6, 0);
        monBtn.setLayoutParams(lp1);
        monBtn.setOnClickListener(v -> {
            StorageHelper.setWeekStart(this, 1);
            SmartCalendarWidgetProvider.refreshAllWidgets(this);
            Toast.makeText(this, "已設定為週一起始", Toast.LENGTH_SHORT).show();
        });

        Button sunBtn = new Button(this);
        sunBtn.setText("每週從「週日」開始");
        sunBtn.setTextColor(Color.WHITE);
        sunBtn.setBackgroundColor(Color.parseColor("#262A32"));
        LinearLayout.LayoutParams lp2 = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
        lp2.setMargins(6, 0, 6, 0);
        sunBtn.setLayoutParams(lp2);
        sunBtn.setOnClickListener(v -> {
            StorageHelper.setWeekStart(this, 0);
            SmartCalendarWidgetProvider.refreshAllWidgets(this);
            Toast.makeText(this, "已設定為週日起始", Toast.LENGTH_SHORT).show();
        });
        wkRow.addView(monBtn);
        wkRow.addView(sunBtn);
        root.addView(wkRow);

        settingsBox = new LinearLayout(this);
        settingsBox.setOrientation(LinearLayout.VERTICAL);
        root.addView(settingsBox);
        showWidgetSettings();

        Button pinBtn = actionBtn("📌 直接釘選月曆小工具到手機主畫面", "#059669");
        pinBtn.setOnClickListener(v -> {
            AppWidgetManager mgr = AppWidgetManager.getInstance(this);
            ComponentName provider = new ComponentName(this, SmartCalendarWidgetProvider.class);
            if (mgr.isRequestPinAppWidgetSupported()) {
                mgr.requestPinAppWidget(provider, null, null);
            } else {
                Toast.makeText(this, "請回到手機桌面長按空白處 → 點選「小工具」新增", Toast.LENGTH_LONG).show();
            }
        });
        root.addView(pinBtn);

        statusLabel = new TextView(this);
        statusLabel.setText("目前狀態：" + StorageHelper.getLastSync(this));
        statusLabel.setTextColor(Color.parseColor("#93C5FD"));
        statusLabel.setTextSize(13f);
        statusLabel.setPadding(0, 24, 0, 0);
        statusLabel.setGravity(Gravity.CENTER_HORIZONTAL);
        root.addView(statusLabel);

        setContentView(scroll);
    }

    private void triggerSync(String msg) {
        statusLabel.setText(msg);
        new Thread(() -> {
            boolean ok = DataSyncHelper.syncNow(this);
            SmartCalendarWidgetProvider.refreshAllWidgets(this);
            runOnUiThread(() -> {
                showWidgetSettings();
                statusLabel.setText(ok
                    ? "✅ 同步成功（" + StorageHelper.getLastSync(this) + "）"
                    : "❌ 同步失敗，請確認 Web App 網址與 API Token");
            });
        }).start();
    }

    private void showWidgetSettings() {
        settingsBox.removeAllViews();
        addChoices("字體大小", "font_delta", StorageHelper.getFontDelta(this),
            new String[]{"小", "中", "大"}, new int[]{-1, 0, 2});
        addChoices("清單筆數", "agenda_count", StorageHelper.getAgendaCount(this),
            new String[]{"3 筆", "5 筆", "10 筆", "全部"}, new int[]{3, 5, 10, 0});
        addChoices("清單範圍", "agenda_days", StorageHelper.getAgendaDays(this),
            new String[]{"7 天", "14 天", "30 天"}, new int[]{7, 14, 30});

        addChoices("天氣城市（下次同步更新）", "weather_city", StorageHelper.getCity(this),
            WeatherHelper.CITIES, new int[]{0, 1, 2, 3, 4});

        settingsBox.addView(label("顯示的日曆（同步後才會列出）"));
        Map<String, String> calendars = new LinkedHashMap<>();
        try {
            JSONArray events = new JSONArray(StorageHelper.getCachedEvents(this));
            for (int i = 0; i < events.length(); i++) {
                JSONObject ev = events.getJSONObject(i);
                String id = ev.optString("calendarId", "");
                if (!id.isEmpty()) calendars.put(id, ev.optString("calendarName", id));
            }
        } catch (Exception ignored) {}

        Set<String> hidden = StorageHelper.getHiddenCalendars(this);
        for (Map.Entry<String, String> cal : calendars.entrySet()) {
            CheckBox box = new CheckBox(this);
            box.setText(cal.getValue());
            box.setTextColor(Color.WHITE);
            box.setChecked(!hidden.contains(cal.getKey()) && !hidden.contains(cal.getValue()));
            box.setOnCheckedChangeListener((v, checked) -> {
                StorageHelper.setCalendarHidden(this, cal.getKey(), !checked);
                if (checked) StorageHelper.setCalendarHidden(this, cal.getValue(), false);
                SmartCalendarWidgetProvider.refreshAllWidgets(this);
            });
            settingsBox.addView(box);
        }
    }

    private void addChoices(String title, String key, int current, String[] names, int[] values) {
        settingsBox.addView(label(title));
        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setPadding(0, 0, 0, 16);
        for (int i = 0; i < names.length; i++) {
            final int value = values[i];
            Button b = new Button(this);
            b.setText(names[i]);
            b.setTextColor(Color.WHITE);
            b.setBackgroundColor(Color.parseColor(value == current ? "#2563EB" : "#262A32"));
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
            lp.setMargins(6, 0, 6, 0);
            b.setLayoutParams(lp);
            b.setOnClickListener(v -> {
                StorageHelper.setInt(this, key, value);
                SmartCalendarWidgetProvider.refreshAllWidgets(this);
                showWidgetSettings();
                if ("weather_city".equals(key)) triggerSync("正在更新天氣…");
            });
            row.addView(b);
        }
        settingsBox.addView(row);
    }

    private TextView label(String text) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextColor(Color.parseColor("#E5E7EB"));
        tv.setTextSize(14f);
        tv.setPadding(0, 0, 0, 10);
        return tv;
    }

    private EditText inputBox(String hint, int lines) {
        EditText et = new EditText(this);
        et.setHint(hint);
        et.setHintTextColor(Color.parseColor("#6B7280"));
        et.setTextColor(Color.WHITE);
        et.setBackgroundColor(Color.parseColor("#22252C"));
        et.setPadding(28, 22, 28, 22);
        et.setMinLines(lines);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 0, 0, 14);
        et.setLayoutParams(lp);
        return et;
    }

    private Button actionBtn(String text, String hexColor) {
        Button b = new Button(this);
        b.setText(text);
        b.setTextColor(Color.WHITE);
        b.setBackgroundColor(Color.parseColor(hexColor));
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
            LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.setMargins(0, 8, 0, 12);
        b.setLayoutParams(lp);
        return b;
    }
}
