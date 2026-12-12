const STORAGE_KEY_SETTINGS = 'smartcal_settings_v1';
const STORAGE_KEY_CACHE = 'smartcal_cache_v1';
const STORAGE_KEY_MAIL_CACHE = 'smartcal_mail_cache_v1';
const STORAGE_KEY_NOTIFIED = 'smartcal_notified_v1';
const STORAGE_KEY_MAIL_NOTIFIED = 'smartcal_mail_notified_v1';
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

function formatBadgeTime(hhmm) {
  if (!hhmm || typeof hhmm !== 'string') return '';
  // 去掉十位數 0（例如 09:30 -> 9:30，14:00 -> 14:00）讓窄小徽章更清楚不裁切
  return hhmm.replace(/^0(\d:\d\d)$/, '$1');
}

function formatRelMinutes(diff) {
  if (diff <= 0) return '進行中';
  if (diff === 1) return '即將開始';
  if (diff < 60) return `${diff} 分鐘後`;
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  return m > 0 ? `${h} 小時 ${m} 分後` : `${h} 小時後`;
}

async function updateBadgeAndReminders() {
  if (!chrome.storage || !chrome.storage.local) return;
  const store = await chrome.storage.local.get([
    STORAGE_KEY_SETTINGS,
    STORAGE_KEY_CACHE,
    STORAGE_KEY_MAIL_CACHE,
    STORAGE_KEY_NOTIFIED,
    STORAGE_KEY_MAIL_NOTIFIED,
    STORAGE_KEY_NOTIF_URLS
  ]);

  const settings = store[STORAGE_KEY_SETTINGS] || {};
  const cache = store[STORAGE_KEY_CACHE] || null;
  const mailCache = store[STORAGE_KEY_MAIL_CACHE] || null;
  const mailUnreadTotal = (!mailCache || mailCache.isDemoMail)
    ? 0
    : Number((mailCache.unreadCounts && mailCache.unreadCounts.all) || 0);
  const hiddenSet = new Set(Array.isArray(settings.hiddenCalendars) ? settings.hiddenCalendars : []);

  const now = new Date();
  const todayKey = toDateKey(now);
  const billEndKey = addDaysKey(now, 3);
  const nowMins = now.getHours() * 60 + now.getMinutes();

  const allEvents = collectCachedEvents(cache).filter(
    (ev) => !hiddenSet.has(ev.calendarId) && !hiddenSet.has(ev.calendarName)
  );
  const allTasks = Array.isArray(cache && cache.tasks) ? cache.tasks : [];

  // 1. 計算下一場含時間的今日行程、剩餘待辦數與 3 天內帳單
  let todayRemainingCount = 0;
  let todayTaskCount = 0;
  let urgentBillSoon = false;
  let nextTimedEvent = null;
  let ongoingTimedEvent = null;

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
        const startM = parseMinutes(ev.startTime);
        const endM = parseMinutes(ev.endTime);
        const cutoff = endM !== null ? endM : (startM !== null ? startM + 60 : 1440);
        if (cutoff >= nowMins) {
          todayRemainingCount++;
        }
        if (startM !== null) {
          if (startM >= nowMins) {
            if (!nextTimedEvent || startM < nextTimedEvent.startM) {
              nextTimedEvent = { ev, startM };
            }
          } else if (cutoff > nowMins) {
            if (!ongoingTimedEvent || startM < ongoingTimedEvent.startM) {
              ongoingTimedEvent = { ev, startM };
            }
          }
        }
      }
    }
  }

  for (const t of allTasks) {
    if (t && !t.completed && t.dueDate && t.dueDate <= todayKey) {
      todayTaskCount++;
      todayRemainingCount++;
    }
  }

  const featuredEvent = nextTimedEvent || ongoingTimedEvent;

  // 2. 更新工具列圖示徽章（若有下場有時間的行程 → 直接顯示時間如 14:00；懸停提示同時顯示未讀郵件數）
  if (chrome.action && chrome.action.setBadgeText) {
    if (settings.showBadge === false) {
      chrome.action.setBadgeText({ text: '' });
      if (chrome.action.setTitle) {
        chrome.action.setTitle({ title: 'Smart Calendar 智慧月曆' });
      }
    } else if (featuredEvent) {
      const ev = featuredEvent.ev;
      const diff = featuredEvent.startM - nowMins;
      const badgeTime = formatBadgeTime(ev.startTime);
      const isSoon = diff >= 0 && diff <= 30;
      chrome.action.setBadgeText({ text: badgeTime });
      chrome.action.setBadgeBackgroundColor({
        color: urgentBillSoon || isSoon ? '#dc2626' : '#2563eb'
      });
      if (chrome.action.setBadgeTextColor) {
        chrome.action.setBadgeTextColor({ color: '#ffffff' });
      }
      if (chrome.action.setTitle) {
        const lines = [
          `${ev.startTime} ${ev.title || '(無標題)'}（${formatRelMinutes(diff)}）`
        ];
        if (ev.location) lines.push(`📍 ${ev.location}`);
        if (todayRemainingCount > 1 || todayTaskCount > 0) {
          lines.push(`今日尚餘 ${todayRemainingCount} 項待處理`);
        }
        if (urgentBillSoon) lines.push('💳 3 天內有帳單即將到期');
        if (mailUnreadTotal > 0) lines.push(`📬 未讀郵件 ${mailUnreadTotal} 封`);
        chrome.action.setTitle({ title: lines.join('\n') });
      }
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
      if (chrome.action.setTitle) {
        const lines = ['Smart Calendar 智慧月曆'];
        if (todayRemainingCount > 0) lines.push(`今日尚餘 ${todayRemainingCount} 項行程／待辦`);
        if (urgentBillSoon) lines.push('💳 3 天內有帳單即將到期');
        if (mailUnreadTotal > 0) lines.push(`📬 未讀郵件 ${mailUnreadTotal} 封`);
        chrome.action.setTitle({ title: lines.join('\n') });
      }
    } else if (mailUnreadTotal > 0) {
      chrome.action.setBadgeText({ text: mailUnreadTotal > 99 ? '99+' : String(mailUnreadTotal) });
      chrome.action.setBadgeBackgroundColor({ color: '#7c3aed' });
      if (chrome.action.setBadgeTextColor) {
        chrome.action.setBadgeTextColor({ color: '#ffffff' });
      }
      if (chrome.action.setTitle) {
        chrome.action.setTitle({ title: `Smart Calendar 智慧月曆\n📬 未讀郵件 ${mailUnreadTotal} 封` });
      }
    } else {
      chrome.action.setBadgeText({ text: '' });
      if (chrome.action.setTitle) {
        chrome.action.setTitle({ title: 'Smart Calendar 智慧月曆（今日無剩餘行程）' });
      }
    }
  }

  // 3. 桌面會議提醒與重要郵件提醒
  if (!chrome.notifications) return;

  const notifiedMap = (store[STORAGE_KEY_NOTIFIED] && typeof store[STORAGE_KEY_NOTIFIED] === 'object')
    ? { ...store[STORAGE_KEY_NOTIFIED] }
    : {};
  const notifiedMailMap = (store[STORAGE_KEY_MAIL_NOTIFIED] && typeof store[STORAGE_KEY_MAIL_NOTIFIED] === 'object')
    ? { ...store[STORAGE_KEY_MAIL_NOTIFIED] }
    : {};
  const urlMap = (store[STORAGE_KEY_NOTIF_URLS] && typeof store[STORAGE_KEY_NOTIF_URLS] === 'object')
    ? { ...store[STORAGE_KEY_NOTIF_URLS] }
    : {};

  let mapChanged = false;
  let mailMapChanged = false;

  for (const k of Object.keys(notifiedMap)) {
    if (!k.startsWith(todayKey + '|')) {
      delete notifiedMap[k];
      mapChanged = true;
    }
  }

  if (settings.desktopNotifications !== false) {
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
  }

  // 重要未讀郵件通知（僅對真實信箱、且 24 小時內的新信發送）
  if (mailCache && !mailCache.isDemoMail && mailCache.desktopMailNotif !== false && Array.isArray(mailCache.importantUnread)) {
    const cutoffMs = Date.now() - 24 * 60 * 60 * 1000;
    for (const item of mailCache.importantUnread.slice(0, 3)) {
      if (!item || !item.key || notifiedMailMap[item.key]) continue;
      const ts = new Date(item.date || 0).getTime();
      if (ts && ts < cutoffMs) continue;

      notifiedMailMap[item.key] = Date.now();
      mailMapChanged = true;

      const notifId = `smartmail_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      if (item.webUrl) urlMap[notifId] = item.webUrl;

      const provTag = String(item.provider || 'MAIL').toUpperCase();
      const catIcon = item.category === 'bill' ? '💳' : '📬';
      try {
        chrome.notifications.create(notifId, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('icons/icon128.png'),
          title: `${catIcon} [${provTag}] ${item.fromName || '新重要信件'}`,
          message: item.subject || '(無主旨)',
          priority: 1
        });
      } catch {}
    }
  }

  if (mapChanged || mailMapChanged) {
    // 清理超過 200 筆的郵件通知紀錄
    const mailKeys = Object.keys(notifiedMailMap);
    if (mailKeys.length > 200) {
      mailKeys
        .sort((a, b) => notifiedMailMap[a] - notifiedMailMap[b])
        .slice(0, mailKeys.length - 150)
        .forEach((k) => delete notifiedMailMap[k]);
    }
    await chrome.storage.local.set({
      [STORAGE_KEY_NOTIFIED]: notifiedMap,
      [STORAGE_KEY_MAIL_NOTIFIED]: notifiedMailMap,
      [STORAGE_KEY_NOTIF_URLS]: urlMap
    });
  }
}

function configureBehavior() {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: false })
      .catch((err) => console.error('setPanelBehavior failed:', err));
  }

  if (chrome.contextMenus) {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'smartcal-open-sidepanel',
        title: '改在側邊欄開啟 Smart Calendar',
        contexts: ['action']
      });
    });
  }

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
    if (area === 'local' && (changes[STORAGE_KEY_CACHE] || changes[STORAGE_KEY_SETTINGS] || changes[STORAGE_KEY_MAIL_CACHE])) {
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
