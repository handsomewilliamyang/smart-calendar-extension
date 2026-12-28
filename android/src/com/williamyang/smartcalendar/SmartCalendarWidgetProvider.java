package com.williamyang.smartcalendar;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;
import java.time.DayOfWeek;
import java.time.LocalDate;
import java.time.temporal.TemporalAdjusters;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;

public class SmartCalendarWidgetProvider extends AppWidgetProvider {
    public static final String ACTION_REFRESH = "com.williamyang.smartcalendar.ACTION_REFRESH";
    public static final String ACTION_PREV_MONTH = "com.williamyang.smartcalendar.ACTION_PREV_MONTH";
    public static final String ACTION_NEXT_MONTH = "com.williamyang.smartcalendar.ACTION_NEXT_MONTH";
    public static final String ACTION_TODAY = "com.williamyang.smartcalendar.ACTION_TODAY";
    public static final String ACTION_SELECT_DATE = "com.williamyang.smartcalendar.ACTION_SELECT_DATE";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int id : appWidgetIds) {
            updateWidgetView(context, appWidgetManager, id);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        if (intent == null || intent.getAction() == null) return;
        String action = intent.getAction();

        // 系統約每 30 分鐘發一次更新，順便在背景同步
        if (AppWidgetManager.ACTION_APPWIDGET_UPDATE.equals(action)) {
            final PendingResult pending = goAsync();
            final Context app = context.getApplicationContext();
            new Thread(() -> {
                try {
                    DataSyncHelper.syncNow(app);
                    refreshAllWidgets(app);
                } finally {
                    pending.finish();
                }
            }).start();
            return;
        }

        if (ACTION_PREV_MONTH.equals(action)) {
            StorageHelper.setMonthOffset(context, StorageHelper.getMonthOffset(context) - 1);
            syncAndRefresh(context);
        } else if (ACTION_NEXT_MONTH.equals(action)) {
            StorageHelper.setMonthOffset(context, StorageHelper.getMonthOffset(context) + 1);
            syncAndRefresh(context);
        } else if (ACTION_TODAY.equals(action)) {
            StorageHelper.setMonthOffset(context, 0);
            StorageHelper.setSelectedDate(context, LocalDate.now());
            refreshAllWidgets(context);
        } else if (ACTION_SELECT_DATE.equals(action)) {
            String iso = intent.getStringExtra("date_iso");
            if (iso != null && !iso.isEmpty()) {
                StorageHelper.setSelectedDate(context, LocalDate.parse(iso));
                refreshAllWidgets(context);
            }
        } else if (ACTION_REFRESH.equals(action)) {
            syncAndRefresh(context);
        }
    }

    private static void syncAndRefresh(Context context) {
        new Thread(() -> {
            DataSyncHelper.syncNow(context);
            refreshAllWidgets(context);
        }).start();
    }

    public static void refreshAllWidgets(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        ComponentName cn = new ComponentName(context, SmartCalendarWidgetProvider.class);
        int[] ids = mgr.getAppWidgetIds(cn);
        mgr.notifyAppWidgetViewDataChanged(ids, R.id.widgetAgendaList);
        for (int id : ids) {
            updateWidgetView(context, mgr, id);
        }
    }

    private static PendingIntent broadcastIntent(Context ctx, String action, int reqCode) {
        Intent i = new Intent(ctx, SmartCalendarWidgetProvider.class);
        i.setAction(action);
        return PendingIntent.getBroadcast(
            ctx, reqCode, i,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
    }

    static void updateWidgetView(Context ctx, AppWidgetManager mgr, int appWidgetId) {
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_smart_calendar);
        String style = StorageHelper.getWidgetStyle(ctx);
        boolean isLight = style.endsWith("light");

        int bgRes = R.drawable.widget_bg_glass_dark;
        if ("glass-light".equals(style)) bgRes = R.drawable.widget_bg_glass_light;
        else if ("solid-dark".equals(style)) bgRes = R.drawable.widget_bg_solid_dark;
        else if ("solid-light".equals(style)) bgRes = R.drawable.widget_bg_solid_light;
        views.setInt(R.id.widgetRoot, "setBackgroundResource", bgRes);

        int mainTextColor = Color.parseColor(isLight ? "#0F172A" : "#F8FAFC");
        int subTextColor = Color.parseColor(isLight ? "#475569" : "#CBD5E1");
        int mutedTextColor = Color.parseColor(isLight ? "#94A3B8" : "#64748B");

        LocalDate today = LocalDate.now();
        LocalDate selected = StorageHelper.getSelectedDate(ctx);
        LocalDate firstOfMonth = today.plusMonths(StorageHelper.getMonthOffset(ctx)).withDayOfMonth(1);

        views.setTextViewText(R.id.widgetMonthTitle, firstOfMonth.getMonthValue() + "月");
        views.setTextColor(R.id.widgetMonthTitle, mainTextColor);
        for (int id : new int[]{R.id.widgetPrevMonthBtn, R.id.widgetNextMonthBtn, R.id.widgetAddBtn, R.id.widgetRefreshBtn, R.id.widgetSettingsBtn}) {
            views.setTextColor(id, subTextColor);
        }

        // Weekday headers (Monday-first or Sunday-first)
        int weekStart = StorageHelper.getWeekStart(ctx);
        String[] wkNames = weekStart == 1
            ? new String[]{"週一", "週二", "週三", "週四", "週五", "週六", "週日"}
            : new String[]{"週日", "週一", "週二", "週三", "週四", "週五", "週六"};
        for (int c = 0; c < 7; c++) {
            int hdrId = ctx.getResources().getIdentifier("wk_hdr_" + c, "id", ctx.getPackageName());
            views.setTextViewText(hdrId, wkNames[c]);
            views.setTextColor(hdrId, subTextColor);
        }

        // Collect event/task indicators per date
        Set<String> hidden = StorageHelper.getHiddenCalendars(ctx);
        Map<String, Integer> dateFlags = new HashMap<>(); // bit 1 = event, bit 2 = task, bit 4 = bill
        try {
            JSONArray events = new JSONArray(StorageHelper.getCachedEvents(ctx));
            for (int i = 0; i < events.length(); i++) {
                JSONObject ev = events.optJSONObject(i);
                if (ev == null) continue;
                if (hidden.contains(ev.optString("calendarId", "")) ||
                    hidden.contains(ev.optString("calendarName", ""))) continue;
                String s = ev.optString("startDate", "");
                if (!s.isEmpty()) {
                    int f = dateFlags.getOrDefault(s, 0);
                    f |= ev.optBoolean("isBill", false) ? 4 : 1;
                    dateFlags.put(s, f);
                }
            }
        } catch (Exception ignored) {}

        try {
            JSONArray tasks = new JSONArray(StorageHelper.getCachedTasks(ctx));
            for (int i = 0; i < tasks.length(); i++) {
                JSONObject t = tasks.optJSONObject(i);
                if (t == null || t.optBoolean("completed", false)) continue;
                String due = t.optString("dueDate", "");
                if (!due.isEmpty()) {
                    dateFlags.put(due, dateFlags.getOrDefault(due, 0) | 2);
                }
            }
        } catch (Exception ignored) {}

        // Render 42 cells (6 weeks x 7 days)
        DayOfWeek startDow = weekStart == 1 ? DayOfWeek.MONDAY : DayOfWeek.SUNDAY;
        LocalDate gridStart = firstOfMonth.with(TemporalAdjusters.previousOrSame(startDow));

        for (int idx = 0; idx < 42; idx++) {
            LocalDate d = gridStart.plusDays(idx);
            String iso = d.toString();
            boolean inMonth = d.getMonthValue() == firstOfMonth.getMonthValue();
            boolean isToday = d.equals(today);
            boolean isSel = d.equals(selected) && !isToday;

            int cellId = ctx.getResources().getIdentifier("day_cell_" + idx, "id", ctx.getPackageName());
            int numId = ctx.getResources().getIdentifier("day_num_" + idx, "id", ctx.getPackageName());
            int dot1Id = ctx.getResources().getIdentifier("day_dot1_" + idx, "id", ctx.getPackageName());
            int dot2Id = ctx.getResources().getIdentifier("day_dot2_" + idx, "id", ctx.getPackageName());

            views.setTextViewText(numId, String.valueOf(d.getDayOfMonth()));
            views.setTextViewTextSize(numId, TypedValue.COMPLEX_UNIT_SP,
                12 + StorageHelper.getFontDelta(ctx));
            if (isToday) {
                views.setInt(numId, "setBackgroundResource", R.drawable.day_today_circle);
                views.setTextColor(numId, Color.parseColor("#FBBF24"));
            } else if (isSel) {
                views.setInt(numId, "setBackgroundResource", R.drawable.day_selected_circle);
                views.setTextColor(numId, Color.parseColor("#60A5FA"));
            } else {
                views.setInt(numId, "setBackgroundResource", 0);
                views.setTextColor(numId, inMonth ? mainTextColor : mutedTextColor);
            }

            int flags = dateFlags.getOrDefault(iso, 0);
            if ((flags & 1) != 0) {
                views.setViewVisibility(dot1Id, View.VISIBLE);
                views.setImageViewResource(dot1Id, R.drawable.dot_red);
            } else if ((flags & 4) != 0) {
                views.setViewVisibility(dot1Id, View.VISIBLE);
                views.setImageViewResource(dot1Id, R.drawable.dot_amber);
            } else {
                views.setViewVisibility(dot1Id, View.GONE);
            }

            if ((flags & 2) != 0) {
                views.setViewVisibility(dot2Id, View.VISIBLE);
                views.setImageViewResource(dot2Id, R.drawable.dot_green);
            } else if ((flags & 1) != 0 && (flags & 4) != 0) {
                views.setViewVisibility(dot2Id, View.VISIBLE);
                views.setImageViewResource(dot2Id, R.drawable.dot_amber);
            } else {
                views.setViewVisibility(dot2Id, View.GONE);
            }

            Intent selIntent = new Intent(ctx, SmartCalendarWidgetProvider.class);
            selIntent.setAction(ACTION_SELECT_DATE);
            selIntent.putExtra("date_iso", iso);
            PendingIntent selPi = PendingIntent.getBroadcast(
                ctx, 1000 + idx, selIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );
            views.setOnClickPendingIntent(cellId, selPi);
        }

        // Top action intents
        views.setOnClickPendingIntent(R.id.widgetMonthTitle, broadcastIntent(ctx, ACTION_TODAY, 100));
        views.setOnClickPendingIntent(R.id.widgetPrevMonthBtn, broadcastIntent(ctx, ACTION_PREV_MONTH, 101));
        views.setOnClickPendingIntent(R.id.widgetNextMonthBtn, broadcastIntent(ctx, ACTION_NEXT_MONTH, 102));
        views.setOnClickPendingIntent(R.id.widgetRefreshBtn, broadcastIntent(ctx, ACTION_REFRESH, 103));

        Intent openApp = new Intent(ctx, MainActivity.class);
        PendingIntent appPi = PendingIntent.getActivity(
            ctx, 200, openApp,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widgetSettingsBtn, appPi);

        Intent openWebAdd = new Intent(Intent.ACTION_VIEW,
            Uri.parse("https://handsomewilliamyang.github.io/smart-calendar-extension/"));
        PendingIntent addPi = PendingIntent.getActivity(
            ctx, 201, openWebAdd,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widgetAddBtn, addPi);

        views.setTextViewText(R.id.widgetStatus, StorageHelper.getStatusLine(ctx));
        views.setTextColor(R.id.widgetStatus, subTextColor);

        // Bind bottom agenda ListView
        Intent svcIntent = new Intent(ctx, SmartCalendarWidgetService.class);
        svcIntent.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId);
        svcIntent.setData(Uri.parse(svcIntent.toUri(Intent.URI_INTENT_SCHEME)));
        views.setRemoteAdapter(R.id.widgetAgendaList, svcIntent);
        views.setEmptyView(R.id.widgetAgendaList, R.id.widgetEmptyView);
        views.setPendingIntentTemplate(R.id.widgetAgendaList, addPi);

        mgr.updateAppWidget(appWidgetId, views);
    }
}
