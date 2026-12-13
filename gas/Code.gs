/**
 * Smart Calendar 側邊月曆 - Google Apps Script 後端
 *
 * 功能：
 * 1. 讀取你的 Google Calendar 行程（支援多日曆、全天事件、時間事件）
 * 2. 讀取 / 新增 / 勾選 / 刪除 Google Tasks 待辦事項
 * 3. 自動掃描 Gmail 帳單信件，解析繳費截止日與金額並自動填入 Google Calendar（含防重複機制）
 * 4. 提供安全 Token 驗證的 Web App API 給 Chrome Side Panel 擴充功能使用
 *
 * 首次設定步驟：
 * 1. 修改下方 CONFIG.API_TOKEN 為你自己設定的密鑰（英數皆可）
 * 2. 在左側「服務 (+)」中新增「Google Tasks API」(識別碼維持預設 Tasks)
 * 3. 在編輯器上方選擇 `setupDailyTrigger` 並點擊「執行」完成授權與每日自動掃描排程
 * 4. 點擊右上角「部署」→「新增部署作業」→ 類型選「網頁應用程式」
 *    - 執行身分：我 (你的帳號)
 *    - 誰可以存取：所有人 (程式內已用 API_TOKEN 保護，只有你插件裡的密鑰才能存取)
 * 5. 複製部署後的網頁應用程式網址 (https://script.google.com/macros/s/.../exec) 貼到 Chrome 插件設定即可！
 */

const API_VERSION = '2.2.0';

const CONFIG = {
  // 請改成你自己的專屬密鑰（並與 Chrome 插件設定一致）
  API_TOKEN: 'CHANGE_ME_TO_YOUR_SECRET_TOKEN',

  // 繳費事件要寫入的日曆名稱；留空 '' 代表寫入你的主要日曆 (Primary Calendar)
  BILL_CALENDAR_NAME: '',

  // 掃描最近幾天的 Gmail 帳單信件
  GMAIL_LOOKBACK_DAYS: 30,

  // 繳費事件標記前綴
  BILL_TITLE_PREFIX: '💳 [繳費] ',

  // 最多保留多少筆已處理信件 ID（避免重複建立）
  MAX_STORED_MSG_IDS: 400,

  // 自動整理建立的 Gmail 標籤前綴
  MAIL_LABEL_PREFIX: 'SmartMail/',

  // 選填：也可直接填在 Chrome 擴充功能設定內，或填在此處作為後端預設 Gemini API Key
  GEMINI_API_KEY: '',

  // 預設使用的 Gemini 模型
  GEMINI_MODEL: 'gemini-2.5-flash'
};

// 常見台灣銀行、電信、公用事業與稅費關鍵字對照
const KNOWN_ISSUERS = [
  { pattern: /國泰世華|cathaybk/i, name: '國泰世華' },
  { pattern: /玉山銀行|玉山信用卡|esunbank/i, name: '玉山銀行' },
  { pattern: /台新銀行|台新信用卡|Richart|taishin/i, name: '台新銀行' },
  { pattern: /中國信託|中信卡|ctbcbank/i, name: '中國信託' },
  { pattern: /台北富邦|富邦銀行|fubon/i, name: '台北富邦' },
  { pattern: /永豐銀行|大戶|sinopac/i, name: '永豐銀行' },
  { pattern: /聯邦銀行|ubot/i, name: '聯邦銀行' },
  { pattern: /華南銀行|hncb/i, name: '華南銀行' },
  { pattern: /第一銀行|firstbank/i, name: '第一銀行' },
  { pattern: /兆豐銀行|megabank/i, name: '兆豐銀行' },
  { pattern: /星展銀行|dbs/i, name: '星展銀行' },
  { pattern: /滙豐|匯豐|hsbc/i, name: '滙豐銀行' },
  { pattern: /渣打|sc\.com/i, name: '渣打銀行' },
  { pattern: /美國運通|americanexpress|amex/i, name: '美國運通' },
  { pattern: /彰化銀行|chb/i, name: '彰化銀行' },
  { pattern: /合作金庫|tcb/i, name: '合作金庫' },
  { pattern: /台灣電力|台電|電費/i, name: '台電電費' },
  { pattern: /臺北自來水|台北自來水|台灣自來水|水費/i, name: '自來水費' },
  { pattern: /大台北瓦斯|欣欣天然氣|瓦斯費|天然氣費/i, name: '天然氣費' },
  { pattern: /中華電信|cht\.com/i, name: '中華電信' },
  { pattern: /台灣大哥大|台哥大|taiwanmobile/i, name: '台灣大哥大' },
  { pattern: /遠傳電信|fetnet/i, name: '遠傳電信' },
  { pattern: /凱擘|kbro|中嘉|homeplus/i, name: '寬頻/第四台' },
  { pattern: /健保費|全民健康保險/i, name: '健保費' },
  { pattern: /牌照稅/i, name: '使用牌照稅' },
  { pattern: /燃料費|汽車燃料/i, name: '汽機車燃料費' },
  { pattern: /房屋稅/i, name: '房屋稅' },
  { pattern: /地價稅/i, name: '地價稅' },
  { pattern: /停車費|etag|遠通電收/i, name: '停車/eTag費' }
];

/* ============================================================================
 * Web App HTTP API 入口
 * ========================================================================== */

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    verifyToken_(params.token);

    const action = params.action || 'ping';

    if (action === 'ping') {
      return jsonResponse_({
        ok: true,
        apiVersion: API_VERSION,
        email: Session.getActiveUser().getEmail() || 'authorized',
        timeZone: Session.getScriptTimeZone(),
        tasksEnabled: isTasksServiceEnabled_(),
        serverTime: new Date().toISOString()
      });
    }

    if (action === 'getMonthData') {
      const startStr = params.start;
      const endStr = params.end;
      if (!startStr || !endStr) {
        throw new Error('缺少 start 或 end 參數 (格式 YYYY-MM-DD)');
      }
      const calPayload = getCalendarEvents_(startStr, endStr);
      const tasksPayload = getGoogleTasks_();
      const lastScan = PropertiesService.getScriptProperties().getProperty('LAST_BILL_SCAN_AT') || null;

      return jsonResponse_({
        ok: true,
        apiVersion: API_VERSION,
        timeZone: Session.getScriptTimeZone(),
        calendars: calPayload.calendars,
        events: calPayload.events,
        taskLists: tasksPayload.taskLists,
        tasks: tasksPayload.tasks,
        tasksEnabled: tasksPayload.enabled,
        tasksError: tasksPayload.error || null,
        lastBillScanAt: lastScan
      });
    }

    if (action === 'searchEvents') {
      const q = String(params.q || '').trim();
      if (!q) {
        return jsonResponse_({ ok: true, apiVersion: API_VERSION, events: [] });
      }
      const matched = searchCalendarEvents_(q);
      return jsonResponse_({ ok: true, apiVersion: API_VERSION, events: matched });
    }

    if (action === 'getMailList') {
      const limit = Math.min(50, Math.max(1, Number(params.limit) || 25));
      const folder = String(params.folder || 'inbox');
      const q = String(params.q || '').trim();
      const mailPayload = getGmailList_(limit, folder, q);
      return jsonResponse_({
        ok: true,
        apiVersion: API_VERSION,
        provider: 'gmail',
        ...mailPayload
      });
    }

    if (action === 'getMailDetail') {
      const messageId = String(params.messageId || '').trim();
      if (!messageId) {
        throw new Error('缺少 messageId 參數');
      }
      const detail = getGmailDetail_(messageId);
      return jsonResponse_({
        ok: true,
        apiVersion: API_VERSION,
        message: detail
      });
    }

    throw new Error('未知的 GET action: ' + action);
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

function doPost(e) {
  try {
    const raw = e && e.postData && e.postData.contents ? e.postData.contents : '{}';
    const body = JSON.parse(raw);
    verifyToken_(body.token);

    const action = body.action;

    if (action === 'syncBills') {
      const result = scanGmailBillsAndAddToCalendar();
      return jsonResponse_({ ok: true, ...result });
    }

    if (action === 'createEvent') {
      const created = createCalendarEvent_(body);
      return jsonResponse_({ ok: true, event: created });
    }

    if (action === 'updateEvent') {
      const updated = updateCalendarEvent_(body);
      return jsonResponse_({ ok: true, event: updated });
    }

    if (action === 'deleteEvent') {
      deleteCalendarEvent_(body);
      return jsonResponse_({ ok: true });
    }

    if (action === 'createTask') {
      const created = createGoogleTask_(body);
      return jsonResponse_({ ok: true, task: created });
    }

    if (action === 'updateTask') {
      const updated = updateGoogleTask_(body);
      return jsonResponse_({ ok: true, task: updated });
    }

    if (action === 'postponeTasks') {
      const count = postponeGoogleTasks_(body.items, body.dueDate);
      return jsonResponse_({ ok: true, updatedCount: count });
    }

    if (action === 'toggleTask') {
      const updated = toggleGoogleTask_(body.taskListId, body.taskId, body.completed);
      return jsonResponse_({ ok: true, task: updated });
    }

    if (action === 'deleteTask') {
      deleteGoogleTask_(body.taskListId, body.taskId);
      return jsonResponse_({ ok: true });
    }

    if (action === 'mailAction') {
      const res = executeGmailAction_(body);
      return jsonResponse_({ ok: true, ...res });
    }

    if (action === 'sendMail') {
      const res = sendGmailMessage_(body);
      return jsonResponse_({ ok: true, ...res });
    }

    if (action === 'organizeMail') {
      const res = organizeGmailInbox_(body.options || {});
      return jsonResponse_({ ok: true, ...res });
    }

    if (action === 'importExternalBill') {
      const res = importExternalBillToCalendar_(body);
      return jsonResponse_({ ok: true, ...res });
    }

    if (action === 'aiAnalyzeMail') {
      const res = aiAnalyzeMailWithGemini_(body);
      return jsonResponse_({ ok: true, analysis: res });
    }

    if (action === 'aiDraftReply') {
      const res = aiDraftReplyWithGemini_(body);
      return jsonResponse_({ ok: true, draft: res });
    }

    throw new Error('未知的 POST action: ' + action);
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message || String(err) });
  }
}

function verifyToken_(token) {
  if (!CONFIG.API_TOKEN || CONFIG.API_TOKEN === 'CHANGE_ME_TO_YOUR_SECRET_TOKEN') {
    throw new Error('請先在 GAS Code.gs 中設定自訂的 CONFIG.API_TOKEN');
  }
  if (!token || token !== CONFIG.API_TOKEN) {
    throw new Error('Unauthorized: API Token 驗證失敗');
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ============================================================================
 * Google Calendar 讀寫
 * ========================================================================== */

function getCalendarEvents_(startStr, endStr) {
  const tz = Session.getScriptTimeZone();
  const startDate = parseLocalDate_(startStr);
  const endDate = parseLocalDate_(endStr);
  // 包含結束日整天
  endDate.setHours(23, 59, 59, 999);

  // 讀取帳號內全部日曆（不因 isHidden 過濾，讓插件內自由勾選顯示或寫入）
  const calendars = CalendarApp.getAllCalendars();

  const calendarList = calendars.map(function (cal) {
    let isPrimary = false;
    let writable = false;
    try {
      isPrimary = cal.isMyPrimaryCalendar();
    } catch (e) {}
    try {
      writable = cal.isOwnedByMe();
    } catch (e) {}
    return {
      id: cal.getId(),
      name: cal.getName(),
      color: cal.getColor() || '#2563eb',
      writable: writable,
      isPrimary: isPrimary
    };
  });

  // 排序：主要日曆優先 → 我的可寫入日曆 → 其他訂閱日曆
  calendarList.sort(function (a, b) {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    if (a.writable !== b.writable) return a.writable ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  // 尋找系統的 Birthdays 日曆顏色（新版 Google Calendar 會把生日事件存在主日曆內，需改用 Birthdays 顏色）
  const existingBirthdaysCal = calendarList.find(function (c) {
    return /#contacts@group\.v\.calendar\.google\.com/i.test(c.id) || /^Birthdays$|^生日$/i.test(c.name);
  });
  const birthdaysMeta = existingBirthdaysCal
    ? { id: existingBirthdaysCal.id, name: existingBirthdaysCal.name, color: existingBirthdaysCal.color || '#8e24aa' }
    : { id: '__birthdays__', name: 'Birthdays', color: '#8e24aa' };
  let foundVirtualBirthday = false;

  const results = [];
  const seenKeys = {};

  calendars.forEach(function (cal) {
    const calId = cal.getId();
    const calName = cal.getName();
    const calColor = cal.getColor() || '#2563eb';
    let isPrimaryCal = false;
    try {
      isPrimaryCal = cal.isMyPrimaryCalendar();
    } catch (e) {}
    const isBirthdaysCal =
      /#contacts@group\.v\.calendar\.google\.com/i.test(calId) || /^Birthdays$|^生日$/i.test(calName);

    let events = [];

    try {
      events = cal.getEvents(startDate, endDate);
    } catch (e) {
      return;
    }

    events.forEach(function (ev) {
      const evId = ev.getId();
      const startTime = ev.getStartTime();
      const endTime = ev.getEndTime();
      const dedupeKey = calId + '|' + evId + '|' + startTime.getTime();
      if (seenKeys[dedupeKey]) return;
      seenKeys[dedupeKey] = true;

      const isAllDay = ev.isAllDayEvent();
      const title = ev.getTitle() || '(無標題)';
      const desc = ev.getDescription() || '';
      const location = ev.getLocation() || '';

      let startDateKey = formatDateKey_(startTime, tz);
      let endDateKey = formatDateKey_(endTime, tz);

      if (isAllDay) {
        // GAS 全天事件的 endTime 是隔天 00:00（exclusive），減去 1 秒取得實際包含的最後一天
        const inclusiveEnd = new Date(endTime.getTime() - 1000);
        endDateKey = formatDateKey_(inclusiveEnd, tz);
        if (endDateKey < startDateKey) endDateKey = startDateKey;
      }

      const isBill =
        title.indexOf('[繳費]') !== -1 ||
        title.indexOf('💳') !== -1 ||
        desc.indexOf('[bill-msg-id:') !== -1 ||
        /繳費|繳款截止|帳單到期/.test(title);

      const isBirthday = !isBill && isGoogleBirthdayEvent_(ev, isBirthdaysCal, isPrimaryCal, isAllDay, title, location);

      const amountMatch = (title + ' ' + desc).match(/(?:NT\$?|TWD|\$)\s*([\d,]+(?:\.\d{1,2})?)/i);
      const gmailMatch = desc.match(/https:\/\/mail\.google\.com\/mail\/[^\s)]+/);

      // 生日事件歸入 Birthdays 並使用 Birthdays 顏色（避免被主日曆的紅色蓋掉）
      let effectiveCalId = calId;
      let effectiveCalName = calName;
      let effectiveCalColor = calColor;
      if (isBirthday) {
        effectiveCalId = birthdaysMeta.id;
        effectiveCalName = birthdaysMeta.name;
        effectiveCalColor = birthdaysMeta.color;
        if (!existingBirthdaysCal) {
          foundVirtualBirthday = true;
        }
      }

      // 優先採用單一事件自訂顏色，否則沿用所屬日曆的原始顏色
      const evColorId = ev.getColor() || '';
      const resolvedColor = resolveEventColorHex_(evColorId, effectiveCalColor, isBill);

      let isRecurring = false;
      try {
        isRecurring = Boolean(ev.isRecurringEvent());
      } catch (e) {}

      let popupReminders = [];
      try {
        const rawRem = ev.getPopupReminders();
        if (Array.isArray(rawRem)) {
          popupReminders = rawRem.filter(function (m) {
            return typeof m === 'number' && !isNaN(m) && m >= 0;
          });
        }
      } catch (e) {}

      results.push({
        id: evId,
        calendarId: effectiveCalId,
        sourceCalendarId: calId,
        calendarName: effectiveCalName,
        color: resolvedColor,
        calendarColor: effectiveCalColor,
        eventColorId: evColorId,
        title: title,
        description: desc,
        location: location,
        isAllDay: isAllDay,
        startDate: startDateKey,
        endDate: endDateKey,
        startTime: isAllDay ? null : Utilities.formatDate(startTime, tz, 'HH:mm'),
        endTime: isAllDay ? null : Utilities.formatDate(endTime, tz, 'HH:mm'),
        startIso: startTime.toISOString(),
        endIso: endTime.toISOString(),
        isRecurring: isRecurring,
        popupReminders: popupReminders,
        isBill: isBill,
        isBirthday: isBirthday,
        billAmount: amountMatch ? amountMatch[1] : null,
        gmailUrl: gmailMatch ? gmailMatch[0] : null
      });
    });
  });

  // 若偵測到存在主日曆內的 Google 生日事件，將 Birthdays 加入可篩選日曆清單
  if (foundVirtualBirthday && !existingBirthdaysCal) {
    calendarList.push({
      id: birthdaysMeta.id,
      name: birthdaysMeta.name,
      color: birthdaysMeta.color,
      writable: false,
      isPrimary: false
    });
  }

  // 排序：日期 → 繳費優先 → 全天 → 開始時間
  results.sort(function (a, b) {
    if (a.startDate !== b.startDate) return a.startDate.localeCompare(b.startDate);
    if (a.isBill !== b.isBill) return a.isBill ? -1 : 1;
    if (a.isAllDay !== b.isAllDay) return a.isAllDay ? -1 : 1;
    return (a.startTime || '').localeCompare(b.startTime || '');
  });

  return {
    calendars: calendarList,
    events: results
  };
}

function isGoogleBirthdayEvent_(ev, isBirthdaysCal, isPrimaryCal, isAllDay, title, location) {
  if (isBirthdaysCal) return true;
  try {
    if (typeof ev.getEventType === 'function' && String(ev.getEventType()).toUpperCase() === 'BIRTHDAY') {
      return true;
    }
  } catch (e) {}

  // 新版 Google Calendar 會在主日曆建立全天無地點的生日事件
  if (isPrimaryCal && isAllDay && !location) {
    if (/生日|birthday|🎂/i.test(title) && !/聚餐|派對|吃飯|慶生|禮物|蛋糕|party|dinner|lunch/i.test(title)) {
      return true;
    }
  }
  return false;
}

// Google Calendar 官方單一事件 11 色對照表
const GOOGLE_EVENT_COLOR_MAP = {
  '1': '#7986cb',  // 薰衣草紫 Lavender
  '2': '#33b679',  // 鼠尾草綠 Sage
  '3': '#8e24aa',  // 葡萄紫 Grape
  '4': '#e67c73',  // 紅鶴粉 Flamingo
  '5': '#f6bf26',  // 香蕉黃 Banana
  '6': '#f4511e',  // 橘子橙 Tangerine
  '7': '#039be5',  // 孔雀藍 Peacock
  '8': '#616161',  // 石墨灰 Graphite
  '9': '#3f51b5',  // 藍莓藍 Blueberry
  '10': '#0b8043', // 羅勒綠 Basil
  '11': '#d50000'  // 番茄紅 Tomato
};

function resolveEventColorHex_(eventColorId, calendarHex, isBill) {
  if (eventColorId && GOOGLE_EVENT_COLOR_MAP[String(eventColorId)]) {
    return GOOGLE_EVENT_COLOR_MAP[String(eventColorId)];
  }
  if (isBill) {
    return '#dc2626';
  }
  return calendarHex || '#2563eb';
}

function buildEventRecurrence_(recurrence, recurrenceUntil) {
  const mode = String(recurrence || 'none').toLowerCase();
  if (!mode || mode === 'none') return null;

  const rec = CalendarApp.newRecurrence();
  let rule = null;
  if (mode === 'daily') {
    rule = rec.addDailyRule();
  } else if (mode === 'weekly') {
    rule = rec.addWeeklyRule();
  } else if (mode === 'monthly') {
    rule = rec.addMonthlyRule();
  } else if (mode === 'yearly') {
    rule = rec.addYearlyRule();
  } else {
    return null;
  }

  if (recurrenceUntil && /^\d{4}-\d{2}-\d{2}$/.test(String(recurrenceUntil).trim())) {
    const untilDt = parseLocalDate_(String(recurrenceUntil).trim());
    untilDt.setHours(23, 59, 59, 999);
    rule.until(untilDt);
  }
  return rec;
}

function applyEventReminder_(ev, reminderMinutes, isUpdate) {
  if (reminderMinutes === undefined || reminderMinutes === null) return;
  const raw = String(reminderMinutes).trim();
  if (raw === '' || raw === 'default') {
    if (isUpdate) {
      try {
        if (typeof ev.resetRemindersToDefault === 'function') {
          ev.resetRemindersToDefault();
        }
      } catch (e) {}
    }
    return;
  }
  if (raw === 'none') {
    try {
      ev.removeAllReminders();
    } catch (e) {}
    return;
  }
  const mins = Number(raw);
  if (!isNaN(mins) && mins >= 0) {
    try {
      ev.removeAllReminders();
      ev.addPopupReminder(Math.round(mins));
    } catch (e) {}
  }
}

function createCalendarEvent_(payload) {
  const title = String(payload.title || '').trim();
  const dateStr = String(payload.date || '').trim();
  if (!title || !dateStr) {
    throw new Error('請填寫行程標題與日期');
  }

  let endDateStr = String(payload.endDate || dateStr).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endDateStr) || endDateStr < dateStr) {
    endDateStr = dateStr;
  }

  const isBill = Boolean(payload.isBill);
  const finalTitle = isBill && title.indexOf('[繳費]') === -1
    ? CONFIG.BILL_TITLE_PREFIX + title
    : title;

  let cal = null;
  if (payload.calendarId) {
    try {
      cal = CalendarApp.getCalendarById(String(payload.calendarId));
    } catch (e) {
      cal = null;
    }
  }
  if (!cal) {
    cal = isBill ? getTargetBillCalendar_() : CalendarApp.getDefaultCalendar();
  }

  const options = {
    description: payload.description || '',
    location: payload.location || ''
  };

  const isAllDay = Boolean(payload.isAllDay || !payload.startTime);
  const isMultiDay = endDateStr > dateStr;
  const recRule = buildEventRecurrence_(payload.recurrence, payload.recurrenceUntil);

  let ev;
  if (isAllDay) {
    const startDay = parseLocalDate_(dateStr);
    const exclusiveEnd = parseLocalDate_(endDateStr);
    exclusiveEnd.setDate(exclusiveEnd.getDate() + 1);

    if (recRule) {
      if (isMultiDay) {
        // CalendarApp 的 createAllDayEventSeries 僅支援單日，跨日重複改用整日時間區間序列
        ev = cal.createEventSeries(finalTitle, startDay, exclusiveEnd, recRule, options);
      } else {
        ev = cal.createAllDayEventSeries(finalTitle, startDay, recRule, options);
      }
    } else if (isMultiDay) {
      ev = cal.createAllDayEvent(finalTitle, startDay, exclusiveEnd, options);
    } else {
      ev = cal.createAllDayEvent(finalTitle, startDay, options);
    }
  } else {
    const startDt = parseLocalDateTime_(dateStr, payload.startTime);
    const endDt = payload.endTime
      ? parseLocalDateTime_(endDateStr, payload.endTime)
      : new Date(startDt.getTime() + 60 * 60 * 1000);
    if (endDt <= startDt) {
      endDt.setTime(startDt.getTime() + 60 * 60 * 1000);
    }
    if (recRule) {
      ev = cal.createEventSeries(finalTitle, startDt, endDt, recRule, options);
    } else {
      ev = cal.createEvent(finalTitle, startDt, endDt, options);
    }
  }

  if (payload.colorId && GOOGLE_EVENT_COLOR_MAP[String(payload.colorId)]) {
    ev.setColor(String(payload.colorId));
  } else if (isBill) {
    ev.setColor(CalendarApp.EventColor.RED);
  }

  applyEventReminder_(ev, payload.reminderMinutes, false);

  return {
    id: ev.getId(),
    title: ev.getTitle(),
    startDate: dateStr,
    endDate: endDateStr,
    calendarId: cal.getId(),
    calendarName: cal.getName()
  };
}

function findCalendarEventInstance_(calendarId, eventId, originalStartIso) {
  if (!eventId) {
    throw new Error('缺少 eventId');
  }
  const cal = calendarId
    ? CalendarApp.getCalendarById(String(calendarId))
    : CalendarApp.getDefaultCalendar();
  if (!cal) {
    throw new Error('找不到原始日曆，可能為唯讀或已移除');
  }

  // 若有提供原始開始時間，先在前後 36 小時內精準尋找該次實例（支援重複性事件單筆修改）
  if (originalStartIso) {
    const targetMs = new Date(originalStartIso).getTime();
    if (!isNaN(targetMs)) {
      const winStart = new Date(targetMs - 36 * 60 * 60 * 1000);
      const winEnd = new Date(targetMs + 36 * 60 * 60 * 1000);
      const list = cal.getEvents(winStart, winEnd);
      let best = null;
      let bestDiff = Infinity;
      list.forEach(function (ev) {
        if (ev.getId() === eventId) {
          const diff = Math.abs(ev.getStartTime().getTime() - targetMs);
          if (diff < bestDiff) {
            bestDiff = diff;
            best = ev;
          }
        }
      });
      if (best) return { cal: cal, ev: best };
    }
  }

  // 後備方式：直接依 ID 取得
  const direct = cal.getEventById(String(eventId));
  if (!direct) {
    throw new Error('在 Google 日曆中找不到此行程（可能已被刪除或無編輯權限）');
  }
  return { cal: cal, ev: direct };
}

function updateCalendarEvent_(payload) {
  const title = String(payload.title || '').trim();
  const dateStr = String(payload.date || '').trim();
  if (!title || !dateStr) {
    throw new Error('請填寫行程標題與日期');
  }

  let endDateStr = String(payload.endDate || dateStr).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(endDateStr) || endDateStr < dateStr) {
    endDateStr = dateStr;
  }

  const origCalId = payload.originalCalendarId || payload.calendarId || '';
  const targetCalId = payload.calendarId || origCalId;
  const found = findCalendarEventInstance_(origCalId, payload.eventId, payload.originalStartIso);
  const srcCal = found.cal;
  const ev = found.ev;

  const isBill = Boolean(payload.isBill);
  const finalTitle = isBill && title.indexOf('[繳費]') === -1
    ? CONFIG.BILL_TITLE_PREFIX + title
    : title;

  // 若使用者把行程移到「不同的日曆」，改在新日曆建立並刪除原本的
  if (targetCalId && targetCalId !== srcCal.getId()) {
    const created = createCalendarEvent_({
      title: finalTitle,
      date: dateStr,
      endDate: endDateStr,
      isAllDay: payload.isAllDay,
      startTime: payload.startTime,
      endTime: payload.endTime,
      location: payload.location || '',
      description: payload.description || '',
      isBill: isBill,
      calendarId: targetCalId,
      colorId: payload.colorId || '',
      reminderMinutes: payload.reminderMinutes
    });
    ev.deleteEvent();
    return created;
  }

  // 在原日曆內直接更新
  ev.setTitle(finalTitle);
  ev.setDescription(payload.description || '');
  ev.setLocation(payload.location || '');

  if (payload.isAllDay || !payload.startTime) {
    const startDay = parseLocalDate_(dateStr);
    if (endDateStr > dateStr) {
      const exclusiveEnd = parseLocalDate_(endDateStr);
      exclusiveEnd.setDate(exclusiveEnd.getDate() + 1);
      ev.setAllDayDates(startDay, exclusiveEnd);
    } else {
      ev.setAllDayDate(startDay);
    }
  } else {
    const startDt = parseLocalDateTime_(dateStr, payload.startTime);
    const endDt = payload.endTime
      ? parseLocalDateTime_(endDateStr, payload.endTime)
      : new Date(startDt.getTime() + 60 * 60 * 1000);
    if (endDt <= startDt) {
      endDt.setTime(startDt.getTime() + 60 * 60 * 1000);
    }
    ev.setTime(startDt, endDt);
  }

  if (payload.colorId && GOOGLE_EVENT_COLOR_MAP[String(payload.colorId)]) {
    ev.setColor(String(payload.colorId));
  } else if (payload.colorId === '') {
    try {
      ev.setColor('');
    } catch (e) {}
  }

  applyEventReminder_(ev, payload.reminderMinutes, true);

  return {
    id: ev.getId(),
    title: ev.getTitle(),
    startDate: dateStr,
    endDate: endDateStr,
    calendarId: srcCal.getId(),
    calendarName: srcCal.getName()
  };
}

function deleteCalendarEvent_(payload) {
  const origCalId = payload.originalCalendarId || payload.calendarId || '';
  const found = findCalendarEventInstance_(origCalId, payload.eventId, payload.originalStartIso);
  found.ev.deleteEvent();
}

function getTargetBillCalendar_() {
  if (!CONFIG.BILL_CALENDAR_NAME) {
    return CalendarApp.getDefaultCalendar();
  }
  const found = CalendarApp.getCalendarsByName(CONFIG.BILL_CALENDAR_NAME);
  if (found && found.length > 0) {
    return found[0];
  }
  const created = CalendarApp.createCalendar(CONFIG.BILL_CALENDAR_NAME);
  created.setColor('#dc2626');
  return created;
}

/* ============================================================================
 * Google Tasks 讀寫 (需在 GAS 啟用「Tasks API」進階服務)
 * ========================================================================== */

function isTasksServiceEnabled_() {
  return typeof Tasks !== 'undefined' && Tasks.Tasklists && Tasks.Tasks;
}

function getGoogleTasks_() {
  if (!isTasksServiceEnabled_()) {
    return {
      enabled: false,
      taskLists: [],
      tasks: [],
      error: '尚未在 Google Apps Script 啟用「Tasks API」服務（左側「服務 +」→ 新增 Google Tasks API）'
    };
  }

  try {
    const listsResp = Tasks.Tasklists.list({ maxResults: 20 });
    const rawLists = (listsResp && listsResp.items) || [];
    const taskLists = rawLists.map(function (l) {
      return { id: l.id, title: l.title };
    });

    const allTasks = [];
    taskLists.forEach(function (list) {
      const resp = Tasks.Tasks.list(list.id, {
        showCompleted: true,
        showHidden: false,
        maxResults: 100
      });
      const items = (resp && resp.items) || [];
      items.forEach(function (t) {
        if (!t.title || t.deleted) return;
        const dueDate = t.due ? t.due.substring(0, 10) : null;
        allTasks.push({
          id: t.id,
          taskListId: list.id,
          taskListTitle: list.title,
          title: t.title,
          notes: t.notes || '',
          status: t.status || 'needsAction',
          completed: t.status === 'completed',
          dueDate: dueDate,
          updated: t.updated || null
        });
      });
    });

    return {
      enabled: true,
      taskLists: taskLists,
      tasks: allTasks
    };
  } catch (err) {
    return {
      enabled: false,
      taskLists: [],
      tasks: [],
      error: '讀取 Google Tasks 失敗：' + (err.message || String(err))
    };
  }
}

function createGoogleTask_(payload) {
  if (!isTasksServiceEnabled_()) {
    throw new Error('尚未在 GAS 啟用 Tasks API 服務');
  }
  const title = String(payload.title || '').trim();
  if (!title) throw new Error('請輸入待辦事項標題');

  let taskListId = payload.taskListId;
  if (!taskListId) {
    const lists = Tasks.Tasklists.list({ maxResults: 1 });
    taskListId = lists && lists.items && lists.items.length ? lists.items[0].id : '@default';
  }

  const taskBody = {
    title: title,
    notes: payload.notes || ''
  };
  if (payload.dueDate) {
    // Google Tasks API 的 due 欄位為 RFC 3339 日期 (只看日期部分)
    taskBody.due = payload.dueDate + 'T00:00:00.000Z';
  }

  const created = Tasks.Tasks.insert(taskBody, taskListId);
  return {
    id: created.id,
    taskListId: taskListId,
    title: created.title,
    notes: created.notes || '',
    completed: created.status === 'completed',
    dueDate: created.due ? created.due.substring(0, 10) : null
  };
}

function toggleGoogleTask_(taskListId, taskId, completed) {
  if (!isTasksServiceEnabled_()) {
    throw new Error('尚未在 GAS 啟用 Tasks API 服務');
  }
  if (!taskListId || !taskId) {
    throw new Error('缺少 taskListId 或 taskId');
  }

  const patch = completed
    ? { status: 'completed', completed: new Date().toISOString() }
    : { status: 'needsAction', completed: null };

  const updated = Tasks.Tasks.patch(patch, taskListId, taskId);
  return {
    id: updated.id,
    taskListId: taskListId,
    completed: updated.status === 'completed',
    status: updated.status
  };
}

function updateGoogleTask_(payload) {
  if (!isTasksServiceEnabled_()) {
    throw new Error('尚未在 GAS 啟用 Tasks API 服務');
  }
  const taskListId = payload.taskListId;
  const taskId = payload.taskId;
  if (!taskListId || !taskId) {
    throw new Error('缺少 taskListId 或 taskId');
  }

  const patch = {};
  if (payload.title !== undefined) {
    const cleanTitle = String(payload.title || '').trim();
    if (!cleanTitle) throw new Error('請輸入待辦事項標題');
    patch.title = cleanTitle;
  }
  if (payload.notes !== undefined) {
    patch.notes = String(payload.notes || '');
  }
  if (payload.dueDate !== undefined) {
    const d = String(payload.dueDate || '').trim();
    patch.due = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? (d + 'T00:00:00.000Z') : null;
  }

  const updated = Tasks.Tasks.patch(patch, taskListId, taskId);
  return {
    id: updated.id,
    taskListId: taskListId,
    title: updated.title,
    notes: updated.notes || '',
    completed: updated.status === 'completed',
    dueDate: updated.due ? updated.due.substring(0, 10) : null
  };
}

function postponeGoogleTasks_(items, targetDate) {
  if (!isTasksServiceEnabled_()) {
    throw new Error('尚未在 GAS 啟用 Tasks API 服務');
  }
  if (!Array.isArray(items) || items.length === 0) return 0;
  const cleanDate = String(targetDate || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('無效的目標日期');
  }
  const dueIso = cleanDate + 'T00:00:00.000Z';
  let count = 0;
  items.slice(0, 50).forEach(function (it) {
    if (!it || !it.taskListId || !it.taskId) return;
    try {
      Tasks.Tasks.patch({ due: dueIso }, String(it.taskListId), String(it.taskId));
      count++;
    } catch (e) {}
  });
  return count;
}

function searchCalendarEvents_(query) {
  const tz = Session.getScriptTimeZone();
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 180);
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 365);
  const startStr = formatDateKey_(start, tz);
  const endStr = formatDateKey_(end, tz);

  const payload = getCalendarEvents_(startStr, endStr);
  const lower = String(query || '').toLowerCase();
  const matched = (payload.events || []).filter(function (ev) {
    const hay = ((ev.title || '') + '\n' + (ev.location || '') + '\n' + (ev.description || '') + '\n' + (ev.calendarName || '')).toLowerCase();
    return hay.indexOf(lower) !== -1;
  });
  return matched.slice(0, 60);
}

function deleteGoogleTask_(taskListId, taskId) {
  if (!isTasksServiceEnabled_()) {
    throw new Error('尚未在 GAS 啟用 Tasks API 服務');
  }
  Tasks.Tasks.remove(taskListId, taskId);
}

/* ============================================================================
 * Gmail 帳單自動掃描 → 自動填入 Google Calendar 繳費日期
 * ========================================================================== */

/**
 * 掃描 Gmail 帳單信件並自動建立 Google Calendar 繳費提醒（可手動執行或由每日排程呼叫）
 */
function scanGmailBillsAndAddToCalendar() {
  const props = PropertiesService.getScriptProperties();
  const processedMap = loadProcessedIds_(props);
  const billCal = getTargetBillCalendar_();
  const tz = Session.getScriptTimeZone();

  const query =
    'newer_than:' + CONFIG.GMAIL_LOOKBACK_DAYS + 'd ' +
    '-in:trash -in:spam ' +
    '(繳費截止 OR 繳款截止 OR 繳費期限 OR 應繳總金額 OR 本期應繳 OR 信用卡帳單 OR 電子帳單 OR 電費帳單 OR 水費帳單 OR 電信帳單 OR 帳單通知 OR "payment due" OR "due date")';

  const threads = GmailApp.search(query, 0, 50);
  const added = [];
  let scanned = 0;
  let skipped = 0;

  threads.forEach(function (thread) {
    const messages = thread.getMessages();
    messages.forEach(function (msg) {
      scanned++;
      const msgId = msg.getId();
      if (processedMap[msgId]) {
        skipped++;
        return;
      }

      const subject = msg.getSubject() || '';
      const from = msg.getFrom() || '';
      const msgDate = msg.getDate();
      // 限制內文長度避免大封電子報耗時
      const plainBody = (msg.getPlainBody() || '').slice(0, 12000);
      const combinedText = subject + '\n' + plainBody;

      const parsed = extractBillInfo_(combinedText, subject, from, msgDate);
      if (!parsed || !parsed.dueDateKey) {
        return;
      }

      const dueDateObj = parseLocalDate_(parsed.dueDateKey);

      // 雙重防重複：檢查該日日曆是否已存在相同 msgId 的事件
      const dayEvents = billCal.getEventsForDay(dueDateObj);
      const alreadyExists = dayEvents.some(function (ev) {
        return (ev.getDescription() || '').indexOf('[bill-msg-id:' + msgId + ']') !== -1;
      });

      if (alreadyExists) {
        processedMap[msgId] = Date.now();
        skipped++;
        return;
      }

      const amountSuffix = parsed.amount ? (' NT$' + parsed.amount) : '';
      const eventTitle = CONFIG.BILL_TITLE_PREFIX + parsed.issuer + amountSuffix;
      const gmailUrl = 'https://mail.google.com/mail/u/0/#inbox/' + msgId;

      const descriptionLines = [
        '📧 來源主旨：' + subject,
        '🏦 寄件單位：' + from,
        parsed.amount ? ('💰 應繳金額：NT$' + parsed.amount) : null,
        '📅 繳費截止：' + parsed.dueDateKey,
        '🔗 開啟原信：' + gmailUrl,
        '',
        '[bill-msg-id:' + msgId + ']'
      ].filter(Boolean).join('\n');

      const ev = billCal.createAllDayEvent(eventTitle, dueDateObj, {
        description: descriptionLines
      });
      ev.setColor(CalendarApp.EventColor.RED);
      // 截止日前一天上午 9:00 提醒 (15 小時前 = 前一天 09:00)
      ev.addPopupReminder(15 * 60);

      processedMap[msgId] = Date.now();
      added.push({
        title: eventTitle,
        dueDate: parsed.dueDateKey,
        amount: parsed.amount,
        issuer: parsed.issuer,
        gmailUrl: gmailUrl
      });
    });
  });

  saveProcessedIds_(props, processedMap);
  const nowIso = new Date().toISOString();
  props.setProperty('LAST_BILL_SCAN_AT', nowIso);

  return {
    scanned: scanned,
    addedCount: added.length,
    skipped: skipped,
    added: added,
    lastBillScanAt: nowIso
  };
}

/**
 * 解析帳單信件中的「繳費截止日」、「應繳金額」與「發卡/繳費單位」
 */
function extractBillInfo_(text, subject, from, msgDate) {
  const normalized = text.replace(/\r/g, '').replace(/[：:]/g, ':');

  // 1. 尋找繳費截止日（優先搜尋關鍵字後方 45 字元內）
  const dueAnchorRegex = /(?:繳費截止日?|繳款截止日?|繳費期限|繳款期限|最後繳款日|截止日期?|自動扣款日|預計扣款日|扣款日期?|Payment\s*Due\s*Date|Due\s*Date)\s*[:：]?\s*([^\n]{0,45})/gi;
  let dueDateKey = null;
  let match;

  while ((match = dueAnchorRegex.exec(normalized)) !== null) {
    const snippet = match[1];
    const parsed = parseDateFromSnippet_(snippet, msgDate);
    if (parsed) {
      dueDateKey = parsed;
      break;
    }
  }

  // 若沒找到明確截止日，直接略過避免誤建一般行銷信
  if (!dueDateKey) {
    return null;
  }

  // 2. 尋找應繳金額
  let amount = null;
  const amountAnchorRegex = /(?:本期應繳總金額|應繳總金額|本期應繳金額|應繳金額|繳費金額|帳單總金額|扣款金額|本期帳單金額|Total\s*Amount\s*Due|Amount\s*Due|Total\s*Due)\s*[:：]?\s*(?:NT\$?|TWD|新台幣|台幣|\$)?\s*([\d,]+(?:\.\d{1,2})?)\s*元?/i;
  const amtMatch = normalized.match(amountAnchorRegex);
  if (amtMatch && amtMatch[1]) {
    const numeric = parseFloat(amtMatch[1].replace(/,/g, ''));
    if (!isNaN(numeric) && numeric > 0 && numeric < 10000000) {
      amount = amtMatch[1];
    }
  }

  // 3. 判斷發卡銀行 / 繳費單位
  const issuer = detectIssuer_(subject, from, normalized);

  return {
    issuer: issuer,
    amount: amount,
    dueDateKey: dueDateKey
  };
}

function parseDateFromSnippet_(snippet, refDate) {
  if (!snippet) return null;

  let year = null;
  let month = null;
  let day = null;

  // 格式 A：西元 YYYY/MM/DD 或 YYYY-MM-DD 或 YYYY年MM月DD日
  let m = snippet.match(/(20\d{2})\s*[\/\-\.年]\s*(\d{1,2})\s*[\/\-\.月]\s*(\d{1,2})/);
  if (m) {
    year = parseInt(m[1], 10);
    month = parseInt(m[2], 10);
    day = parseInt(m[3], 10);
  }

  // 格式 B：民國 114/12/25 或 115年01月05日
  if (!year) {
    m = snippet.match(/(?:民國\s*)?(1[0-3]\d)\s*[\/\-\.年]\s*(\d{1,2})\s*[\/\-\.月]\s*(\d{1,2})/);
    if (m) {
      year = parseInt(m[1], 10) + 1911;
      month = parseInt(m[2], 10);
      day = parseInt(m[3], 10);
    }
  }

  // 格式 C：MM/DD 或 MM月DD日（無年份時依收信日期推算）
  if (!year) {
    m = snippet.match(/(\d{1,2})\s*[\/\-月]\s*(\d{1,2})\s*日?/);
    if (m) {
      month = parseInt(m[1], 10);
      day = parseInt(m[2], 10);
      year = refDate.getFullYear();
      // 若信件在 11-12 月收到，而截止日在 1-2 月，自動進位到隔年
      if (refDate.getMonth() >= 10 && month <= 2) {
        year += 1;
      }
    }
  }

  if (!year || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const candidate = new Date(year, month - 1, day);
  // 驗證非無效日期（例如 2/30）
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() !== month - 1 ||
    candidate.getDate() !== day
  ) {
    return null;
  }

  // 合理範圍檢查：不早於收信前 15 天，也不晚於收信後 120 天
  const diffDays = (candidate.getTime() - refDate.getTime()) / (1000 * 60 * 60 * 24);
  if (diffDays < -15 || diffDays > 120) {
    return null;
  }

  return (
    year + '-' +
    String(month).padStart(2, '0') + '-' +
    String(day).padStart(2, '0')
  );
}

function detectIssuer_(subject, from, body) {
  const headerText = subject + ' ' + from;
  for (var i = 0; i < KNOWN_ISSUERS.length; i++) {
    if (KNOWN_ISSUERS[i].pattern.test(headerText)) {
      return KNOWN_ISSUERS[i].name;
    }
  }
  for (var j = 0; j < KNOWN_ISSUERS.length; j++) {
    if (KNOWN_ISSUERS[j].pattern.test(body.slice(0, 1500))) {
      return KNOWN_ISSUERS[j].name;
    }
  }

  // 從寄件者名稱或主旨取簡短名稱
  const fromName = from.replace(/<.*?>/g, '').replace(/["']/g, '').trim();
  if (fromName && fromName.length <= 16) {
    return fromName;
  }
  const cleanSubj = subject.replace(/【.*?】|\[.*?\]/g, '').trim();
  return cleanSubj.slice(0, 14) || '帳單繳費';
}

/* ============================================================================
 * 統一郵件中心：Gmail 讀寫、規則自動整理、外部帳單入曆 & Gemini AI 智慧助理 (v2.1.0)
 * ========================================================================== */

const MAIL_CATEGORY_LABELS = {
  bill: '帳單繳費',
  order: '物流訂單',
  otp: '驗證碼',
  work: '工作重要',
  promo: '廣告促銷',
  social: '社群通知',
  general: '一般'
};

function parseFromHeader_(rawFrom) {
  const s = String(rawFrom || '').trim();
  const angle = s.match(/^(.*?)<([^>]+)>$/);
  if (angle) {
    const name = angle[1].replace(/^["'\s]+|["'\s]+$/g, '').trim();
    const email = angle[2].trim();
    return { name: name || email, email: email };
  }
  return { name: s || '(未知寄件者)', email: s };
}

function classifyEmailByRules_(subject, from, snippet, customRules) {
  const subj = String(subject || '');
  const sender = String(from || '');
  const body = String(snippet || '');
  const combined = subj + '\n' + sender + '\n' + body;
  const lower = combined.toLowerCase();

  // 1. 優先套用使用者自訂規則
  if (Array.isArray(customRules)) {
    for (var i = 0; i < customRules.length; i++) {
      var r = customRules[i];
      if (!r || !r.keyword) continue;
      var kw = String(r.keyword).trim().toLowerCase();
      if (!kw) continue;
      var targetText = r.field === 'from' ? sender.toLowerCase()
        : (r.field === 'subject' ? subj.toLowerCase() : lower);
      if (targetText.indexOf(kw) !== -1) {
        return {
          category: r.category || 'general',
          priority: r.priority || (r.category === 'work' || r.category === 'bill' ? 'high' : 'normal'),
          matchedRule: r
        };
      }
    }
  }

  // 2. 驗證碼 / 安全登入通知
  if (/驗證碼|動態密碼|一次性密碼|verification code|security code|one-time password|\botp\b|登入通知|sign-?in alert|2fa|two-factor/i.test(combined)) {
    return { category: 'otp', priority: 'low', matchedRule: null };
  }

  // 3. 帳單與繳費
  if (/繳費截止|繳款截止|繳費期限|應繳總金額|本期應繳|信用卡帳單|電子帳單|電費帳單|水費帳單|電信帳單|帳單通知|自動扣款|payment due|billing statement|invoice/i.test(combined)) {
    return { category: 'bill', priority: 'high', matchedRule: null };
  }

  // 4. 網購物流 / 訂單 / 取貨
  if (/已出貨|到店通知|取貨通知|包裹|宅配|黑貓|物流|訂單確認|訂單成立|蝦皮|shopee|momo購物|pchome|博客來|amazon|uber\s*eats|foodpanda|shipped|delivery|tracking/i.test(combined)) {
    return { category: 'order', priority: 'normal', matchedRule: null };
  }

  // 5. 工作 / 會議 / 急件
  if (/急件|緊急|urgent|action required|會議邀請|邀請函|calendar|google meet|zoom|teams|github|pull request|issue|jira|slack|notion|面試|錄取|合約|報價單|請款/i.test(combined)) {
    return { category: 'work', priority: 'high', matchedRule: null };
  }

  // 6. 廣告促銷 / 電子報
  if (/取消訂閱|退訂|unsubscribe|電子報|newsletter|限時優惠|折扣碼|特賣|促銷|滿額贈|領券|週年慶|雙11|雙12|promo|deal|sale|off\b|marketing|edm/i.test(combined)) {
    return { category: 'promo', priority: 'low', matchedRule: null };
  }

  // 7. 社群與系統通知
  if (/facebook|instagram|youtube|twitter|x\.com|linkedin|threads|discord|reddit|line|通知|mentioned you|commented|訂閱頻道/i.test(combined)) {
    return { category: 'social', priority: 'low', matchedRule: null };
  }

  return { category: 'general', priority: 'normal', matchedRule: null };
}

function getGmailList_(limit, folder, q) {
  let query = 'in:inbox';
  if (folder === 'unread') {
    query = 'in:inbox is:unread';
  } else if (folder === 'primary') {
    query = 'in:inbox category:primary';
  } else if (folder === 'updates') {
    query = 'in:inbox category:updates';
  } else if (folder === 'promotions') {
    query = 'in:inbox category:promotions';
  } else if (folder === 'social') {
    query = 'in:inbox category:social';
  } else if (folder === 'forums') {
    query = 'in:inbox category:forums';
  } else if (folder === 'starred') {
    query = 'is:starred -in:trash';
  } else if (folder === 'important') {
    query = 'is:important -in:trash -in:spam';
  } else if (folder === 'sent') {
    query = 'in:sent';
  } else if (folder === 'all') {
    query = '-in:trash -in:spam';
  } else if (folder && folder.indexOf('label:') === 0) {
    const lbRaw = folder.slice(6).replace(/"/g, '').trim();
    if (lbRaw) {
      query = 'label:"' + lbRaw + '" -in:trash';
    }
  }
  if (q) {
    query = query + ' ' + q;
  }

  const threads = GmailApp.search(query, 0, limit);
  const unreadCount = GmailApp.getInboxUnreadCount();
  let userEmail = '';
  try {
    userEmail = Session.getActiveUser().getEmail() || '';
  } catch (e) {}

  // 讀取使用者在 Gmail 原本建立的所有標籤（依使用者 Gmail 篩選規則自動分類好的標籤）
  const userLabels = [];
  try {
    GmailApp.getUserLabels().slice(0, 30).forEach(function (lb) {
      userLabels.push({
        name: lb.getName(),
        unreadCount: lb.getUnreadCount()
      });
    });
    userLabels.sort(function (a, b) {
      return a.name.localeCompare(b.name);
    });
  } catch (e) {}

  const messagesOut = [];

  threads.forEach(function (thread) {
    const msgs = thread.getMessages();
    if (!msgs || msgs.length === 0) return;
    const latest = msgs[msgs.length - 1];
    const subject = latest.getSubject() || '(無主旨)';
    const rawFrom = latest.getFrom() || '';
    const parsedFrom = parseFromHeader_(rawFrom);
    const plain = (latest.getPlainBody() || '').replace(/\s+/g, ' ').trim();
    const snippet = plain.slice(0, 280);
    const msgId = latest.getId();
    const threadId = thread.getId();
    const labels = thread.getLabels().map(function (lb) { return lb.getName(); });
    let isImp = false;
    try {
      isImp = thread.isImportant();
    } catch (e) {}
    let hasAtt = false;
    try {
      hasAtt = latest.getAttachments({ includeInlineImages: false }).length > 0;
    } catch (e) {}

    messagesOut.push({
      id: msgId,
      threadId: threadId,
      provider: 'gmail',
      accountEmail: userEmail,
      fromName: parsedFrom.name,
      fromEmail: parsedFrom.email,
      to: latest.getTo() || '',
      subject: subject,
      snippet: snippet,
      date: latest.getDate().toISOString(),
      unread: thread.isUnread(),
      starred: thread.hasStarredMessages(),
      important: isImp,
      messageCount: msgs.length,
      labels: labels,
      hasAttachments: hasAtt,
      webUrl: 'https://mail.google.com/mail/u/0/#inbox/' + threadId
    });
  });

  return {
    email: userEmail,
    unreadCount: unreadCount,
    userLabels: userLabels,
    messages: messagesOut
  };
}

function getGmailDetail_(messageId) {
  const msg = GmailApp.getMessageById(messageId);
  if (!msg) {
    throw new Error('找不到指定的 Gmail 信件');
  }
  const thread = msg.getThread();
  const rawFrom = msg.getFrom() || '';
  const parsedFrom = parseFromHeader_(rawFrom);
  const plainBody = (msg.getPlainBody() || '').slice(0, 60000);
  const htmlBody = (msg.getBody() || '').slice(0, 180000);
  const labels = thread.getLabels().map(function (lb) { return lb.getName(); });
  const attachments = [];
  try {
    msg.getAttachments({ includeInlineImages: false }).forEach(function (att) {
      attachments.push({
        name: att.getName(),
        contentType: att.getContentType(),
        size: att.getSize()
      });
    });
  } catch (e) {}

  return {
    id: msg.getId(),
    threadId: thread.getId(),
    provider: 'gmail',
    fromName: parsedFrom.name,
    fromEmail: parsedFrom.email,
    replyTo: msg.getReplyTo() || parsedFrom.email,
    to: msg.getTo() || '',
    cc: msg.getCc() || '',
    subject: msg.getSubject() || '(無主旨)',
    date: msg.getDate().toISOString(),
    unread: msg.isUnread(),
    starred: msg.isStarred(),
    important: thread.isImportant(),
    labels: labels,
    plainBody: plainBody,
    htmlBody: htmlBody,
    attachments: attachments,
    webUrl: 'https://mail.google.com/mail/u/0/#inbox/' + thread.getId()
  };
}

function getOrCreateGmailLabel_(labelName) {
  let lb = GmailApp.getUserLabelByName(labelName);
  if (!lb) {
    lb = GmailApp.createLabel(labelName);
  }
  return lb;
}

function executeGmailAction_(body) {
  const op = String(body.op || '').trim();

  if (op === 'markAllRead') {
    const unreadThreads = GmailApp.search('in:inbox is:unread', 0, 50);
    if (unreadThreads.length > 0) {
      GmailApp.markThreadsRead(unreadThreads);
    }
    return { op: op, count: unreadThreads.length };
  }

  const messageId = String(body.messageId || '').trim();
  const threadId = String(body.threadId || '').trim();

  let thread = threadId ? GmailApp.getThreadById(threadId) : null;
  let msg = messageId ? GmailApp.getMessageById(messageId) : null;
  if (!thread && msg) thread = msg.getThread();
  if (!msg && thread) {
    const msgs = thread.getMessages();
    if (msgs.length) msg = msgs[msgs.length - 1];
  }
  if (!thread) {
    throw new Error('找不到指定的 Gmail 討論串');
  }

  if (op === 'markRead') {
    thread.markRead();
  } else if (op === 'markUnread') {
    thread.markUnread();
  } else if (op === 'star') {
    if (msg) msg.star();
  } else if (op === 'unstar') {
    thread.getMessages().forEach(function (m) { m.unstar(); });
  } else if (op === 'archive') {
    thread.moveToArchive();
  } else if (op === 'trash') {
    thread.moveToTrash();
  } else if (op === 'markSpam') {
    thread.moveToSpam();
  } else if (op === 'applyLabel') {
    const lbName = String(body.labelName || '').trim();
    if (!lbName) throw new Error('缺少 labelName');
    const lb = getOrCreateGmailLabel_(lbName);
    thread.addLabel(lb);
  } else if (op === 'removeLabel') {
    const lbName = String(body.labelName || '').trim();
    if (!lbName) throw new Error('缺少 labelName');
    const lb = GmailApp.getUserLabelByName(lbName);
    if (lb) thread.removeLabel(lb);
  } else {
    throw new Error('不支援的 Gmail 操作：' + op);
  }

  return { op: op, messageId: messageId, threadId: thread.getId() };
}

function sendGmailMessage_(body) {
  const to = String(body.to || '').trim();
  const cc = String(body.cc || '').trim();
  const subject = String(body.subject || '').trim();
  const textBody = String(body.body || '').trim();
  const replyToMessageId = String(body.replyToMessageId || '').trim();

  if (!textBody) {
    throw new Error('信件內容不能為空');
  }

  if (replyToMessageId) {
    const orig = GmailApp.getMessageById(replyToMessageId);
    if (!orig) throw new Error('找不到要回覆的原信件');
    const opts = {};
    if (cc) opts.cc = cc;
    orig.reply(textBody, opts);
    return { sent: true, mode: 'reply' };
  }

  if (!to) {
    throw new Error('請輸入收件人 Email');
  }
  const opts = {};
  if (cc) opts.cc = cc;
  GmailApp.sendEmail(to, subject || '(無主旨)', textBody, opts);
  return { sent: true, mode: 'compose' };
}

/**
 * 自動整理 Gmail 收件匣（規則分類、自動套標籤、過期驗證碼/促銷歸檔、帳單入曆）
 */
function organizeGmailInbox_(options) {
  const opts = options || {};
  const applyLabels = opts.applyLabels !== false;
  const archiveOldOtpDays = opts.archiveOldOtpDays !== undefined ? Number(opts.archiveOldOtpDays) : 3;
  const archiveOldPromoDays = opts.archiveOldPromoDays !== undefined ? Number(opts.archiveOldPromoDays) : 7;
  const scanBills = opts.scanBills !== false;
  const customRules = Array.isArray(opts.customRules) ? opts.customRules : [];

  const threads = GmailApp.search('in:inbox', 0, 60);
  const nowMs = Date.now();
  const stats = {
    processed: 0,
    labeled: 0,
    archivedOtp: 0,
    archivedPromo: 0,
    customActioned: 0,
    billsAdded: 0,
    categories: {}
  };

  const labelCache = {};
  function ensureLabel(catKey) {
    const zh = MAIL_CATEGORY_LABELS[catKey] || catKey;
    const fullName = CONFIG.MAIL_LABEL_PREFIX + zh;
    if (!labelCache[fullName]) {
      labelCache[fullName] = getOrCreateGmailLabel_(fullName);
    }
    return labelCache[fullName];
  }

  threads.forEach(function (thread) {
    const msgs = thread.getMessages();
    if (!msgs.length) return;
    const latest = msgs[msgs.length - 1];
    const subject = latest.getSubject() || '';
    const from = latest.getFrom() || '';
    const snippet = (latest.getPlainBody() || '').slice(0, 600);
    const ageDays = (nowMs - latest.getDate().getTime()) / (1000 * 60 * 60 * 24);
    const cls = classifyEmailByRules_(subject, from, snippet, customRules);

    stats.processed++;
    stats.categories[cls.category] = (stats.categories[cls.category] || 0) + 1;

    if (applyLabels && cls.category && cls.category !== 'general') {
      try {
        thread.addLabel(ensureLabel(cls.category));
        stats.labeled++;
      } catch (e) {}
    }

    // 套用自訂規則動作
    if (cls.matchedRule) {
      var acted = false;
      if (cls.matchedRule.markRead) { thread.markRead(); acted = true; }
      if (cls.matchedRule.star) { latest.star(); acted = true; }
      if (cls.matchedRule.archive) { thread.moveToArchive(); acted = true; }
      if (acted) stats.customActioned++;
      return;
    }

    // 過期驗證碼自動標已讀並歸檔
    if (cls.category === 'otp' && archiveOldOtpDays > 0 && ageDays >= archiveOldOtpDays) {
      thread.markRead();
      thread.moveToArchive();
      stats.archivedOtp++;
      return;
    }

    // 過期促銷廣告自動標已讀並歸檔（已加星號者保留）
    if (cls.category === 'promo' && archiveOldPromoDays > 0 && ageDays >= archiveOldPromoDays && !thread.hasStarredMessages()) {
      thread.markRead();
      thread.moveToArchive();
      stats.archivedPromo++;
    }
  });

  if (scanBills) {
    try {
      const billRes = scanGmailBillsAndAddToCalendar();
      stats.billsAdded = billRes.addedCount || 0;
    } catch (e) {}
  }

  return stats;
}

/**
 * 接收來自 Outlook / Yahoo 的帳單信件，解析截止日與金額並自動寫入 Google Calendar（含防重複）
 */
function importExternalBillToCalendar_(body) {
  const provider = String(body.provider || 'external');
  const rawId = String(body.messageId || '').trim();
  const subject = String(body.subject || '');
  const from = String(body.from || '');
  const textBody = String(body.body || '').slice(0, 12000);
  const msgDate = body.date ? new Date(body.date) : new Date();
  const webUrl = String(body.webUrl || '');

  const parsed = extractBillInfo_(subject + '\n' + textBody, subject, from, msgDate);
  if (!parsed || !parsed.dueDateKey) {
    return { added: false, reason: '未偵測到明確繳費截止日' };
  }

  const dedupeId = provider + '_' + rawId;
  const props = PropertiesService.getScriptProperties();
  const processedMap = loadProcessedIds_(props);
  if (processedMap[dedupeId]) {
    return { added: false, skipped: true, reason: '此帳單已建立過提醒' };
  }

  const billCal = getTargetBillCalendar_();
  const dueDateObj = parseLocalDate_(parsed.dueDateKey);
  const dayEvents = billCal.getEventsForDay(dueDateObj);
  const alreadyExists = dayEvents.some(function (ev) {
    return (ev.getDescription() || '').indexOf('[bill-msg-id:' + dedupeId + ']') !== -1;
  });
  if (alreadyExists) {
    processedMap[dedupeId] = Date.now();
    saveProcessedIds_(props, processedMap);
    return { added: false, skipped: true, reason: '日曆已有相同帳單事件' };
  }

  const amountSuffix = parsed.amount ? (' NT$' + parsed.amount) : '';
  const eventTitle = CONFIG.BILL_TITLE_PREFIX + parsed.issuer + amountSuffix;
  const descriptionLines = [
    '📧 來源信箱：' + provider.toUpperCase(),
    '📝 來源主旨：' + subject,
    '🏦 寄件單位：' + from,
    parsed.amount ? ('💰 應繳金額：NT$' + parsed.amount) : null,
    '📅 繳費截止：' + parsed.dueDateKey,
    webUrl ? ('🔗 開啟原信：' + webUrl) : null,
    '',
    '[bill-msg-id:' + dedupeId + ']'
  ].filter(Boolean).join('\n');

  const ev = billCal.createAllDayEvent(eventTitle, dueDateObj, {
    description: descriptionLines
  });
  ev.setColor(CalendarApp.EventColor.RED);
  ev.addPopupReminder(15 * 60);

  processedMap[dedupeId] = Date.now();
  saveProcessedIds_(props, processedMap);

  return {
    added: true,
    bill: {
      title: eventTitle,
      dueDate: parsed.dueDateKey,
      amount: parsed.amount,
      issuer: parsed.issuer
    }
  };
}

function getGeminiApiKey_(passedKey) {
  const k = String(passedKey || '').trim();
  if (k) return k;
  if (CONFIG.GEMINI_API_KEY && CONFIG.GEMINI_API_KEY.trim()) return CONFIG.GEMINI_API_KEY.trim();
  const propKey = PropertiesService.getScriptProperties().getProperty('GEMINI_API_KEY');
  if (propKey && propKey.trim()) return propKey.trim();
  throw new Error('尚未設定 Gemini API Key（請在擴充功能「設定 → 郵件與 AI」填入）');
}

function callGeminiJson_(apiKey, model, prompt) {
  const useModel = String(model || CONFIG.GEMINI_MODEL || 'gemini-2.5-flash').trim();
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' +
    encodeURIComponent(useModel) + ':generateContent?key=' + encodeURIComponent(apiKey);

  const resp = UrlFetchApp.fetch(endpoint, {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json'
      }
    })
  });

  const code = resp.getResponseCode();
  const rawText = resp.getContentText();
  if (code < 200 || code >= 300) {
    throw new Error('Gemini API 錯誤 (HTTP ' + code + ')：' + rawText.slice(0, 200));
  }
  const parsed = JSON.parse(rawText);
  const text = parsed && parsed.candidates && parsed.candidates[0] &&
    parsed.candidates[0].content && parsed.candidates[0].content.parts &&
    parsed.candidates[0].content.parts[0] && parsed.candidates[0].content.parts[0].text;
  if (!text) {
    throw new Error('Gemini 未回傳有效結果');
  }
  return JSON.parse(text);
}

function aiAnalyzeMailWithGemini_(body) {
  const apiKey = getGeminiApiKey_(body.apiKey);
  const tz = Session.getScriptTimeZone();
  const todayStr = formatDateKey_(new Date(), tz);
  const subject = String(body.subject || '');
  const from = String(body.from || '');
  const date = String(body.date || '');
  const content = String(body.body || '').slice(0, 8000);

  const prompt = [
    '你是一位專業的個人信件與日程秘書。請以繁體中文分析以下電子郵件，並只輸出合法的 JSON 物件（不要任何 markdown 圍欄）。',
    '今天日期：' + todayStr + '（時區：' + tz + '）',
    'JSON 格式必須精確符合：',
    '{',
    '  "summary": "一句話精簡重點摘要（35字內）",',
    '  "priority": "high" | "normal" | "low",',
    '  "category": "bill" | "order" | "otp" | "work" | "promo" | "social" | "general",',
    '  "actionNeeded": true | false,',
    '  "suggestedEvent": null 或 { "title": "行程標題", "date": "YYYY-MM-DD", "startTime": "HH:MM 或空字串", "endTime": "HH:MM 或空字串", "location": "地點或連結" },',
    '  "suggestedTask": null 或 { "title": "待辦事項標題", "dueDate": "YYYY-MM-DD 或空字串", "notes": "備註" },',
    '  "quickReplies": ["簡短回覆選項1", "簡短回覆選項2"]',
    '}',
    '',
    '寄件者：' + from,
    '時間：' + date,
    '主旨：' + subject,
    '內文：',
    content
  ].join('\n');

  return callGeminiJson_(apiKey, body.model, prompt);
}

function aiDraftReplyWithGemini_(body) {
  const apiKey = getGeminiApiKey_(body.apiKey);
  const subject = String(body.subject || '');
  const from = String(body.from || '');
  const content = String(body.body || '').slice(0, 6000);
  const tone = String(body.tone || '禮貌簡潔');
  const instruction = String(body.instruction || '請幫我擬一封自然得體的回覆信');

  const prompt = [
    '請以繁體中文（若原信為英文則用英文）幫使用者撰寫一封電子郵件回覆草稿，只輸出 JSON：{"replyText": "完整回覆內容（不含主旨）"}',
    '語氣要求：' + tone,
    '使用者指示：' + instruction,
    '',
    '原寄件者：' + from,
    '原主旨：' + subject,
    '原信內文：',
    content
  ].join('\n');

  const res = callGeminiJson_(apiKey, body.model, prompt);
  return String(res.replyText || '').trim();
}

/* ============================================================================
 * 自動排程與測試輔助函式（請在 GAS 編輯器執行）
 * ========================================================================== */

/**
 * 設定每天早上 07:30 自動掃描 Gmail 帳單並寫入 Google 行事曆
 */
function setupDailyTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function (t) {
    if (t.getHandlerFunction() === 'scanGmailBillsAndAddToCalendar') {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger('scanGmailBillsAndAddToCalendar')
    .timeBased()
    .everyDays(1)
    .atHour(7)
    .nearMinute(30)
    .create();

  Logger.log('✅ 已設定每日 07:30 自動掃描 Gmail 帳單並寫入日曆！');
}

/**
 * 設定每 6 小時自動整理 Gmail 收件匣（分類貼標籤、歸檔過期驗證碼與促銷、掃描帳單）
 */
function setupMailAutoOrganizeTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function (t) {
    if (t.getHandlerFunction() === 'runScheduledMailOrganize') {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger('runScheduledMailOrganize')
    .timeBased()
    .everyHours(6)
    .create();

  Logger.log('✅ 已設定每 6 小時自動整理 Gmail 收件匣！');
}

function runScheduledMailOrganize() {
  const res = organizeGmailInbox_({
    applyLabels: true,
    archiveOldOtpDays: 3,
    archiveOldPromoDays: 7,
    scanBills: true
  });
  Logger.log('📬 自動整理完成：' + JSON.stringify(res));
}

/**
 * 手動測試 Gmail 帳單掃描（結果會顯示在 GAS 執行紀錄中）
 */
function testScanBills() {
  const res = scanGmailBillsAndAddToCalendar();
  Logger.log(JSON.stringify(res, null, 2));
}

/* ============================================================================
 * 日期與儲存工具函式
 * ========================================================================== */

function parseLocalDate_(yyyyMmDd) {
  const parts = yyyyMmDd.split('-').map(Number);
  return new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0);
}

function parseLocalDateTime_(yyyyMmDd, hhMm) {
  const d = yyyyMmDd.split('-').map(Number);
  const t = hhMm.split(':').map(Number);
  return new Date(d[0], d[1] - 1, d[2], t[0] || 0, t[1] || 0, 0, 0);
}

function formatDateKey_(dateObj, tz) {
  return Utilities.formatDate(dateObj, tz, 'yyyy-MM-dd');
}

function loadProcessedIds_(props) {
  try {
    const raw = props.getProperty('PROCESSED_BILL_IDS');
    return raw ? JSON.parse(raw) : {};
  } catch (e) {
    return {};
  }
}

function saveProcessedIds_(props, mapObj) {
  const entries = Object.keys(mapObj).map(function (k) {
    return [k, mapObj[k]];
  });
  entries.sort(function (a, b) {
    return b[1] - a[1];
  });
  const trimmed = {};
  entries.slice(0, CONFIG.MAX_STORED_MSG_IDS).forEach(function (pair) {
    trimmed[pair[0]] = pair[1];
  });
  props.setProperty('PROCESSED_BILL_IDS', JSON.stringify(trimmed));
}
