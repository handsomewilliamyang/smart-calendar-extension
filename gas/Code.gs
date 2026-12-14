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

const API_VERSION = '2.5.0';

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
  MAX_STORED_MSG_IDS: 400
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
      const skipTasks = params.skipTasks === '1';
      const calPayload = getCalendarEvents_(startStr, endStr);
      const tasksPayload = skipTasks ? null : getGoogleTasks_();
      const lastScan = PropertiesService.getScriptProperties().getProperty('LAST_BILL_SCAN_AT') || null;

      const respObj = {
        ok: true,
        apiVersion: API_VERSION,
        timeZone: Session.getScriptTimeZone(),
        calendars: calPayload.calendars,
        events: calPayload.events,
        tasksSkipped: skipTasks,
        lastBillScanAt: lastScan
      };
      if (tasksPayload) {
        respObj.taskLists = tasksPayload.taskLists;
        respObj.tasks = tasksPayload.tasks;
        respObj.tasksEnabled = tasksPayload.enabled;
        respObj.tasksError = tasksPayload.error || null;
      }
      return jsonResponse_(respObj);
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
      const limit = Math.min(50, Math.max(1, Number(params.limit) || 20));
      const offset = Math.max(0, Number(params.offset) || 0);
      const folder = String(params.folder || 'inbox');
      const q = String(params.q || '').trim();
      const includeLabels = params.includeLabels !== '0';
      const noCache = params.nocache === '1';
      const mailPayload = getGmailList_(limit, folder, q, includeLabels, noCache, offset);
      return jsonResponse_({
        ok: true,
        apiVersion: API_VERSION,
        provider: 'gmail',
        ...mailPayload
      });
    }

    if (action === 'getMailBadge') {
      const badgePayload = getGmailBadge_();
      return jsonResponse_({
        ok: true,
        apiVersion: API_VERSION,
        ...badgePayload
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

    if (action === 'getAttachment') {
      const messageId = String(params.messageId || '').trim();
      const index = Math.max(0, Number(params.index) || 0);
      if (!messageId) {
        throw new Error('缺少 messageId 參數');
      }
      const att = getGmailAttachment_(messageId, index);
      return jsonResponse_({
        ok: true,
        apiVersion: API_VERSION,
        attachment: att
      });
    }

    if (action === 'previewSmartClean') {
      const preview = previewGmailSmartClean_(params.trashDays);
      return jsonResponse_({
        ok: true,
        apiVersion: API_VERSION,
        preview: preview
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

    if (action === 'toggleBillPaid') {
      const updated = toggleCalendarBillPaid_(body);
      return jsonResponse_({ ok: true, event: updated });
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

    if (action === 'mailBatchAction') {
      const res = executeGmailBatchAction_(body);
      return jsonResponse_({ ok: true, ...res });
    }

    if (action === 'sendMail') {
      const res = sendGmailMessage_(body);
      return jsonResponse_({ ok: true, ...res });
    }

    if (action === 'runSmartClean') {
      const res = runGmailSmartClean_(body.options || {});
      return jsonResponse_({ ok: true, ...res });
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
  const calEntries = calendars.map(function (cal) {
    let isPrimary = false;
    let writable = false;
    try {
      isPrimary = cal.isMyPrimaryCalendar();
    } catch (e) {}
    try {
      writable = cal.isOwnedByMe();
    } catch (e) {}
    const id = cal.getId();
    const name = cal.getName();
    const color = cal.getColor() || '#2563eb';
    return {
      cal: cal,
      id: id,
      name: name,
      color: color,
      writable: writable,
      isPrimary: isPrimary,
      isBirthdays: /#contacts@group\.v\.calendar\.google\.com/i.test(id) || /^Birthdays$|^生日$/i.test(name)
    };
  });

  const calendarList = calEntries.map(function (c) {
    return {
      id: c.id,
      name: c.name,
      color: c.color,
      writable: c.writable,
      isPrimary: c.isPrimary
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

  const nowMs = Date.now();
  const results = [];
  const seenKeys = {};

  calEntries.forEach(function (entry) {
    const cal = entry.cal;
    const calId = entry.id;
    const calName = entry.name;
    const calColor = entry.color;
    const isPrimaryCal = entry.isPrimary;
    const isBirthdaysCal = entry.isBirthdays;
    const isWritableCal = entry.writable;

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

      const isPaid =
        title.indexOf('[已繳]') !== -1 ||
        desc.indexOf('[bill-paid]') !== -1;

      const isBill =
        isPaid ||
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
      const resolvedColor = resolveEventColorHex_(evColorId, effectiveCalColor, isBill, isPaid);

      // 僅對可寫入日曆讀取 isRecurring，並僅對未來／進行中非全天事件讀取提醒，大幅減少 GAS RPC 次數
      let isRecurring = false;
      if (isWritableCal) {
        try {
          isRecurring = Boolean(ev.isRecurringEvent());
        } catch (e) {}
      }

      let popupReminders = [];
      if (isWritableCal && !isAllDay && endTime.getTime() >= nowMs - 3600000) {
        try {
          const rawRem = ev.getPopupReminders();
          if (Array.isArray(rawRem)) {
            popupReminders = rawRem.filter(function (m) {
              return typeof m === 'number' && !isNaN(m) && m >= 0;
            });
          }
        } catch (e) {}
      }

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
        isPaid: isPaid,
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

function resolveEventColorHex_(eventColorId, calendarHex, isBill, isPaid) {
  if (isPaid) {
    return '#059669';
  }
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

function toggleCalendarBillPaid_(payload) {
  const origCalId = payload.originalCalendarId || payload.calendarId || '';
  const found = findCalendarEventInstance_(origCalId, payload.eventId, payload.originalStartIso);
  const ev = found.ev;
  const paid = Boolean(payload.paid);

  const rawTitle = String(ev.getTitle() || '').trim();
  const baseTitle = rawTitle
    .replace(/^(?:✅|💳)\s*/, '')
    .replace(/^\[(?:已繳|繳費)\]\s*/, '')
    .trim() || '帳單繳費';

  const nextTitle = paid ? ('✅ [已繳] ' + baseTitle) : (CONFIG.BILL_TITLE_PREFIX + baseTitle);
  ev.setTitle(nextTitle);

  let desc = String(ev.getDescription() || '').replace(/\n?\[bill-paid\]/g, '').trim();
  if (paid) {
    desc = desc ? (desc + '\n[bill-paid]') : '[bill-paid]';
  }
  ev.setDescription(desc);

  try {
    ev.setColor(paid ? CalendarApp.EventColor.GREEN : CalendarApp.EventColor.RED);
  } catch (e) {}

  return {
    id: ev.getId(),
    title: nextTitle,
    isPaid: paid,
    color: paid ? '#059669' : '#dc2626'
  };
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
 * Gmail 原生收件匣與智慧整理（v2.3.0 — 零 API Key，完全走 Gmail 原生分類與標籤）
 * ========================================================================== */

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

function getCachedGmailUserLabels_(forceRefresh) {
  const cacheKey = 'smartcal_gmail_labels_v1';
  let cache = null;
  try {
    cache = CacheService.getUserCache();
    if (!forceRefresh && cache) {
      const hit = cache.get(cacheKey);
      if (hit) {
        return JSON.parse(hit);
      }
    }
  } catch (e) {}

  const userLabels = [];
  try {
    GmailApp.getUserLabels().slice(0, 30).forEach(function (lb) {
      // 不在迴圈內呼叫 lb.getUnreadCount()，避免高達 30 次額外 RPC 拖慢同步速度
      userLabels.push({
        name: lb.getName(),
        unreadCount: 0
      });
    });
    userLabels.sort(function (a, b) {
      return a.name.localeCompare(b.name);
    });
    if (cache) {
      cache.put(cacheKey, JSON.stringify(userLabels), 600);
    }
  } catch (e) {}
  return userLabels;
}

function getGmailList_(limit, folder, q, includeLabels, noCache, offset) {
  let query = 'in:inbox';
  let activeLabelName = '';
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
      activeLabelName = lbRaw;
      query = 'label:"' + lbRaw + '" -in:trash';
    }
  }
  if (q) {
    query = query + ' ' + q;
  }

  // 1. 一次搜尋取得討論串清單（多抓 1 筆以判斷是否還有下一頁，1 RPC）
  const startOffset = Math.max(0, Number(offset) || 0);
  const rawThreads = GmailApp.search(query, startOffset, limit + 1);
  const hasMore = rawThreads.length > limit;
  const threads = hasMore ? rawThreads.slice(0, limit) : rawThreads;

  const unreadCount = GmailApp.getInboxUnreadCount();
  let userEmail = '';
  try {
    userEmail = Session.getActiveUser().getEmail() || '';
  } catch (e) {}

  // 2. 僅在需要時回傳快取的使用者標籤清單（快取命中 0 RPC）
  const userLabels = includeLabels === false ? null : getCachedGmailUserLabels_(Boolean(noCache));

  // 3. 關鍵加速：使用官方批次 API 一次取回所有討論串的信件（1 RPC 取代 20~30 次 RPC）
  const threadMessages = threads.length > 0 ? GmailApp.getMessagesForThreads(threads) : [];

  // 4. 用 1 次批次搜尋取代每封 thread.isImportant()（僅於有未讀信時查詢，供桌面通知使用）
  const importantIdMap = {};
  if (startOffset === 0 && unreadCount > 0 && !q && (folder === 'inbox' || folder === 'primary' || folder === 'unread')) {
    try {
      const impThreads = GmailApp.search('in:inbox is:unread is:important', 0, 10);
      for (var k = 0; k < impThreads.length; k++) {
        importantIdMap[impThreads[k].getId()] = true;
      }
    } catch (e) {}
  }

  const messagesOut = [];

  for (var i = 0; i < threads.length; i++) {
    const thread = threads[i];
    const msgs = threadMessages[i];
    if (!msgs || msgs.length === 0) continue;

    const latest = msgs[msgs.length - 1];
    const subject = latest.getSubject() || '(無主旨)';
    const rawFrom = latest.getFrom() || '';
    const parsedFrom = parseFromHeader_(rawFrom);
    // 先截取前 650 字再做空白壓縮，避免對數百 KB 行銷信整篇跑正規表達式
    const snippet = String(latest.getPlainBody() || '')
      .slice(0, 650)
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 220);

    const msgId = latest.getId();
    const threadId = thread.getId();

    // 直接從批次載入的 msgs 判斷未讀／星號，零額外 RPC
    let isUnread = false;
    let isStarred = false;
    for (var mIdx = 0; mIdx < msgs.length; mIdx++) {
      if (msgs[mIdx].isUnread()) isUnread = true;
      if (msgs[mIdx].isStarred()) isStarred = true;
    }

    const isImp = folder === 'important' ? true : Boolean(importantIdMap[threadId]);
    const labels = activeLabelName ? [activeLabelName] : [];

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
      unread: isUnread,
      starred: isStarred,
      important: isImp,
      messageCount: msgs.length,
      labels: labels,
      hasAttachments: false,
      webUrl: 'https://mail.google.com/mail/u/0/#inbox/' + threadId
    });
  }

  const result = {
    email: userEmail,
    unreadCount: unreadCount,
    hasMore: hasMore,
    offset: startOffset,
    messages: messagesOut
  };
  if (userLabels !== null) {
    result.userLabels = userLabels;
  }
  return result;
}

/**
 * 超輕量背景輪詢端點：只查未讀數＋最新 5 封重要未讀信，供 Chrome 背景 Service Worker 即時更新紅點與通知
 */
function getGmailBadge_() {
  const unreadCount = GmailApp.getInboxUnreadCount();
  const importantUnread = [];

  if (unreadCount > 0) {
    try {
      const impThreads = GmailApp.search('in:inbox is:unread is:important', 0, 5);
      if (impThreads.length > 0) {
        const batch = GmailApp.getMessagesForThreads(impThreads);
        for (var i = 0; i < impThreads.length; i++) {
          const msgs = batch[i];
          if (!msgs || msgs.length === 0) continue;
          const latest = msgs[msgs.length - 1];
          const parsedFrom = parseFromHeader_(latest.getFrom() || '');
          const threadId = impThreads[i].getId();
          importantUnread.push({
            key: 'gmail:' + latest.getId(),
            provider: 'gmail',
            fromName: parsedFrom.name,
            subject: latest.getSubject() || '(無主旨)',
            category: 'important',
            webUrl: 'https://mail.google.com/mail/u/0/#inbox/' + threadId,
            date: latest.getDate().toISOString()
          });
        }
      }
    } catch (e) {}
  }

  return {
    unreadCount: unreadCount,
    importantUnread: importantUnread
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

  function extractAttMeta(m) {
    const out = [];
    try {
      m.getAttachments({ includeInlineImages: false }).forEach(function (att, idx) {
        out.push({
          index: idx,
          name: att.getName(),
          contentType: att.getContentType(),
          size: att.getSize()
        });
      });
    } catch (e) {}
    return out;
  }

  const attachments = extractAttMeta(msg);
  const currentId = msg.getId();

  // 回傳同討論串的來回歷史訊息（最多最新 12 封），讓閱讀器可展開完整對話串
  const threadMessages = [];
  try {
    const allMsgs = thread.getMessages();
    const recentMsgs = allMsgs.length > 12 ? allMsgs.slice(allMsgs.length - 12) : allMsgs;
    recentMsgs.forEach(function (m) {
      const mId = m.getId();
      const pf = parseFromHeader_(m.getFrom() || '');
      const isCur = mId === currentId;
      threadMessages.push({
        id: mId,
        isCurrent: isCur,
        fromName: pf.name,
        fromEmail: pf.email,
        to: m.getTo() || '',
        date: m.getDate().toISOString(),
        plainBody: isCur ? plainBody : (m.getPlainBody() || '').slice(0, 20000),
        htmlBody: isCur ? '' : (m.getBody() || '').slice(0, 60000),
        attachments: isCur ? attachments : extractAttMeta(m)
      });
    });
  } catch (e) {}

  const unsubscribeUrl = extractUnsubscribeUrl_(msg, htmlBody);

  return {
    id: currentId,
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
    threadMessages: threadMessages,
    unsubscribeUrl: unsubscribeUrl,
    webUrl: 'https://mail.google.com/mail/u/0/#inbox/' + thread.getId()
  };
}

function extractUnsubscribeUrl_(msg, htmlBody) {
  try {
    const header = String(msg.getHeader('List-Unsubscribe') || '');
    if (header) {
      const httpsMatch = header.match(/<\s*(https?:\/\/[^>\s]+)\s*>/i);
      if (httpsMatch && httpsMatch[1]) {
        return httpsMatch[1];
      }
    }
  } catch (e) {}

  try {
    const html = String(htmlBody || '');
    if (html) {
      const linkRx = /<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]{0,120}?)<\/a>/gi;
      let m;
      while ((m = linkRx.exec(html)) !== null) {
        const label = m[2].replace(/<[^>]+>/g, '').trim();
        if (/取消訂閱|退訂|不再接收|unsubscribe|opt[\s-]?out/i.test(label)) {
          return m[1].replace(/&amp;/g, '&');
        }
      }
    }
  } catch (e) {}

  return '';
}

function getGmailAttachment_(messageId, index) {
  const msg = GmailApp.getMessageById(messageId);
  if (!msg) {
    throw new Error('找不到指定的 Gmail 信件');
  }
  const atts = msg.getAttachments({ includeInlineImages: false });
  if (!atts || index < 0 || index >= atts.length) {
    throw new Error('找不到指定的附件');
  }
  const att = atts[index];
  const bytes = att.getBytes();
  const maxSize = 8 * 1024 * 1024; // 8 MB 上限，確保 GAS 回應穩定快速
  if (bytes.length > maxSize) {
    throw new Error('附件超過 8 MB，請改點右上角「↗」在 Gmail 網頁版下載');
  }
  return {
    name: att.getName() || 'attachment',
    contentType: att.getContentType() || 'application/octet-stream',
    size: bytes.length,
    base64: Utilities.base64Encode(bytes)
  };
}

function getOrCreateGmailLabel_(labelName) {
  let lb = GmailApp.getUserLabelByName(labelName);
  if (!lb) {
    lb = GmailApp.createLabel(labelName);
    try {
      CacheService.getUserCache().remove('smartcal_gmail_labels_v1');
    } catch (e) {}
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
  } else if (op === 'moveToInbox') {
    thread.moveToInbox();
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

function executeGmailBatchAction_(body) {
  const op = String(body.op || '').trim();
  const rawIds = Array.isArray(body.threadIds) ? body.threadIds : [];
  if (rawIds.length === 0) {
    return { op: op, count: 0 };
  }

  const threads = [];
  rawIds.slice(0, 50).forEach(function (id) {
    if (!id) return;
    try {
      const th = GmailApp.getThreadById(String(id).trim());
      if (th) threads.push(th);
    } catch (e) {}
  });
  if (threads.length === 0) {
    return { op: op, count: 0 };
  }

  if (op === 'trash') {
    GmailApp.moveThreadsToTrash(threads);
  } else if (op === 'archive') {
    GmailApp.moveThreadsToArchive(threads);
  } else if (op === 'markRead') {
    GmailApp.markThreadsRead(threads);
  } else if (op === 'markUnread') {
    GmailApp.markThreadsUnread(threads);
  } else if (op === 'moveToInbox') {
    GmailApp.moveThreadsToInbox(threads);
  } else {
    throw new Error('不支援的批次 Gmail 操作：' + op);
  }

  return { op: op, count: threads.length };
}

function decodeAttachmentsPayload_(rawList) {
  if (!Array.isArray(rawList) || rawList.length === 0) return [];
  const blobs = [];
  let totalBytes = 0;
  const maxTotal = 6 * 1024 * 1024; // 6 MB 上限
  rawList.slice(0, 3).forEach(function (item) {
    if (!item || !item.base64) return;
    const bytes = Utilities.base64Decode(String(item.base64));
    totalBytes += bytes.length;
    if (totalBytes > maxTotal) {
      throw new Error('附件總大小超過 6 MB 上限');
    }
    blobs.push(
      Utilities.newBlob(
        bytes,
        String(item.contentType || 'application/octet-stream'),
        String(item.name || 'attachment')
      )
    );
  });
  return blobs;
}

function sendGmailMessage_(body) {
  const to = String(body.to || '').trim();
  const cc = String(body.cc || '').trim();
  const subject = String(body.subject || '').trim();
  const textBody = String(body.body || '').trim();
  const mode = String(body.mode || '').trim();
  const replyToMessageId = String(body.replyToMessageId || '').trim();
  const forwardMessageId = String(body.forwardMessageId || '').trim();
  const attachments = decodeAttachmentsPayload_(body.attachments);

  const opts = {};
  if (cc) opts.cc = cc;
  if (attachments.length > 0) opts.attachments = attachments;

  // 1. 轉寄（Forward）
  if (mode === 'forward' || forwardMessageId) {
    const targetId = forwardMessageId || replyToMessageId;
    if (!targetId) throw new Error('缺少要轉寄的原信件 ID');
    if (!to) throw new Error('請輸入轉寄對象的 Email');
    const orig = GmailApp.getMessageById(targetId);
    if (!orig) throw new Error('找不到要轉寄的原信件');

    if (textBody) {
      const origPlain = (orig.getPlainBody() || '').slice(0, 20000);
      const origDate = orig.getDate() ? Utilities.formatDate(orig.getDate(), Session.getScriptTimeZone(), 'yyyy/MM/dd HH:mm') : '';
      opts.body =
        textBody +
        '\n\n---------- 轉寄的郵件 ----------\n' +
        '寄件者：' + (orig.getFrom() || '') + '\n' +
        '日期：' + origDate + '\n' +
        '主旨：' + (orig.getSubject() || '(無主旨)') + '\n\n' +
        origPlain;
    }
    orig.forward(to, opts);
    return { sent: true, mode: 'forward' };
  }

  if (!textBody) {
    throw new Error('信件內容不能為空');
  }

  // 2. 回覆／全部回覆（Reply / Reply All）
  if (replyToMessageId) {
    const orig = GmailApp.getMessageById(replyToMessageId);
    if (!orig) throw new Error('找不到要回覆的原信件');
    if (mode === 'replyAll' || body.replyAll) {
      orig.replyAll(textBody, opts);
      return { sent: true, mode: 'replyAll' };
    }
    orig.reply(textBody, opts);
    return { sent: true, mode: 'reply' };
  }

  // 3. 撰寫新信（Compose）
  if (!to) {
    throw new Error('請輸入收件人 Email');
  }
  GmailApp.sendEmail(to, subject || '(無主旨)', textBody, opts);
  return { sent: true, mode: 'compose' };
}

/**
 * 智慧整理預覽（完全走 Gmail 原生分類與語法，零 API Key、先掃描不改動任何信件）
 */
const POLICY_LABEL_NAME = '保單資訊';
const POLICY_MAIL_QUERY =
  '(電子保單 OR 保單寄送 OR 產物保險 OR 網路投保 OR 投保審核 OR 強制險 OR 任意險 OR 汽車險 OR 機車險 OR 旅平險 OR 壽險保單 OR 續保通知 OR 要保書 OR 保險單 OR "e-policy" OR "epolicy")';

const CREDIT_CARD_LABEL_NAME = '信用卡資訊';
const CREDIT_CARD_STATEMENT_QUERY =
  '((信用卡 (帳單 OR 對帳單 OR 電子帳單 OR 消費明細 OR 繳款截止 OR 應繳 OR 結帳)) OR "信用卡帳單" OR "信用卡對帳單" OR "信用卡電子帳單" OR "信用卡電子對帳單" OR "credit card statement")';

const PROP_SMART_CLEAN_TRASH_DAYS = 'SMART_CLEAN_TRASH_DAYS';

function resolveSmartCleanTrashDays_(rawDays, savePref) {
  let days = Number(rawDays);
  if (!isNaN(days) && days >= 1 && days <= 90) {
    days = Math.round(days);
    if (savePref) {
      try {
        PropertiesService.getUserProperties().setProperty(PROP_SMART_CLEAN_TRASH_DAYS, String(days));
      } catch (e) {}
    }
    return days;
  }
  try {
    const saved = Number(PropertiesService.getUserProperties().getProperty(PROP_SMART_CLEAN_TRASH_DAYS));
    if (!isNaN(saved) && saved >= 1 && saved <= 90) {
      return Math.round(saved);
    }
  } catch (e) {}
  return 14;
}

function buildSmartCleanQueries_(trashDays) {
  const days = resolveSmartCleanTrashDays_(trashDays, false);
  return {
    policies: 'in:inbox ' + POLICY_MAIL_QUERY + ' -in:trash',
    creditCardOld: '(label:"' + CREDIT_CARD_LABEL_NAME + '" OR ' + CREDIT_CARD_STATEMENT_QUERY + ') older_than:30d -is:starred -in:trash',
    creditCardRecent: 'in:inbox ' + CREDIT_CARD_STATEMENT_QUERY + ' newer_than:30d -in:trash',
    olderThan14d: 'in:inbox older_than:' + days + 'd -is:starred -label:"' + CREDIT_CARD_LABEL_NAME + '" -label:"' + POLICY_LABEL_NAME + '"',
    promotions: 'in:inbox category:promotions older_than:7d -is:starred',
    social: 'in:inbox category:social older_than:7d -is:starred',
    otp: 'in:inbox older_than:3d -is:starred (驗證碼 OR 動態密碼 OR 一次性密碼 OR "verification code" OR "security code" OR "one-time password" OR "登入通知")',
    readUpdates: 'in:inbox category:updates older_than:14d is:read -is:starred'
  };
}

function previewGmailSmartClean_(rawTrashDays) {
  const days = resolveSmartCleanTrashDays_(rawTrashDays, false);
  const queries = buildSmartCleanQueries_(days);
  const result = { trashDays: days };
  Object.keys(queries).forEach(function (key) {
    const threads = GmailApp.search(queries[key], 0, 100);
    const samples = threads.slice(0, 3).map(function (th) {
      return th.getFirstMessageSubject() || "(無主旨)";
    });
    result[key] = {
      count: threads.length,
      capped: threads.length >= 100,
      samples: samples
    };
  });
  return result;
}

/**
 * 執行智慧整理（嚴格依序執行，確保保單永久保留、信用卡 30 天規則與一般信件 N 天規則互不衝突）：
 * 1. syncBills：先掃描帳單寫入 Google 日曆（避免歸檔或刪除前漏掃）
 * 2. organizePolicies：電子保單／投保通知 → 標記並歸檔至「保單資訊」（永久保留，絕不刪除）
 * 3. trashCreditCardOld：超過 1 個月（30 天）的信用卡對帳單／信用卡資訊標籤信件（未加星號）→ 直接移至垃圾桶
 * 4. organizeCreditCardRecent：1 個月內的信用卡對帳單 → 標記並歸檔至「信用卡資訊」標籤（免受 N 天刪信影響）
 * 5. trashOlderThan14d：其餘超過 trashDays 天（預設 14 天，可自訂 3/7/14/30 天）的收件匣信件（未加星號）→ 直接移至垃圾桶
 * 6. 其餘勾選分類（促銷／社交／驗證碼／舊已讀通知）→ 標為已讀並封存
 */
function runGmailSmartClean_(options) {
  const opts = options || {};
  const trashDays = resolveSmartCleanTrashDays_(opts.trashDays, Boolean(opts.trashDays));
  const queries = buildSmartCleanQueries_(trashDays);

  const stats = {
    trashDays: trashDays,
    organizedPolicies: 0,
    trashedCreditCardOld: 0,
    organizedCreditCardRecent: 0,
    trashedOlderThan14d: 0,
    promotions: 0,
    social: 0,
    otp: 0,
    readUpdates: 0,
    totalArchived: 0,
    billsAdded: 0
  };

  function trashByKey(key) {
    let total = 0;
    for (let batch = 0; batch < 3; batch++) {
      const threads = GmailApp.search(queries[key], 0, 100);
      if (threads.length === 0) break;
      GmailApp.markThreadsRead(threads);
      GmailApp.moveThreadsToTrash(threads);
      total += threads.length;
      if (threads.length < 100) break;
    }
    return total;
  }

  function archiveByKey(key) {
    const threads = GmailApp.search(queries[key], 0, 100);
    if (threads.length === 0) return 0;
    GmailApp.markThreadsRead(threads);
    GmailApp.moveThreadsToArchive(threads);
    return threads.length;
  }

  // 1. 先掃描新帳單寫入 Google 日曆
  if (opts.syncBills) {
    try {
      const billRes = scanGmailBillsAndAddToCalendar();
      stats.billsAdded = billRes.addedCount || 0;
    } catch (err) {}
  }

  // 2. 保單類信件（明台產物、電子保單、投保通知等）：標記並永久歸檔至「保單資訊」，絕不刪除
  if (opts.organizePolicies) {
    const policyLabel = getOrCreateGmailLabel_(POLICY_LABEL_NAME);
    let totalPolicies = 0;
    for (let batch = 0; batch < 2; batch++) {
      const threads = GmailApp.search(queries.policies, 0, 100);
      if (threads.length === 0) break;
      policyLabel.addToThreads(threads);
      GmailApp.moveThreadsToArchive(threads);
      totalPolicies += threads.length;
      if (threads.length < 100) break;
    }
    stats.organizedPolicies = totalPolicies;
  }

  // 3. 超過 1 個月的信用卡對帳單（含已標記「信用卡資訊」的舊帳單）直接移至垃圾桶
  if (opts.trashCreditCardOld) {
    stats.trashedCreditCardOld = trashByKey('creditCardOld');
  }

  // 4. 1 個月內的信用卡對帳單：標記並存放至「信用卡資訊」分類（歸檔出收件匣，安全保留 30 天）
  if (opts.organizeCreditCardRecent) {
    const ccLabel = getOrCreateGmailLabel_(CREDIT_CARD_LABEL_NAME);
    let totalOrganized = 0;
    for (let batch = 0; batch < 2; batch++) {
      const threads = GmailApp.search(queries.creditCardRecent, 0, 100);
      if (threads.length === 0) break;
      ccLabel.addToThreads(threads);
      GmailApp.moveThreadsToArchive(threads);
      totalOrganized += threads.length;
      if (threads.length < 100) break;
    }
    stats.organizedCreditCardRecent = totalOrganized;
  }

  // 5. 其餘超過 trashDays 天的未加星號收件匣信件（已排除信用卡資訊與保單資訊）→ 直接移至垃圾桶
  if (opts.trashOlderThan14d) {
    stats.trashedOlderThan14d = trashByKey('olderThan14d');
  }

  // 6. 其餘勾選雜信分類 → 標為已讀並封存
  if (opts.cleanPromotions) {
    stats.promotions = archiveByKey('promotions');
    stats.totalArchived += stats.promotions;
  }
  if (opts.cleanSocial) {
    stats.social = archiveByKey('social');
    stats.totalArchived += stats.social;
  }
  if (opts.cleanOtp) {
    stats.otp = archiveByKey('otp');
    stats.totalArchived += stats.otp;
  }
  if (opts.cleanReadUpdates) {
    stats.readUpdates = archiveByKey('readUpdates');
    stats.totalArchived += stats.readUpdates;
  }

  return stats;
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
    if (t.getHandlerFunction() === "scanGmailBillsAndAddToCalendar") {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger("scanGmailBillsAndAddToCalendar")
    .timeBased()
    .everyDays(1)
    .atHour(7)
    .nearMinute(30)
    .create();

  Logger.log("✅ 已設定每日 07:30 自動掃描 Gmail 帳單並寫入日曆！");
}

/**
 * 選配：設定每天早上 07:45 自動整理收件匣（含保單歸檔、信用卡對帳單 30 天歸檔／逾期刪除、自訂天數舊信刪除與帳單入曆）
 */
function setupMailAutoOrganizeTrigger() {
  const triggers = ScriptApp.getProjectTriggers();
  triggers.forEach(function (t) {
    if (t.getHandlerFunction() === "runScheduledMailOrganize") {
      ScriptApp.deleteTrigger(t);
    }
  });

  ScriptApp.newTrigger("runScheduledMailOrganize")
    .timeBased()
    .everyDays(1)
    .atHour(7)
    .nearMinute(45)
    .create();

  Logger.log("✅ 已設定每日 07:45 自動智慧整理 Gmail 收件匣（含保單歸檔、信用卡 30 天管理與自訂天數刪信）！");
}

function runScheduledMailOrganize() {
  const savedDays = resolveSmartCleanTrashDays_(null, false);
  const res = runGmailSmartClean_({
    organizePolicies: true,
    trashCreditCardOld: true,
    organizeCreditCardRecent: true,
    trashOlderThan14d: true,
    trashDays: savedDays,
    cleanPromotions: true,
    cleanSocial: true,
    cleanOtp: true,
    cleanReadUpdates: false,
    syncBills: true
  });
  Logger.log("🧹 每日智慧整理完成：" + JSON.stringify(res));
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
