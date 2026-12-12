const STORAGE_KEY_SETTINGS = 'smartcal_settings_v1';
const STORAGE_KEY_CACHE = 'smartcal_cache_v1';
const STORAGE_KEY_NOTIFIED = 'smartcal_notified_v1';
const STORAGE_KEY_NOTIF_URLS = 'smartcal_notif_urls_v1';
const ALARM_TICK = 'smartcal-reminder-tick';

const MEETING_PATTERNS = [
  /https:\/\/meet\.google\.com\/[a-z0-9-]+(?:[/?#][^\s<>)"']*)?/i,
  /https:\/\/(?:[a-z0-9-]+\.)?zoom\.us\/(?:j|my|wc|s)\/[^\s<>)"']+/i,
  /https:\/\/teams\.(?:microsoft|live)\.com\/[^\s<>)"']+/i,
  /https:\/\/(?:[a-z0-9-]+\.)?webex\.com\/[^\s<>)"']+/i,
  /https:\/\/line\.me\/R\/meeting\/[^\s<>)"']+/i,
  /https:\/\/(?:meet\.jit\.si|whereby\.com|app\.gather\.town)\/[^\s<>)"']+/i
];

function toDateKey(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysKey(baseDate, delta) {
  const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + delta);
  return toDateKey(d);
}

function extractMeetingUrl(ev) {
  const text = `${ev.location || ''}\n${ev.description || ''}`;
  for (const rx of MEETING_PATTERNS) {
    const m = text.match(rx);
    if (m) return m[0].replace(/[.,;:!?)\]}>]+$/, '');
  }
  return null;
}

function collectCachedEvents(cache) {
  if (!cache || typeof cache !== 'object') return [];
  const seen = new Set();
  const out = [];
  const pushList = (arr) => {
    if (!Array.isArray(arr)) return;
    for (const ev of arr) {
      if (!ev || !ev.startDate) continue;
      const key = `${ev.id || ''}|${ev.startDate}|${ev.startTime || ''}`;
      if (!seen.has(key)) {
        seen.add(key);
        out.push(ev);
      }
    }
  };
  pushList(cache.events);
  if (cache.months && typeof cache.months === 'object') {
    Object.values(cache.months).forEach((entry) => {
      if (entry && Array.isArray(entry.events)) pushList(entry.events);
    });
  }
  return out;
}

function parseMinutes(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return null;
  const parts = hhmm.split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

async function updateBadgeAndReminders() {
  if (!chrome.storage || !chrome.storage.local) return;
  const store = await chrome.storage.local.get([
    STORAGE_KEY_SETTINGS,
    STORAGE_KEY_CACHE,
    STORAGE_KEY_NOTIFIED,
    STORAGE_KEY_NOTIF_URLS
  ]);

  const settings = store[STORAGE_KEY_SETTINGS] || {};
  const cache = store[STORAGE_KEY_CACHE] || null;
  const hiddenSet = new Set(Array.isArray(settings.hiddenCalendars) ? settings.hiddenCalendars : []);

  const now = new Date();
  const todayKey = toDateKey(now);
  const billEndKey = addDaysKey(now, 3);
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const allEvents = collectCachedEvents(cache).filter(
    (ev) => !hiddenSet.has(ev.calendarId) && !hiddenSet.has(ev.calendarName)
  );
  const allTasks = Array.isArray(cache && cache.tasks) ? cache.tasks : [];

  // 1. 工具列圖示徽章（今日待處理數 + 3 天內帳單紅燈提醒）
  let todayRemainingCount = 0;
  let urgentBillSoon = false;

  for (const ev of allEvents) {
    const startKey = ev.startDate;
    const endKey = ev.endDate || ev.startDate;
    if (ev.isBill && startKey >= todayKey && startKey <= billEndKey) {
      urgentBillSoon = true;
    }
    if (todayKey >= startKey && todayKey <= endKey) {
      if (ev.isAllDay || !ev.startTime) {
        todayRemainingCount++;
      } else {
        const endM = parseMinutes(ev.endTime);
        const startM = parseMinutes(ev.startTime);
        const cutoff = endM !== null ? endM : (startM !== null ? startM + 60 : 1440);
        if (cutoff >= nowMins) {
          todayRemainingCount++;
        }
      }
    }
  }

  for (const t of allTasks) {
    if (t && !t.completed && t.dueDate && t.dueDate <= todayKey) {
      todayRemainingCount++;
    }
  }

  if (chrome.action && chrome.action.setBadgeText) {
    if (settings.showBadge === false) {
      chrome.action.setBadgeText({ text: '' });
    } else if (todayRemainingCount > 0 || urgentBillSoon) {
      const badgeText = todayRemainingCount > 99
        ? '99+'
        : (todayRemainingCount > 0 ? String(todayRemainingCount) : '!');
      chrome.action.setBadgeText({ text: badgeText });
      chrome.action.setBadgeBackgroundColor({
        color: urgentBillSoon ? '#dc2626' : '#2563eb'
      });
      if (chrome.action.setBadgeTextColor) {
        chrome.action.setBadgeTextColor({ color: '#ffffff' });
      }
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  }

  // 2. 桌面會議提醒（預設會議前 10 分鐘，或依行程設定之提醒時間）
  if (settings.desktopNotifications === false || !chrome.notifications) return;

  const notifiedMap = (store[STORAGE_KEY_NOTIFIED] && typeof store[STORAGE_KEY_NOTIFIED] === 'object')
    ? { ...store[STORAGE_KEY_NOTIFIED] }
    : {};
  const urlMap = (store[STORAGE_KEY_NOTIF_URLS] && typeof store[STORAGE_KEY_NOTIF_URLS] === 'object')
    ? { ...store[STORAGE_KEY_NOTIF_URLS] }
    : {};

  // 清理非今日的舊通知記錄
  let mapChanged = false;
  for (const k of Object.keys(notifiedMap)) {
    if (!k.startsWith(todayKey + '|')) {
      delete notifiedMap[k];
      mapChanged = true;
    }
  }

  for (const ev of allEvents) {
    if (ev.isAllDay || !ev.startTime) continue;
    const startKey = ev.startDate;
    const endKey = ev.endDate || ev.startDate;
    if (todayKey < startKey || todayKey > endKey) continue;

    const startM = parseMinutes(ev.startTime);
    if (startM === null) continue;

    const leadMins = (Array.isArray(ev.popupReminders) && ev.popupReminders.length > 0)
      ? Math.min(60, Math.max(0, Number(ev.popupReminders[0]) || 10))
      : 10;
    const diff = startM - nowMins;
    if (diff < 0 || diff > leadMins) continue;

    const dedupeKey = `${todayKey}|${ev.id || ev.title}|${ev.startTime}`;
    if (notifiedMap[dedupeKey]) continue;

    notifiedMap[dedupeKey] = Date.now();
    mapChanged = true;

    const meetingUrl = extractMeetingUrl(ev);
    const notifId = `smartcal_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (meetingUrl) {
      urlMap[notifId] = meetingUrl;
    }

    const timingLabel = diff <= 1 ? '即將開始' : `${diff} 分鐘後開始`;
    const msgParts = [`${ev.startTime}${ev.endTime ? '–' + ev.endTime : ''}（${timingLabel}）`];
    if (ev.location) msgParts.push(`📍 ${ev.location}`);

    const opts = {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: `📅 ${ev.title || '即將開始的行程'}`,
      message: msgParts.join('\n'),
      priority: 2
    };
    if (meetingUrl) {
      opts.buttons = [{ title: '直接加入會議 ↗' }];
    }

    try {
      chrome.notifications.create(notifId, opts);
    } catch {}
  }

  if (mapChanged) {
    await chrome.storage.local.set({
      [STORAGE_KEY_NOTIFIED]: notifiedMap,
      [STORAGE_KEY_NOTIF_URLS]: urlMap
    });
  }
}

function configureBehavior() {
  // 點擊工具列圖示直接彈出浮動視窗（不擠壓網頁）
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: false })
      .catch((err) => console.error('setPanelBehavior failed:', err));
  }

  // 右鍵工具列圖示保留「在側邊欄開啟」選項
  if (chrome.contextMenus) {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'smartcal-open-sidepanel',
        title: '改在側邊欄開啟 Smart Calendar',
        contexts: ['action']
      });
    });
  }

  // 每分鐘檢查一次即將開始的會議提醒與工具列徽章
  if (chrome.alarms) {
    chrome.alarms.create(ALARM_TICK, { periodInMinutes: 1 });
  }

  updateBadgeAndReminders().catch(() => {});
}

chrome.runtime.onInstalled.addListener(configureBehavior);
chrome.runtime.onStartup.addListener(configureBehavior);

if (chrome.alarms) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm && alarm.name === ALARM_TICK) {
      updateBadgeAndReminders().catch(() => {});
    }
  });
}

if (chrome.storage && chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes[STORAGE_KEY_CACHE] || changes[STORAGE_KEY_SETTINGS])) {
      updateBadgeAndReminders().catch(() => {});
    }
  });
}

if (chrome.notifications) {
  const openNotifMeeting = async (notifId) => {
    try {
      const store = await chrome.storage.local.get([STORAGE_KEY_NOTIF_URLS]);
      const urlMap = store[STORAGE_KEY_NOTIF_URLS] || {};
      const url = urlMap[notifId];
      if (url && chrome.tabs && chrome.tabs.create) {
        chrome.tabs.create({ url });
      }
      chrome.notifications.clear(notifId);
    } catch {}
  };
  chrome.notifications.onButtonClicked.addListener((notifId) => {
    openNotifMeeting(notifId);
  });
  chrome.notifications.onClicked.addListener((notifId) => {
    openNotifMeeting(notifId);
  });
}

if (chrome.contextMenus) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === 'smartcal-open-sidepanel' && tab && tab.windowId !== undefined) {
      if (chrome.sidePanel && chrome.sidePanel.open) {
        chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
      }
    }
  });
}
