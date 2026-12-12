package com.williamyang.smartcalendar;

import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.Set;

public class SmartCalendarWidgetService extends RemoteViewsService {
    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        return new AgendaRemoteViewsFactory(getApplicationContext());
    }

    private static final class RowItem {
        final String sortKey;
        final String dateKey;
        final String title;
        final String meta;
        final String timeBadge;
        final int colorInt;
        final int badgeTextColor;

        RowItem(String sortKey, String dateKey, String title, String meta, String timeBadge, int colorInt, int badgeTextColor) {
            this.sortKey = sortKey;
            this.dateKey = dateKey;
            this.title = title;
            this.meta = meta;
            this.timeBadge = timeBadge;
            this.colorInt = colorInt;
            this.badgeTextColor = badgeTextColor;
        }
    }

    private static final class AgendaRemoteViewsFactory implements RemoteViewsFactory {
        private final Context ctx;
        private final List<RowItem> items = new ArrayList<>();
        private SmartCalendarWidgetProvider.WidgetTheme theme;

        AgendaRemoteViewsFactory(Context ctx) {
            this.ctx = ctx;
        }

        @Override
        public void onCreate() {}

        @Override
        public void onDataSetChanged() {
            items.clear();
            JSONObject settings = StorageHelper.getJsonObject(ctx, StorageHelper.KEY_SETTINGS);
            theme = SmartCalendarWidgetProvider.resolveWidgetTheme(settings);

            if (!StorageHelper.isConfigured(ctx)) {
                items.add(new RowItem(
                        "0", "",
                        "點此連結 Google 行事曆",
                        "開啟 App → ⚙️ 設定貼上 GAS 網址與 Token，小工具即自動同步",
                        "設定",
                        Color.parseColor("#F59E0B"),
                        theme.isLight ? Color.parseColor("#B45309") : Color.parseColor("#FDE68A")
                ));
                return;
            }

            Calendar today = Calendar.getInstance();
            String todayKey = StorageHelper.formatDateKey(today);

            Calendar tomorrow = (Calendar) today.clone();
            tomorrow.add(Calendar.DAY_OF_MONTH, 1);
            String tomorrowKey = StorageHelper.formatDateKey(tomorrow);

            Calendar endLimit = (Calendar) today.clone();
            endLimit.add(Calendar.DAY_OF_MONTH, 7);
            String endLimitKey = StorageHelper.formatDateKey(endLimit);

            Set<String> hiddenCals = StorageHelper.getHiddenCalendars(settings);
            Map<String, String> colorOverrides = StorageHelper.getColorOverrides(settings);

            // 1. 行事曆與繳費事件（今天 + 未來 7 天）
            List<JSONObject> events = StorageHelper.getAllCachedEvents(ctx);
            for (JSONObject ev : events) {
                String calId = ev.optString("calendarId", "");
                String calName = ev.optString("calendarName", "");
                if (hiddenCals.contains(calId) || hiddenCals.contains(calName)) continue;

                String startDate = ev.optString("startDate", "");
                String endDate = ev.optString("endDate", startDate);
                if (startDate.isEmpty()) continue;
                if (endDate.isEmpty() || endDate.compareTo(startDate) < 0) endDate = startDate;

                String effectiveDate;
                if (todayKey.compareTo(startDate) >= 0 && todayKey.compareTo(endDate) <= 0) {
                    effectiveDate = todayKey;
                } else if (startDate.compareTo(todayKey) > 0 && startDate.compareTo(endLimitKey) <= 0) {
                    effectiveDate = startDate;
                } else {
                    continue;
                }

                boolean isBill = ev.optBoolean("isBill", false);
                boolean isAllDay = ev.optBoolean("isAllDay", false);
                String title = ev.optString("title", "(無標題)");
                String location = ev.optString("location", "");
                String startTime = ev.optString("startTime", "");

                String datePrefix = formatDatePrefix(effectiveDate, todayKey, tomorrowKey);
                StringBuilder meta = new StringBuilder();
                if (!datePrefix.isEmpty()) meta.append(datePrefix);
                if (!location.isEmpty()) {
                    if (meta.length() > 0) meta.append(" · ");
                    meta.append("📍 ").append(location);
                } else if (!calName.isEmpty()) {
                    if (meta.length() > 0) meta.append(" · ");
                    meta.append(calName);
                }

                String badge;
                if (isBill) {
                    badge = "繳費";
                } else if (isAllDay || startTime.isEmpty()) {
                    badge = "全天";
                } else {
                    badge = startTime;
                }

                int colorInt = StorageHelper.parseColorSafe(
                        StorageHelper.resolveEventColorHex(ev, colorOverrides),
                        isBill ? Color.parseColor("#DC2626") : Color.parseColor("#3B82F6")
                );
                int badgeTextColor;
                if (theme.isLight) {
                    badgeTextColor = isBill ? Color.parseColor("#B91C1C") : Color.parseColor("#1D4ED8");
                } else {
                    badgeTextColor = isBill ? Color.parseColor("#FCA5A5") : Color.parseColor("#93C5FD");
                }

                String priority = isBill ? "0" : (isAllDay ? "1" : "2");
                String sortKey = effectiveDate + "|" + priority + "|" + (startTime.isEmpty() ? "00:00" : startTime);

                items.add(new RowItem(sortKey, effectiveDate, title, meta.toString(), badge, colorInt, badgeTextColor));
            }

            // 2. Google Tasks（未完成：逾期 / 今日 / 未來 7 天）
            List<JSONObject> tasks = StorageHelper.getAllCachedTasks(ctx);
            for (JSONObject t : tasks) {
                if (t.optBoolean("completed", false)) continue;
                String due = t.optString("dueDate", "");
                if (due.isEmpty()) continue;
                if (due.compareTo(endLimitKey) > 0) continue;

                boolean isOverdue = due.compareTo(todayKey) < 0;
                String effectiveDate = isOverdue ? todayKey : due;
                String title = "☐ " + t.optString("title", "");
                String listTitle = t.optString("taskListTitle", "Google Tasks");

                String meta;
                if (isOverdue) {
                    meta = "逾期 " + due.substring(5).replace('-', '/') + " · " + listTitle;
                } else {
                    String prefix = formatDatePrefix(due, todayKey, tomorrowKey);
                    meta = prefix.isEmpty() ? listTitle : (prefix + " · " + listTitle);
                }

                int badgeColor;
                if (theme.isLight) {
                    badgeColor = isOverdue ? Color.parseColor("#B45309") : Color.parseColor("#047857");
                } else {
                    badgeColor = isOverdue ? Color.parseColor("#FDE68A") : Color.parseColor("#6EE7B7");
                }

                String sortKey = effectiveDate + "|3|" + due;
                items.add(new RowItem(
                        sortKey,
                        effectiveDate,
                        title,
                        meta,
                        isOverdue ? "逾期" : "待辦",
                        isOverdue ? Color.parseColor("#F59E0B") : Color.parseColor("#10B981"),
                        badgeColor
                ));
            }

            Collections.sort(items, (a, b) -> a.sortKey.compareTo(b.sortKey));
            if (items.size() > 25) {
                items.subList(25, items.size()).clear();
            }
        }

        private static String formatDatePrefix(String dateKey, String todayKey, String tomorrowKey) {
            if (dateKey.equals(todayKey)) return "今天";
            if (dateKey.equals(tomorrowKey)) return "明天";
            if (dateKey.length() >= 10) {
                return dateKey.substring(5).replace('-', '/');
            }
            return dateKey;
        }

        @Override
        public void onDestroy() {
            items.clear();
        }

        @Override
        public int getCount() {
            return items.size();
        }

        @Override
        public RemoteViews getViewAt(int position) {
            if (position < 0 || position >= items.size()) return null;
            RowItem item = items.get(position);
            SmartCalendarWidgetProvider.WidgetTheme t = theme != null
                    ? theme
                    : SmartCalendarWidgetProvider.resolveWidgetTheme(null);

            RemoteViews rv = new RemoteViews(ctx.getPackageName(), R.layout.widget_agenda_item);
            rv.setInt(R.id.itemRoot, "setBackgroundResource", t.cardRes);
            rv.setInt(R.id.itemColorBar, "setBackgroundColor", item.colorInt);
            rv.setTextViewText(R.id.itemTitle, item.title);
            rv.setTextColor(R.id.itemTitle, t.primaryText);
            rv.setTextViewText(R.id.itemMeta, item.meta);
            rv.setTextColor(R.id.itemMeta, t.secondaryText);
            rv.setTextViewText(R.id.itemTime, item.timeBadge);
            rv.setInt(R.id.itemTime, "setBackgroundResource", t.badgeBgRes);
            rv.setTextColor(R.id.itemTime, item.badgeTextColor);

            Intent fillIn = new Intent();
            if (!item.dateKey.isEmpty()) {
                fillIn.putExtra(MainActivity.EXTRA_DATE, item.dateKey);
            }
            rv.setOnClickFillInIntent(R.id.itemRoot, fillIn);
            return rv;
        }

        @Override
        public RemoteViews getLoadingView() {
            return null;
        }

        @Override
        public int getViewTypeCount() {
            return 1;
        }

        @Override
        public long getItemId(int position) {
            return position;
        }

        @Override
        public boolean hasStableIds() {
            return false;
        }
    }
}
