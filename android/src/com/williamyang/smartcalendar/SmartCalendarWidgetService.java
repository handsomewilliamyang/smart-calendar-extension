package com.williamyang.smartcalendar;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.util.TypedValue;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;
import org.json.JSONArray;
import org.json.JSONObject;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Set;

public class SmartCalendarWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new UpcomingAgendaFactory(this.getApplicationContext());
    }

    static class RowItem {
        String dateIso;
        String dateLabel;
        boolean isTodayDate;
        String title;
        String timeRange;
        String countdown;
        int barRes;
        String sortKey;
    }

    static class UpcomingAgendaFactory implements RemoteViewsFactory {
        private final Context ctx;
        private final List<RowItem> rows = new ArrayList<>();

        UpcomingAgendaFactory(Context ctx) {
            this.ctx = ctx;
        }

        private static String shortWeek(DayOfWeek dow) {
            switch (dow) {
                case MONDAY: return "週一";
                case TUESDAY: return "週二";
                case WEDNESDAY: return "週三";
                case THURSDAY: return "週四";
                case FRIDAY: return "週五";
                case SATURDAY: return "週六";
                default: return "週日";
            }
        }

        private static String formatDateCol(LocalDate d, LocalDate today) {
            if (d.equals(today)) return "本日";
            if (d.equals(today.plusDays(1))) return "明";
            return shortWeek(d.getDayOfWeek()) + " " + d.getDayOfMonth();
        }

        private static String formatCountdown(LocalDate d, String startTime, LocalDateTime now) {
            if (startTime == null || startTime.isEmpty()) return "";
            try {
                LocalTime lt = LocalTime.parse(startTime.length() == 4 ? "0" + startTime : startTime);
                LocalDateTime target = LocalDateTime.of(d, lt);
                long mins = Duration.between(now, target).toMinutes();
                if (mins > 0 && mins <= 24 * 60) {
                    long h = mins / 60;
                    long m = mins % 60;
                    return h > 0 ? ("in " + h + "h " + m + "m") : ("in " + m + "m");
                }
            } catch (Exception ignored) {}
            return "";
        }

        @Override public void onCreate() {}

        @Override
        public void onDataSetChanged() {
            rows.clear();
            LocalDate today = LocalDate.now();
            LocalDate selected = StorageHelper.getSelectedDate(ctx);
            LocalDate startRange = selected.isBefore(today) ? selected : today;
            LocalDate endRange = startRange.plusDays(StorageHelper.getAgendaDays(ctx));
            LocalDateTime now = LocalDateTime.now();
            Set<String> hidden = StorageHelper.getHiddenCalendars(ctx);

            try {
                JSONArray events = new JSONArray(StorageHelper.getCachedEvents(ctx));
                for (int i = 0; i < events.length(); i++) {
                    JSONObject ev = events.optJSONObject(i);
                    if (ev == null) continue;
                    if (hidden.contains(ev.optString("calendarId", "")) ||
                        hidden.contains(ev.optString("calendarName", ""))) continue;

                    String sIso = ev.optString("startDate", "");
                    if (sIso.isEmpty()) continue;
                    LocalDate evDate = LocalDate.parse(sIso);
                    if (evDate.isBefore(startRange) || evDate.isAfter(endRange)) continue;

                    RowItem item = new RowItem();
                    item.dateIso = sIso;
                    item.isTodayDate = evDate.equals(today);
                    item.dateLabel = formatDateCol(evDate, today);
                    item.title = ev.optString("title", "(無標題)");

                    boolean allDay = ev.optBoolean("isAllDay", false);
                    String st = ev.optString("startTime", "");
                    String et = ev.optString("endTime", "");
                    if (allDay || st.isEmpty()) {
                        item.timeRange = "全天";
                        item.sortKey = sIso + "_00:00";
                    } else {
                        item.timeRange = et.isEmpty() ? st : (st + " - " + et);
                        item.sortKey = sIso + "_" + st;
                    }
                    item.countdown = evDate.equals(today) ? formatCountdown(evDate, st, now) : "";
                    item.barRes = ev.optBoolean("isBill", false)
                        ? R.drawable.agenda_bar_amber
                        : R.drawable.agenda_bar_red;
                    rows.add(item);
                }
            } catch (Exception ignored) {}

            try {
                JSONArray tasks = new JSONArray(StorageHelper.getCachedTasks(ctx));
                for (int i = 0; i < tasks.length(); i++) {
                    JSONObject t = tasks.optJSONObject(i);
                    if (t == null || t.optBoolean("completed", false)) continue;
                    String due = t.optString("dueDate", "");
                    if (due.isEmpty()) continue;
                    LocalDate dueDate = LocalDate.parse(due);
                    LocalDate displayDate = dueDate.isBefore(today) ? today : dueDate;
                    if (displayDate.isBefore(startRange) || displayDate.isAfter(endRange)) continue;

                    RowItem item = new RowItem();
                    item.dateIso = displayDate.toString();
                    item.isTodayDate = displayDate.equals(today);
                    item.dateLabel = formatDateCol(displayDate, today);
                    item.title = "☐ " + t.optString("title", "待辦事項");
                    item.timeRange = dueDate.isBefore(today) ? "逾期" : "待辦";
                    item.countdown = "";
                    item.barRes = R.drawable.agenda_bar_green;
                    item.sortKey = item.dateIso + "_23:59";
                    rows.add(item);
                }
            } catch (Exception ignored) {}

            Collections.sort(rows, Comparator.comparing(r -> r.sortKey));

            int max = StorageHelper.getAgendaCount(ctx);
            if (max > 0 && rows.size() > max) rows.subList(max, rows.size()).clear();

            // Hide repeated date labels on consecutive rows of the same date (exact same clean look as 1506.png)
            String prevIso = "";
            for (RowItem r : rows) {
                if (r.dateIso.equals(prevIso)) {
                    r.dateLabel = "";
                } else {
                    prevIso = r.dateIso;
                }
            }
        }

        @Override public void onDestroy() { rows.clear(); }
        @Override public int getCount() { return rows.size(); }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= rows.size()) return null;
            RowItem r = rows.get(position);
            String style = StorageHelper.getWidgetStyle(ctx);
            boolean isLight = style.endsWith("light");

            RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.widget_agenda_item);
            rv.setTextViewText(R.id.agendaDateCol, r.dateLabel);
            rv.setTextColor(R.id.agendaDateCol,
                r.isTodayDate
                    ? Color.parseColor(isLight ? "#D97706" : "#FBBF24")
                    : Color.parseColor(isLight ? "#475569" : "#CBD5E1"));

            rv.setImageViewResource(R.id.agendaColorBar, r.barRes);

            rv.setTextViewText(R.id.agendaTitleCol, r.title);
            rv.setTextColor(R.id.agendaTitleCol,
                Color.parseColor(isLight ? "#0F172A" : "#F8FAFC"));

            rv.setTextViewText(R.id.agendaCountdownCol, r.countdown);
            rv.setTextViewText(R.id.agendaTimeCol, r.timeRange);
            rv.setTextColor(R.id.agendaTimeCol,
                Color.parseColor(isLight ? "#334155" : "#E2E8F0"));

            int delta = StorageHelper.getFontDelta(ctx);
            rv.setTextViewTextSize(R.id.agendaDateCol, TypedValue.COMPLEX_UNIT_SP, 11 + delta);
            rv.setTextViewTextSize(R.id.agendaTitleCol, TypedValue.COMPLEX_UNIT_SP, 13 + delta);
            rv.setTextViewTextSize(R.id.agendaCountdownCol, TypedValue.COMPLEX_UNIT_SP, 10 + delta);
            rv.setTextViewTextSize(R.id.agendaTimeCol, TypedValue.COMPLEX_UNIT_SP, 11 + delta);

            rv.setOnClickFillInIntent(R.id.agendaRowRoot, new Intent());
            return rv;
        }

        @Override public RemoteViews getLoadingView() { return null; }
        @Override public int getViewTypeCount() { return 1; }
        @Override public long getItemId(int position) { return position; }
        @Override public boolean hasStableIds() { return true; }
    }
}
