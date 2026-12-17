/* ==========================================================================
   Smart Calendar 側邊月曆 — Side Panel Controller
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY_SETTINGS = 'smartcal_settings_v1';
  const STORAGE_KEY_CACHE = 'smartcal_cache_v1';
  const STORAGE_KEY_WEATHER_CACHE = 'smartcal_weather_cache_v1';
  const REQUIRED_GAS_VERSION = '2.5.0';
  const AUTO_SYNC_INTERVAL_MS = 5 * 60 * 1000;
  const WEATHER_TTL_MS = 15 * 60 * 1000;
  const MAX_CACHED_MONTHS = 6;

  const DEFAULT_SETTINGS = {
    gasUrl: '',
    gasToken: '',
    weatherProvider: 'open-meteo', // 'cwa' | 'open-meteo'
    cwaApiKey: '',
    cwaCity: '臺北市',
    weatherCity: '台北',
    weatherLat: 25.033,
    weatherLon: 121.5654,
    weekStartsOn: 0, // 0 = Sunday, 1 = Monday
    theme: 'light', // light | dark | midnight | sage | oled
    accentColor: 'coral', // coral | blue | emerald | violet | amber | rose
    displayScale: 'normal', // normal | large
    widgetStyle: 'glass-dark', // glass-dark | glass-light | solid-dark | solid-light
    showLunar: true,
    showBadge: true,
    desktopNotifications: true,
    showHolidays: true,
    showTasks: true,
    deletedHolidayIds: [],
    customHolidays: [],
    hiddenCalendars: [],
    calendarColorOverrides: {},
    lastCalendarId: ''
  };

  // 行政院人事行政總處 2026（民國115年）& 2027（民國116年）台灣國定假日（含補假）
  const DEFAULT_TW_HOLIDAYS = [
    // 2026（民國115年）
    { id: 'tw-2026-01-01', date: '2026-01-01', name: '元旦（開國紀念日）', isDefault: true },
    { id: 'tw-2026-02-15', date: '2026-02-15', name: '小年夜', isDefault: true },
    { id: 'tw-2026-02-16', date: '2026-02-16', name: '農曆除夕', isDefault: true },
    { id: 'tw-2026-02-17', date: '2026-02-17', name: '春節（初一）', isDefault: true },
    { id: 'tw-2026-02-18', date: '2026-02-18', name: '春節（初二）', isDefault: true },
    { id: 'tw-2026-02-19', date: '2026-02-19', name: '春節（初三）', isDefault: true },
    { id: 'tw-2026-02-20', date: '2026-02-20', name: '春節補假', isDefault: true },
    { id: 'tw-2026-02-27', date: '2026-02-27', name: '和平紀念日補假', isDefault: true },
    { id: 'tw-2026-02-28', date: '2026-02-28', name: '和平紀念日', isDefault: true },
    { id: 'tw-2026-04-03', date: '2026-04-03', name: '兒童節補假', isDefault: true },
    { id: 'tw-2026-04-04', date: '2026-04-04', name: '兒童節', isDefault: true },
    { id: 'tw-2026-04-05', date: '2026-04-05', name: '清明節', isDefault: true },
    { id: 'tw-2026-04-06', date: '2026-04-06', name: '清明節補假', isDefault: true },
    { id: 'tw-2026-05-01', date: '2026-05-01', name: '勞動節', isDefault: true },
    { id: 'tw-2026-06-19', date: '2026-06-19', name: '端午節', isDefault: true },
    { id: 'tw-2026-09-25', date: '2026-09-25', name: '中秋節', isDefault: true },
    { id: 'tw-2026-09-28', date: '2026-09-28', name: '教師節（孔子誕辰紀念日）', isDefault: true },
    { id: 'tw-2026-10-09', date: '2026-10-09', name: '國慶日補假', isDefault: true },
    { id: 'tw-2026-10-10', date: '2026-10-10', name: '國慶日', isDefault: true },
    { id: 'tw-2026-10-25', date: '2026-10-25', name: '臺灣光復節', isDefault: true },
    { id: 'tw-2026-10-26', date: '2026-10-26', name: '光復節補假', isDefault: true },
    { id: 'tw-2026-12-25', date: '2026-12-25', name: '行憲紀念日', isDefault: true },

    // 2027（民國116年）
    { id: 'tw-2027-01-01', date: '2027-01-01', name: '元旦（開國紀念日）', isDefault: true },
    { id: 'tw-2027-02-04', date: '2027-02-04', name: '小年夜', isDefault: true },
    { id: 'tw-2027-02-05', date: '2027-02-05', name: '農曆除夕', isDefault: true },
    { id: 'tw-2027-02-06', date: '2027-02-06', name: '春節（初一）', isDefault: true },
    { id: 'tw-2027-02-07', date: '2027-02-07', name: '春節（初二）', isDefault: true },
    { id: 'tw-2027-02-08', date: '2027-02-08', name: '春節（初三）', isDefault: true },
    { id: 'tw-2027-02-09', date: '2027-02-09', name: '春節補假', isDefault: true },
    { id: 'tw-2027-02-10', date: '2027-02-10', name: '春節補假', isDefault: true },
    { id: 'tw-2027-02-28', date: '2027-02-28', name: '和平紀念日', isDefault: true },
    { id: 'tw-2027-03-01', date: '2027-03-01', name: '和平紀念日補假', isDefault: true },
    { id: 'tw-2027-04-04', date: '2027-04-04', name: '兒童節', isDefault: true },
    { id: 'tw-2027-04-05', date: '2027-04-05', name: '清明節', isDefault: true },
    { id: 'tw-2027-04-06', date: '2027-04-06', name: '兒童節補假', isDefault: true },
    { id: 'tw-2027-04-30', date: '2027-04-30', name: '勞動節補假', isDefault: true },
    { id: 'tw-2027-05-01', date: '2027-05-01', name: '勞動節', isDefault: true },
    { id: 'tw-2027-06-09', date: '2027-06-09', name: '端午節', isDefault: true },
    { id: 'tw-2027-09-15', date: '2027-09-15', name: '中秋節', isDefault: true },
    { id: 'tw-2027-09-28', date: '2027-09-28', name: '教師節（孔子誕辰紀念日）', isDefault: true },
    { id: 'tw-2027-10-10', date: '2027-10-10', name: '國慶日', isDefault: true },
    { id: 'tw-2027-10-11', date: '2027-10-11', name: '國慶日補假', isDefault: true },
    { id: 'tw-2027-10-25', date: '2027-10-25', name: '臺灣光復節', isDefault: true },
    { id: 'tw-2027-12-24', date: '2027-12-24', name: '行憲紀念日補假', isDefault: true },
    { id: 'tw-2027-12-25', date: '2027-12-25', name: '行憲紀念日', isDefault: true },
    { id: 'tw-2027-12-31', date: '2027-12-31', name: '元旦補假（補 2028/1/1）', isDefault: true }
  ];

  const GOOGLE_EVENT_COLORS = [
    { id: '11', hex: '#d50000', label: '番茄紅' },
    { id: '4',  hex: '#e67c73', label: '紅鶴粉' },
    { id: '6',  hex: '#f4511e', label: '橘子橙' },
    { id: '5',  hex: '#f6bf26', label: '香蕉黃' },
    { id: '2',  hex: '#33b679', label: '鼠尾草綠' },
    { id: '10', hex: '#0b8043', label: '羅勒綠' },
    { id: '7',  hex: '#039be5', label: '孔雀藍' },
    { id: '9',  hex: '#3f51b5', label: '藍莓藍' },
    { id: '1',  hex: '#7986cb', label: '薰衣草紫' },
    { id: '3',  hex: '#8e24aa', label: '葡萄紫' },
    { id: '8',  hex: '#616161', label: '石墨灰' }
  ];

  const WEEKDAYS_SUN = ['日', '一', '二', '三', '四', '五', '六'];
  const WEEKDAYS_MON = ['一', '二', '三', '四', '五', '六', '日'];

  const MEETING_LINK_PATTERNS = [
    { regex: /https:\/\/meet\.google\.com\/[a-z0-9-]+(?:[/?#][^\s<>)"']*)?/i, label: '加入 Meet' },
    { regex: /https:\/\/(?:[a-z0-9-]+\.)?zoom\.us\/(?:j|my|wc|s)\/[^\s<>)"']+/i, label: '加入 Zoom' },
    { regex: /https:\/\/teams\.(?:microsoft|live)\.com\/[^\s<>)"']+/i, label: '加入 Teams' },
    { regex: /https:\/\/(?:[a-z0-9-]+\.)?webex\.com\/[^\s<>)"']+/i, label: '加入 Webex' },
    { regex: /https:\/\/line\.me\/R\/meeting\/[^\s<>)"']+/i, label: '加入 LINE 會議' },
    { regex: /https:\/\/(?:meet\.jit\.si|whereby\.com|app\.gather\.town)\/[^\s<>)"']+/i, label: '加入會議' }
  ];

  const state = {
    settings: { ...DEFAULT_SETTINGS },
    todayKey: toDateKey(new Date()),
    viewYear: new Date().getFullYear(),
    viewMonth: new Date().getMonth(), // 0-indexed
    selectedDateKey: toDateKey(new Date()),
    activeFilter: 'all', // all | bills | events | tasks
    addModalType: 'event', // event | bill | task | holiday
    editingEvent: null,
    editingTask: null,
    activeSettingsTab: 'appearance',
    highlightItemId: null,
    selectedCreateCalId: '',
    selectedCreateColorId: '', // '' = follow calendar color
    calendars: [],
    events: [],
    monthCache: {}, // { 'YYYY-MM': { events, syncedAt } }
    tasks: [],
    taskLists: [],
    tasksEnabled: true,
    weather: null, // { currentTemp, currentCode, dailyByDate, periods }
    lastWeatherSyncAt: 0,
    isDemoMode: true,
    isLoading: false,
    lastSyncAt: null,
    gasApiVersion: null,
    gasUpgradeDismissed: false,
    expandedEventIds: new Set()
  };

  let syncRequestSeq = 0;
  let renderedWeekStart = null;
  let activeHolidaysCacheKey = null;
  let activeHolidaysCacheList = [];
  let lastMonthMarkersMap = {};

  // DOM References
  const el = {
    monthTitle: document.getElementById('monthTitle'),
    prevMonthBtn: document.getElementById('prevMonthBtn'),
    todayBtn: document.getElementById('todayBtn'),
    nextMonthBtn: document.getElementById('nextMonthBtn'),
    openSearchBtn: document.getElementById('openSearchBtn'),
    openGoogleCalBtn: document.getElementById('openGoogleCalBtn'),
    scanBillsBtn: document.getElementById('scanBillsBtn'),
    refreshBtn: document.getElementById('refreshBtn'),
    popoutWinBtn: document.getElementById('popoutWinBtn'),
    settingsBtn: document.getElementById('settingsBtn'),
    appearanceSectionTitle: document.getElementById('appearanceSectionTitle'),
    androidWidgetSettingsField: document.getElementById('androidWidgetSettingsField'),
    themeOptBtns: Array.from(document.querySelectorAll('.theme-opt-btn')),
    accentSwatchBtns: Array.from(document.querySelectorAll('.accent-swatch-btn')),
    scaleOptBtns: Array.from(document.querySelectorAll('.scale-opt-btn')),
    widgetStyleBtns: Array.from(document.querySelectorAll('.widget-style-card')),

    weatherBar: document.getElementById('weatherBar'),
    weatherIcon: document.getElementById('weatherIcon'),
    weatherTemp: document.getElementById('weatherTemp'),
    weatherDesc: document.getElementById('weatherDesc'),
    weatherRange: document.getElementById('weatherRange'),
    weatherRain: document.getElementById('weatherRain'),
    weatherCity: document.getElementById('weatherCity'),
    weatherDetailDrawer: document.getElementById('weatherDetailDrawer'),
    weatherDetailTitle: document.getElementById('weatherDetailTitle'),
    weatherDetailMeta: document.getElementById('weatherDetailMeta'),
    weatherDetailPeriods: document.getElementById('weatherDetailPeriods'),
    openWeatherSettingsBtn: document.getElementById('openWeatherSettingsBtn'),

    demoBanner: document.getElementById('demoBanner'),
    openSetupFromBannerBtn: document.getElementById('openSetupFromBannerBtn'),
    gasUpgradeBanner: document.getElementById('gasUpgradeBanner'),
    dismissGasUpgradeBtn: document.getElementById('dismissGasUpgradeBtn'),

    weekdayRow: document.getElementById('weekdayRow'),
    calendarGrid: document.getElementById('calendarGrid'),
    calFilterCount: document.getElementById('calFilterCount'),
    calendarFilterDrawer: document.getElementById('calendarFilterDrawer'),
    syncStatusText: document.getElementById('syncStatusText'),

    selectedDateTitle: document.getElementById('selectedDateTitle'),
    selectedDateBadge: document.getElementById('selectedDateBadge'),
    nextEventCountdown: document.getElementById('nextEventCountdown'),
    openAddModalBtn: document.getElementById('openAddModalBtn'),

    filterPills: Array.from(document.querySelectorAll('.filter-pill')),
    countAll: document.getElementById('countAll'),
    countEvents: document.getElementById('countEvents'),
    countTasks: document.getElementById('countTasks'),

    holidaysGroup: document.getElementById('holidaysGroup'),
    holidaysList: document.getElementById('holidaysList'),
    eventsGroup: document.getElementById('eventsGroup'),
    eventsList: document.getElementById('eventsList'),
    tasksGroup: document.getElementById('tasksGroup'),
    limitedBillsBox: document.getElementById('limitedBillsBox'),
    limitedSummaryBadge: document.getElementById('limitedSummaryBadge'),
    limitedBillsList: document.getElementById('limitedBillsList'),
    tasksList: document.getElementById('tasksList'),
    emptyDayState: document.getElementById('emptyDayState'),

    quickTaskForm: document.getElementById('quickTaskForm'),
    quickTaskInput: document.getElementById('quickTaskInput'),
    quickAddPreview: document.getElementById('quickAddPreview'),

    backlogDetails: document.getElementById('backlogDetails'),
    backlogCount: document.getElementById('backlogCount'),
    backlogTasksList: document.getElementById('backlogTasksList'),
    postponeOverdueBtn: document.getElementById('postponeOverdueBtn'),

    dayHoverPopover: document.getElementById('dayHoverPopover'),
    toast: document.getElementById('toast'),

    // Global Search Modal
    searchModal: document.getElementById('searchModal'),
    globalSearchInput: document.getElementById('globalSearchInput'),
    remoteSearchBtn: document.getElementById('remoteSearchBtn'),
    closeSearchBtn: document.getElementById('closeSearchBtn'),
    searchMetaText: document.getElementById('searchMetaText'),
    searchResultsList: document.getElementById('searchResultsList'),

    // Add / Edit Modal
    addModal: document.getElementById('addModal'),
    addModalTitle: document.getElementById('addModalTitle'),
    addTypeSwitcher: document.getElementById('addTypeSwitcher'),
    closeAddModalBtn: document.getElementById('closeAddModalBtn'),
    deleteEventBtn: document.getElementById('deleteEventBtn'),
    cancelAddBtn: document.getElementById('cancelAddBtn'),
    typeBtns: Array.from(document.querySelectorAll('.type-btn')),
    addItemForm: document.getElementById('addItemForm'),
    itemTitleInput: document.getElementById('itemTitleInput'),
    itemDateLabel: document.getElementById('itemDateLabel'),
    itemDateInput: document.getElementById('itemDateInput'),
    endDateField: document.getElementById('endDateField'),
    itemEndDateInput: document.getElementById('itemEndDateInput'),
    allDayField: document.getElementById('allDayField'),
    itemAllDayInput: document.getElementById('itemAllDayInput'),
    timeFields: document.getElementById('timeFields'),
    itemStartTimeInput: document.getElementById('itemStartTimeInput'),
    itemEndTimeInput: document.getElementById('itemEndTimeInput'),
    startTimeBtn: document.getElementById('startTimeBtn'),
    startTimeDisplay: document.getElementById('startTimeDisplay'),
    endTimeBtn: document.getElementById('endTimeBtn'),
    endTimeDisplay: document.getElementById('endTimeDisplay'),
    clockPickerModal: document.getElementById('clockPickerModal'),
    clockPickerTitle: document.getElementById('clockPickerTitle'),
    clockPickerHint: document.getElementById('clockPickerHint'),
    closeClockPickerBtn: document.getElementById('closeClockPickerBtn'),
    clockHourChip: document.getElementById('clockHourChip'),
    clockMinChip: document.getElementById('clockMinChip'),
    clockDial: document.getElementById('clockDial'),
    clockHand: document.getElementById('clockHand'),
    clockHandTip: document.getElementById('clockHandTip'),
    clockNumbersLayer: document.getElementById('clockNumbersLayer'),
    clockQuickMins: document.getElementById('clockQuickMins'),
    clockQuickBtns: Array.from(document.querySelectorAll('.clock-quick-btn')),
    clockCancelBtn: document.getElementById('clockCancelBtn'),
    clockConfirmBtn: document.getElementById('clockConfirmBtn'),
    recurrenceReminderRow: document.getElementById('recurrenceReminderRow'),
    recurrenceField: document.getElementById('recurrenceField'),
    itemRecurrenceSelect: document.getElementById('itemRecurrenceSelect'),
    reminderField: document.getElementById('reminderField'),
    itemReminderSelect: document.getElementById('itemReminderSelect'),
    recurrenceUntilField: document.getElementById('recurrenceUntilField'),
    itemRecurrenceUntilInput: document.getElementById('itemRecurrenceUntilInput'),
    recurringEditHint: document.getElementById('recurringEditHint'),
    locationField: document.getElementById('locationField'),
    itemLocationInput: document.getElementById('itemLocationInput'),
    calendarPickerField: document.getElementById('calendarPickerField'),
    calSelectBtn: document.getElementById('calSelectBtn'),
    calSelectDot: document.getElementById('calSelectDot'),
    calSelectLabel: document.getElementById('calSelectLabel'),
    calSelectMenu: document.getElementById('calSelectMenu'),
    eventColorBtn: document.getElementById('eventColorBtn'),
    eventColorDot: document.getElementById('eventColorDot'),
    eventColorMenu: document.getElementById('eventColorMenu'),
    taskListField: document.getElementById('taskListField'),
    itemTaskListSelect: document.getElementById('itemTaskListSelect'),
    itemNotesInput: document.getElementById('itemNotesInput'),
    submitAddBtn: document.getElementById('submitAddBtn'),

    // Settings Modal
    settingsModal: document.getElementById('settingsModal'),
    settingsTabBtns: Array.from(document.querySelectorAll('.settings-tab-btn')),
    settingsTabPanels: Array.from(document.querySelectorAll('.settings-tab-panel')),
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    settingsForm: document.getElementById('settingsForm'),
    gasUrlInput: document.getElementById('gasUrlInput'),
    gasTokenInput: document.getElementById('gasTokenInput'),
    toggleTokenVisBtn: document.getElementById('toggleTokenVisBtn'),
    testConnBtn: document.getElementById('testConnBtn'),
    manualScanBillsBtn: document.getElementById('manualScanBillsBtn'),
    connFeedback: document.getElementById('connFeedback'),
    exportSettingsBtn: document.getElementById('exportSettingsBtn'),
    toggleImportBoxBtn: document.getElementById('toggleImportBoxBtn'),
    importBackupBox: document.getElementById('importBackupBox'),
    importBackupInput: document.getElementById('importBackupInput'),
    applyImportBackupBtn: document.getElementById('applyImportBackupBtn'),
    backupFeedback: document.getElementById('backupFeedback'),
    weatherProviderBtns: Array.from(document.querySelectorAll('.weather-provider-btn')),
    cwaSettingsBlock: document.getElementById('cwaSettingsBlock'),
    openMeteoSettingsBlock: document.getElementById('openMeteoSettingsBlock'),
    cwaCitySelect: document.getElementById('cwaCitySelect'),
    cwaApiKeyInput: document.getElementById('cwaApiKeyInput'),
    toggleCwaKeyVisBtn: document.getElementById('toggleCwaKeyVisBtn'),
    testCwaBtn: document.getElementById('testCwaBtn'),
    cwaFeedback: document.getElementById('cwaFeedback'),
    citySearchInput: document.getElementById('citySearchInput'),
    searchCityBtn: document.getElementById('searchCityBtn'),
    cityResults: document.getElementById('cityResults'),
    useGpsBtn: document.getElementById('useGpsBtn'),
    currentWeatherLocLabel: document.getElementById('currentWeatherLocLabel'),
    settingsCalendarList: document.getElementById('settingsCalendarList'),
    showHolidaysToggle: document.getElementById('showHolidaysToggle'),
    showLunarToggle: document.getElementById('showLunarToggle'),
    showBadgeToggle: document.getElementById('showBadgeToggle'),
    desktopNotifToggle: document.getElementById('desktopNotifToggle'),
    restoreHolidaysBtn: document.getElementById('restoreHolidaysBtn'),
    inlineHolidayDate: document.getElementById('inlineHolidayDate'),
    inlineHolidayName: document.getElementById('inlineHolidayName'),
    inlineHolidayAddBtn: document.getElementById('inlineHolidayAddBtn'),
    holidayManagerList: document.getElementById('holidayManagerList'),
    deletedHolidaysDetails: document.getElementById('deletedHolidaysDetails'),
    deletedHolidaysCount: document.getElementById('deletedHolidaysCount'),
    deletedHolidaysList: document.getElementById('deletedHolidaysList'),
    weekStartSelect: document.getElementById('weekStartSelect'),
    resetDemoBtn: document.getElementById('resetDemoBtn')
  };

  /* ========================================================================
     Storage Abstraction (Chrome Storage / Shell Bridge / LocalStorage)
     ====================================================================== */

  const pendingShellReqs = new Map();
  let shellReqSeq = 0;

  if (window.parent && window.parent !== window) {
    window.addEventListener('message', (event) => {
      const msg = event.data;
      if (!msg || msg.type !== 'SMARTCAL_STORAGE_RESULT' || !msg.reqId) return;
      const pending = pendingShellReqs.get(msg.reqId);
      if (pending) {
        clearTimeout(pending.timer);
        pendingShellReqs.delete(msg.reqId);
        pending.resolve(msg);
      }
    });
  }

  function callShellStorage(payload) {
    return new Promise((resolve) => {
      if (!window.parent || window.parent === window) {
        resolve(null);
        return;
      }
      const reqId = 'sc_' + (++shellReqSeq) + '_' + Date.now();
      const timer = setTimeout(() => {
        pendingShellReqs.delete(reqId);
        resolve(null);
      }, 600);

      pendingShellReqs.set(reqId, { resolve, timer });
      try {
        window.parent.postMessage({ ...payload, reqId }, '*');
      } catch {
        clearTimeout(timer);
        pendingShellReqs.delete(reqId);
        resolve(null);
      }
    });
  }

  async function storageGet(key) {
    if (window.AndroidBridge && typeof window.AndroidBridge.storageGet === 'function') {
      try {
        const raw = window.AndroidBridge.storageGet(key);
        if (raw && typeof raw === 'string') {
          return JSON.parse(raw);
        }
      } catch {
        // fallback to localStorage
      }
    }
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return new Promise((resolve) => {
        chrome.storage.local.get([key], (res) => resolve(res ? res[key] : undefined));
      });
    }
    if (window.parent && window.parent !== window) {
      const res = await callShellStorage({ type: 'SMARTCAL_STORAGE_GET', key });
      if (res && res.ok) {
        return res.value;
      }
    }
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : undefined;
    } catch {
      return undefined;
    }
  }

  async function storageSet(key, value) {
    if (window.AndroidBridge && typeof window.AndroidBridge.storageSet === 'function') {
      try {
        window.AndroidBridge.storageSet(key, JSON.stringify(value));
      } catch {
        // ignore bridge write error
      }
    }
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      return new Promise((resolve) => {
        chrome.storage.local.set({ [key]: value }, resolve);
      });
    }
    if (window.parent && window.parent !== window) {
      const res = await callShellStorage({ type: 'SMARTCAL_STORAGE_SET', key, value });
      if (res && res.ok) {
        return;
      }
    }
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // ignore quota error
    }
  }

  /* ========================================================================
     Initialization & Instant Cache Helpers
     ====================================================================== */

  function getMonthKey(year, month) {
    return `${year}-${String(month + 1).padStart(2, '0')}`;
  }

  function compareSemver(a, b) {
    const pa = String(a || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
    const pb = String(b || '0.0.0').split('.').map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
    }
    return 0;
  }

  function updateGasUpgradeBanner() {
    if (!el.gasUpgradeBanner) return;
    const isOutdated =
      !state.isDemoMode &&
      !state.gasUpgradeDismissed &&
      state.lastSyncAt &&
      (!state.gasApiVersion || compareSemver(state.gasApiVersion, REQUIRED_GAS_VERSION) < 0);
    el.gasUpgradeBanner.classList.toggle('hidden', !isOutdated);
  }

  function applyCachedMonth(year, month) {
    const key = getMonthKey(year, month);
    const entry = state.monthCache && state.monthCache[key];
    if (entry && Array.isArray(entry.events)) {
      state.events = normalizeBirthdayEvents(entry.events, state.calendars);
      if (entry.syncedAt) state.lastSyncAt = entry.syncedAt;
      return true;
    }
    return false;
  }

  function pruneMonthCache(map) {
    const keys = Object.keys(map || {});
    if (keys.length <= MAX_CACHED_MONTHS) return map;
    keys.sort((a, b) => {
      const ta = new Date((map[a] && map[a].syncedAt) || 0).getTime();
      const tb = new Date((map[b] && map[b].syncedAt) || 0).getTime();
      return tb - ta;
    });
    const pruned = {};
    keys.slice(0, MAX_CACHED_MONTHS).forEach((k) => {
      pruned[k] = map[k];
    });
    return pruned;
  }

  async function persistCache() {
    state.monthCache = pruneMonthCache(state.monthCache);
    await storageSet(STORAGE_KEY_CACHE, {
      calendars: state.calendars,
      events: state.events,
      months: state.monthCache,
      tasks: state.tasks,
      taskLists: state.taskLists,
      lastSyncAt: state.lastSyncAt,
      gasApiVersion: state.gasApiVersion
    });
  }

  async function init() {
    const [saved, cached, cachedWeather] = await Promise.all([
      storageGet(STORAGE_KEY_SETTINGS),
      storageGet(STORAGE_KEY_CACHE),
      storageGet(STORAGE_KEY_WEATHER_CACHE)
    ]);

    if (saved && typeof saved === 'object') {
      state.settings = { ...DEFAULT_SETTINGS, ...saved };
    }
    state.isDemoMode = !isConfigured();

    // 支援 Android 桌面小工具深層連結 (?date=YYYY-MM-DD / ?action=add)
    const urlParams = new URLSearchParams(window.location.search);
    if (el.popoutWinBtn && urlParams.get('shellMode') === 'popup' && !window.AndroidBridge) {
      el.popoutWinBtn.classList.remove('hidden');
    }
    const paramDate = urlParams.get('date');
    if (paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate)) {
      const d = parseDateKey(paramDate);
      state.selectedDateKey = paramDate;
      state.viewYear = d.getFullYear();
      state.viewMonth = d.getMonth();
    }

    applyTheme(state.settings.theme);
    applyAccentColor(state.settings.accentColor);
    applyDisplayScale(state.settings.displayScale);
    bindEvents();

    // 供 Android WebView onNewIntent 即時呼叫
    window.smartCalOpenAdd = (type = 'event') => openAddModal(type);
    window.smartCalSelectDate = (dateKey) => {
      if (!dateKey || !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return;
      const d = parseDateKey(dateKey);
      const crossed = d.getFullYear() !== state.viewYear || d.getMonth() !== state.viewMonth;
      state.selectedDateKey = dateKey;
      state.viewYear = d.getFullYear();
      state.viewMonth = d.getMonth();
      if (crossed && !state.isDemoMode) {
        applyCachedMonth(state.viewYear, state.viewMonth);
      }
      renderMonthlyCalendar();
      renderAgenda();
      if (crossed) syncMonthData({ silent: true });
    };

    // 優先秒開快取天氣（來源與地點相符即刻顯示）
    const activeProvider =
      state.settings.weatherProvider === 'cwa' && state.settings.cwaApiKey && state.settings.cwaApiKey.trim()
        ? 'cwa'
        : 'open-meteo';
    if (cachedWeather && cachedWeather.weather) {
      const cachedProvider = cachedWeather.provider || 'open-meteo';
      const isMatch =
        cachedProvider === activeProvider &&
        (activeProvider === 'cwa'
          ? cachedWeather.city === (state.settings.cwaCity || '臺北市')
          : Math.abs(Number(cachedWeather.lat) - Number(state.settings.weatherLat)) < 0.01 &&
            Math.abs(Number(cachedWeather.lon) - Number(state.settings.weatherLon)) < 0.01);
      if (isMatch) {
        state.weather = cachedWeather.weather;
        state.lastWeatherSyncAt = Number(cachedWeather.cachedAt || 0);
        renderWeather();
      }
    }

    // 優先秒開快取行事曆與 Tasks，再於背景靜默同步最新資料
    if (!state.isDemoMode) {
      if (cached && typeof cached === 'object') {
        state.calendars = cached.calendars || [];
        state.tasks = cached.tasks || [];
        state.taskLists = cached.taskLists || [];
        state.lastSyncAt = cached.lastSyncAt || null;
        state.gasApiVersion = cached.gasApiVersion || null;
        if (cached.months && typeof cached.months === 'object') {
          state.monthCache = cached.months;
        }
        const applied = applyCachedMonth(state.viewYear, state.viewMonth);
        if (!applied && Array.isArray(cached.events)) {
          state.events = normalizeBirthdayEvents(cached.events, state.calendars);
        }
      }
      renderAll();
      updateGasUpgradeBanner();
      syncMonthData({ silent: true });
    } else {
      loadDemoData();
      renderAll();
    }

    if (urlParams.get('action') === 'add') {
      openAddModal('event');
    }

    fetchWeather(false);
  }

  function isConfigured() {
    return Boolean(state.settings.gasUrl && state.settings.gasUrl.trim() && state.settings.gasToken && state.settings.gasToken.trim());
  }

  /* ========================================================================
     Demo Data (Anchored to Current Month/Day for Immediate Preview)
     ====================================================================== */

  function loadDemoData() {
    const today = new Date();
    const d0 = offsetDateKey(today, 0);
    const d1 = offsetDateKey(today, 1);
    const d2 = offsetDateKey(today, 2);
    const d4 = offsetDateKey(today, 4);
    const d5 = offsetDateKey(today, 5);
    const dMinus2 = offsetDateKey(today, -2);
    const d7 = offsetDateKey(today, 7);

    state.calendars = [
      { id: '主要日曆', name: '主要日曆', color: '#dc2626' },
      { id: '工作行事曆', name: '工作行事曆', color: '#2563eb' },
      { id: '個人', name: '個人', color: '#0891b2' }
    ];

    state.taskLists = [
      { id: 'demo-list-1', title: '我的待辦' },
      { id: 'demo-list-2', title: '帳務與雜項' }
    ];

    state.events = [
      {
        id: 'demo-bill-1',
        calendarName: '主要日曆',
        color: '#dc2626',
        title: '💳 [繳費] 國泰世華 NT$12,480',
        description: '📧 來源主旨：國泰世華銀行 信用卡電子帳單通知\n💰 應繳金額：NT$12,480\n📅 繳費截止：' + d0,
        location: '',
        isAllDay: true,
        startDate: d0,
        endDate: d0,
        startTime: null,
        endTime: null,
        isBill: true,
        billAmount: '12,480',
        gmailUrl: 'https://mail.google.com/mail/u/0/#inbox'
      },
      {
        id: 'demo-ev-1',
        calendarName: '工作行事曆',
        color: '#2563eb',
        title: '產品設計雙週同步會議',
        description: '確認下季 Roadmap 與側邊欄交互規格。\nhttps://meet.google.com/abc-defg-hij',
        location: 'Google Meet',
        isAllDay: false,
        startDate: d0,
        endDate: d0,
        startTime: '10:00',
        endTime: '11:00',
        isRecurring: true,
        popupReminders: [10],
        isBill: false,
        billAmount: null,
        gmailUrl: null
      },
      {
        id: 'demo-ev-2',
        calendarName: '個人',
        color: '#0891b2',
        title: '牙醫例行洗牙預約',
        description: '記得攜帶健保卡，提前 10 分鐘報到。',
        location: '仁愛路牙醫診所',
        isAllDay: false,
        startDate: d0,
        endDate: d0,
        startTime: '18:30',
        endTime: '19:15',
        popupReminders: [30],
        isBill: false,
        billAmount: null,
        gmailUrl: null
      },
      {
        id: 'demo-bill-2',
        calendarName: '主要日曆',
        color: '#dc2626',
        title: '💳 [繳費] 中華電信 NT$1,399',
        description: '📧 來源主旨：中華電信行動電話電子帳單\n💰 應繳金額：NT$1,399',
        location: '',
        isAllDay: true,
        startDate: d2,
        endDate: d2,
        startTime: null,
        endTime: null,
        isBill: true,
        billAmount: '1,399',
        gmailUrl: 'https://mail.google.com/mail/u/0/#inbox'
      },
      {
        id: 'demo-ev-3',
        calendarName: '個人',
        color: '#2563eb',
        title: '宜蘭週末小旅行',
        description: '礁溪溫泉 + 頭城咖啡廳放空兩天一夜。',
        location: '宜蘭縣礁溪鄉',
        isAllDay: true,
        startDate: d4,
        endDate: d5,
        startTime: null,
        endTime: null,
        popupReminders: [1440],
        isBill: false,
        billAmount: null,
        gmailUrl: null
      },
      {
        id: 'demo-bill-3',
        calendarName: '主要日曆',
        color: '#dc2626',
        title: '💳 [繳費] 台電電費 NT$1,860',
        description: '📧 來源主旨：台灣電力公司電子帳單繳費通知',
        location: '',
        isAllDay: true,
        startDate: d7,
        endDate: d7,
        startTime: null,
        endTime: null,
        isBill: true,
        billAmount: '1,860',
        gmailUrl: 'https://mail.google.com/mail/u/0/#inbox'
      }
    ];

    state.tasks = [
      {
        id: 'demo-task-1',
        taskListId: 'demo-list-1',
        taskListTitle: '我的待辦',
        title: '確認本月自動扣款帳戶餘額是否足夠',
        notes: '包含國泰世華與中華電信帳單',
        completed: false,
        dueDate: d0
      },
      {
        id: 'demo-task-2',
        taskListId: 'demo-list-1',
        taskListTitle: '我的待辦',
        title: '回覆設計稿修改意見給團隊',
        notes: '',
        completed: true,
        dueDate: d0
      },
      {
        id: 'demo-task-3',
        taskListId: 'demo-list-2',
        taskListTitle: '帳務與雜項',
        title: '領取便利商店包裹',
        notes: '手機末三碼 882',
        completed: false,
        dueDate: d1
      },
      {
        id: 'demo-task-4',
        taskListId: 'demo-list-1',
        taskListTitle: '我的待辦',
        title: '整理上個月發票對獎',
        notes: '',
        completed: false,
        dueDate: dMinus2
      },
      {
        id: 'demo-task-5',
        taskListId: 'demo-list-2',
        taskListTitle: '帳務與雜項',
        title: '規劃下個月旅行住宿清單',
        notes: '未指定截止日，會出現在下方摺疊區',
        completed: false,
        dueDate: null
      }
    ];
  }

  /* ========================================================================
     GAS Backend API Communication
     ====================================================================== */

  function getVisibleRangeForMonth(year, month) {
    // 抓取前後各 7 天，確保月曆中跨月的灰階日期也能顯示圓點
    const start = new Date(year, month, 1);
    start.setDate(start.getDate() - 7);
    const end = new Date(year, month + 1, 0);
    end.setDate(end.getDate() + 7);
    return {
      start: toDateKey(start),
      end: toDateKey(end)
    };
  }

  async function gasGet(paramsObj) {
    const url = new URL(state.settings.gasUrl.trim());
    url.searchParams.set('token', state.settings.gasToken.trim());
    Object.entries(paramsObj).forEach(([k, v]) => {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    });

    const resp = await fetch(url.toString(), {
      method: 'GET',
      redirect: 'follow'
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const data = await resp.json();
    if (!data.ok) {
      throw new Error(data.error || 'GAS 回傳錯誤');
    }
    return data;
  }

  async function gasPost(payload) {
    // 使用 text/plain 避開 GAS Web App 不支援 CORS Preflight (OPTIONS) 的限制
    const resp = await fetch(state.settings.gasUrl.trim(), {
      method: 'POST',
      redirect: 'follow',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8'
      },
      body: JSON.stringify({
        token: state.settings.gasToken.trim(),
        ...payload
      })
    });
    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status}`);
    }
    const data = await resp.json();
    if (!data.ok) {
      throw new Error(data.error || 'GAS 操作失敗');
    }
    return data;
  }

  function normalizeBirthdayEvents(events, calendars) {
    const bCal = (calendars || []).find(
      (c) => /#contacts@group\.v\.calendar\.google\.com/i.test(String(c.id || '')) || /^Birthdays$|^生日$/i.test(String(c.name || ''))
    );
    const bId = bCal ? bCal.id : '__birthdays__';
    const bName = bCal ? bCal.name : 'Birthdays';
    const rawColor = (bCal && bCal.id !== '__birthdays__' && bCal.color) ? bCal.color : '#8e24aa';
    const bColor = getEffectiveCalendarColor(bId, bName, rawColor);

    return (events || []).map((ev) => {
      if (ev.isBill) return ev;
      const isFromBirthdaysCal =
        /#contacts@group\.v\.calendar\.google\.com/i.test(String(ev.calendarId || '')) ||
        /^Birthdays$|^生日$/i.test(String(ev.calendarName || ''));
      const looksLikeGoogleBirthday =
        Boolean(ev.isBirthday) ||
        isFromBirthdaysCal ||
        (Boolean(ev.isAllDay) &&
          !ev.location &&
          /生日|birthday|🎂/i.test(String(ev.title || '')) &&
          !/聚餐|派對|吃飯|慶生|禮物|蛋糕|party|dinner|lunch/i.test(String(ev.title || '')));

      if (!looksLikeGoogleBirthday) return ev;

      return {
        ...ev,
        isBirthday: true,
        calendarId: bId,
        calendarName: bName,
        calendarColor: bColor,
        color: bColor
      };
    });
  }

  async function syncMonthData(opts = false) {
    const showSuccessToast = typeof opts === 'boolean' ? opts : Boolean(opts && opts.showSuccessToast);
    const silent = typeof opts === 'object' && opts !== null ? Boolean(opts.silent) : false;
    const skipTasks = typeof opts === 'object' && opts !== null ? Boolean(opts.skipTasks) : false;
    const maxCacheAgeMs = typeof opts === 'object' && opts !== null && opts.maxCacheAgeMs ? Number(opts.maxCacheAgeMs) : 0;

    if (state.isDemoMode) {
      renderAll();
      if (showSuccessToast) showToast('目前為示範模式，請在設定中連結 GAS');
      return;
    }

    const targetYear = state.viewYear;
    const targetMonth = state.viewMonth;
    const targetMonthKey = getMonthKey(targetYear, targetMonth);

    // 若只是翻月瀏覽且該月快取仍非常新鮮（例如 90 秒內），直接沿用不重複呼叫 GAS
    if (maxCacheAgeMs > 0) {
      const cachedMonth = state.monthCache[targetMonthKey];
      if (cachedMonth && cachedMonth.syncedAt) {
        const age = Date.now() - new Date(cachedMonth.syncedAt).getTime();
        if (!isNaN(age) && age >= 0 && age < maxCacheAgeMs) {
          return;
        }
      }
    }

    const reqSeq = ++syncRequestSeq;

    state.isLoading = true;
    el.refreshBtn.classList.add('spinning');
    if (!silent || !state.lastSyncAt) {
      el.syncStatusText.textContent = '同步中…';
      el.syncStatusText.dataset.syncState = 'syncing';
    }

    try {
      const range = getVisibleRangeForMonth(targetYear, targetMonth);
      const reqParams = {
        action: 'getMonthData',
        start: range.start,
        end: range.end
      };
      if (skipTasks && state.lastSyncAt) {
        reqParams.skipTasks = '1';
      }
      const data = await gasGet(reqParams);

      // 若使用者已快速切到其他月份，僅存入該月快取而不覆蓋目前畫面
      const syncedAt = new Date().toISOString();
      const calendars = Array.isArray(data.calendars) ? data.calendars : state.calendars;
      const normalizedEvents = normalizeBirthdayEvents(data.events || [], calendars);

      state.monthCache[targetMonthKey] = {
        events: normalizedEvents,
        syncedAt
      };

      if (reqSeq !== syncRequestSeq) {
        await persistCache();
        return;
      }

      state.calendars = calendars;
      state.events = normalizedEvents;
      if (!data.tasksSkipped) {
        state.tasks = data.tasks || [];
        state.taskLists = data.taskLists || [];
        state.tasksEnabled = data.tasksEnabled !== false;
      }
      state.lastSyncAt = syncedAt;
      state.gasApiVersion = data.apiVersion || null;

      await persistCache();

      renderAll();
      updateGasUpgradeBanner();
      if (!data.tasksSkipped && !state.tasksEnabled && data.tasksError) {
        showToast(data.tasksError, 4500);
      } else if (showSuccessToast) {
        showToast('已同步最新行事曆與 Tasks');
      }
    } catch (err) {
      if (reqSeq !== syncRequestSeq) return;
      console.error('Sync failed:', err);
      el.syncStatusText.textContent = state.lastSyncAt ? '使用快取（離線）' : '同步失敗';
      el.syncStatusText.dataset.syncState = 'offline';
      if (!silent) {
        showToast('同步失敗：' + err.message, 4000);
      }
    } finally {
      if (reqSeq === syncRequestSeq) {
        state.isLoading = false;
        el.refreshBtn.classList.remove('spinning');
      }
    }
  }

  function maybeBackgroundRefresh() {
    // 檢查是否已跨午夜換日
    const freshToday = toDateKey(new Date());
    if (freshToday !== state.todayKey) {
      state.todayKey = freshToday;
      renderAll();
    }

    if (!state.isDemoMode && !state.isLoading) {
      const lastMs = state.lastSyncAt ? new Date(state.lastSyncAt).getTime() : 0;
      if (!lastMs || Date.now() - lastMs >= AUTO_SYNC_INTERVAL_MS) {
        syncMonthData({ silent: true });
      }
    }

    if (!state.lastWeatherSyncAt || Date.now() - state.lastWeatherSyncAt >= WEATHER_TTL_MS) {
      fetchWeather(false);
    }
  }

  async function triggerGmailBillScan() {
    if (state.isDemoMode) {
      showToast('請先在「設定」綁定 Google Apps Script 即可掃描你的 Gmail 帳單', 3500);
      openSettingsModal();
      return;
    }

    el.scanBillsBtn.classList.add('spinning');
    showToast('正在掃描 Gmail 帳單信件…', 2500);

    try {
      const res = await gasPost({ action: 'syncBills' });
      const msg = res.addedCount > 0
        ? `掃描 ${res.scanned} 封信：自動新增 ${res.addedCount} 筆繳費日到行事曆！`
        : `已掃描 ${res.scanned} 封帳單信，目前無新的繳費日需新增`;
      showToast(msg, 4000);
      if (el.connFeedback) {
        el.connFeedback.textContent = msg;
        el.connFeedback.className = 'helper-text ok';
      }
      await syncMonthData();
    } catch (err) {
      showToast('帳單掃描失敗：' + err.message, 4000);
    } finally {
      el.scanBillsBtn.classList.remove('spinning');
    }
  }

  /* ========================================================================
     Weather API (Taiwan CWA 交通部中央氣象署 + Open-Meteo, with Local Cache)
     ====================================================================== */

  function normalizeCwaCounty(name) {
    const clean = String(name || '臺北市').trim().replace(/^台/, '臺');
    return clean || '臺北市';
  }

  function decodeCwaWeather(wxCode, wxDesc) {
    const code = Number(wxCode);
    const desc = String(wxDesc || '');
    if (/雷/.test(desc) || (code >= 15 && code <= 18) || (code >= 21 && code <= 22) || code >= 33) {
      return { icon: '⛈️', wmo: 95 };
    }
    if (/雪/.test(desc) || code === 23 || code === 42) {
      return { icon: '❄️', wmo: 71 };
    }
    if (/雨/.test(desc) || (code >= 8 && code <= 14) || (code >= 19 && code <= 20) || (code >= 29 && code <= 32)) {
      return { icon: /短暫|陣/.test(desc) ? '🌦️' : '🌧️', wmo: 61 };
    }
    if (/霧/.test(desc) || (code >= 24 && code <= 28)) {
      return { icon: '🌫️', wmo: 45 };
    }
    if (code === 1 || /^晴$/.test(desc)) {
      return { icon: '☀️', wmo: 0 };
    }
    if (code === 2 || code === 3 || /晴時多雲|多雲時晴/.test(desc)) {
      return { icon: '⛅', wmo: 2 };
    }
    if (code >= 4 && code <= 7) {
      return { icon: '☁️', wmo: 3 };
    }
    return { icon: '🌤️', wmo: 1 };
  }

  async function fetchCwaWeatherData(apiKey, rawCounty) {
    const county = normalizeCwaCounty(rawCounty);
    const fcUrl =
      `https://opendata.cwa.gov.tw/api/v1/rest/datastore/F-C0032-001` +
      `?Authorization=${encodeURIComponent(apiKey)}&locationName=${encodeURIComponent(county)}`;
    // 僅索取縣市與氣溫欄位，大幅縮減全台測站 JSON 傳輸與記憶體開銷
    const obsFilteredUrl =
      `https://opendata.cwa.gov.tw/api/v1/rest/datastore/O-A0003-001` +
      `?Authorization=${encodeURIComponent(apiKey)}&WeatherElement=AirTemperature&GeoInfo=CountyName`;

    const parseLiveTempFromObs = (obsJson) => {
      const stations = (obsJson && obsJson.records && obsJson.records.Station) || [];
      const matched = stations.find((st) => {
        const cName = st && st.GeoInfo && st.GeoInfo.CountyName;
        const temp = st && st.WeatherElement && Number(st.WeatherElement.AirTemperature);
        return cName === county && !isNaN(temp) && temp > -50 && temp < 60;
      });
      if (!matched) return null;
      return {
        liveTemp: Math.round(Number(matched.WeatherElement.AirTemperature)),
        stationName: matched.StationName || ''
      };
    };

    // 並行請求 36 小時預報與即時測站氣溫，載入延遲減半
    const [fcResp, obsResp] = await Promise.all([
      fetch(fcUrl),
      fetch(obsFilteredUrl).catch(() => null)
    ]);

    if (!fcResp.ok) {
      if (fcResp.status === 401) throw new Error('氣象署授權碼無效 (401)');
      throw new Error(`氣象署 HTTP ${fcResp.status}`);
    }
    const fcJson = await fcResp.json();
    const loc = fcJson && fcJson.records && Array.isArray(fcJson.records.location)
      ? fcJson.records.location[0]
      : null;
    if (!loc || !Array.isArray(loc.weatherElement)) {
      throw new Error(`氣象署找不到「${county}」的預報資料`);
    }

    const elemMap = {};
    loc.weatherElement.forEach((e) => {
      elemMap[e.elementName] = e.time || [];
    });

    const getParam = (name, idx = 0) => {
      const list = elemMap[name];
      if (!list || !list[idx] || !list[idx].parameter) return null;
      return list[idx].parameter;
    };

    const wxParam = getParam('Wx', 0);
    const popParam = getParam('PoP', 0);
    const minParam = getParam('MinT', 0);
    const maxParam = getParam('MaxT', 0);
    const ciParam = getParam('CI', 0);

    const wxDesc = (wxParam && wxParam.parameterName) || '多雲';
    const wxCode = wxParam ? wxParam.parameterValue : '';
    const pop = popParam && popParam.parameterName !== '' ? Number(popParam.parameterName) : null;
    const minT = minParam ? Math.round(Number(minParam.parameterName)) : null;
    const maxT = maxParam ? Math.round(Number(maxParam.parameterName)) : null;
    const comfort = (ciParam && ciParam.parameterName) || '';

    // 解析署屬氣象站 10 分鐘即時實測氣溫（失敗不阻斷預報顯示）
    let liveTemp = null;
    let stationName = '';
    try {
      if (obsResp && obsResp.ok) {
        const parsed = parseLiveTempFromObs(await obsResp.json());
        if (parsed) {
          liveTemp = parsed.liveTemp;
          stationName = parsed.stationName;
        }
      }
      // 若欄位過濾參數不受 API 支援而查無結果，安全退回未過濾版本
      if (liveTemp === null && (!obsResp || !obsResp.ok)) {
        const fallbackObsResp = await fetch(
          `https://opendata.cwa.gov.tw/api/v1/rest/datastore/O-A0003-001?Authorization=${encodeURIComponent(apiKey)}`
        );
        if (fallbackObsResp.ok) {
          const parsed = parseLiveTempFromObs(await fallbackObsResp.json());
          if (parsed) {
            liveTemp = parsed.liveTemp;
            stationName = parsed.stationName;
          }
        }
      }
    } catch {
      // ignore live observation failure, fallback to forecast range midpoint
    }

    const mapped = decodeCwaWeather(wxCode, wxDesc);
    const currentTemp =
      liveTemp !== null
        ? liveTemp
        : (minT !== null && maxT !== null ? Math.round((minT + maxT) / 2) : (maxT ?? minT ?? 24));

    const formatCwaPeriodLabel = (startStr) => {
      if (!startStr) return '預報時段';
      const datePart = startStr.slice(0, 10);
      const hour = parseInt(startStr.slice(11, 13), 10);
      const dayTag = datePart === state.todayKey ? '今日' : '明日';
      if (isNaN(hour)) return dayTag;
      if (hour < 6) return `${dayTag}凌晨`;
      if (hour < 12) return `${dayTag}白天`;
      if (hour < 18) return `${dayTag}午後`;
      return `${dayTag}晚間`;
    };

    const periods = [];
    const wxTimes = elemMap.Wx || [];
    for (let i = 0; i < Math.min(3, wxTimes.length); i++) {
      const pWx = getParam('Wx', i);
      const pPop = getParam('PoP', i);
      const pMin = getParam('MinT', i);
      const pMax = getParam('MaxT', i);
      const pCi = getParam('CI', i);
      const pDesc = (pWx && pWx.parameterName) || '多雲';
      const pMapped = decodeCwaWeather(pWx ? pWx.parameterValue : '', pDesc);
      periods.push({
        label: formatCwaPeriodLabel(wxTimes[i].startTime),
        timeRange: wxTimes[i].startTime && wxTimes[i].endTime
          ? `${wxTimes[i].startTime.slice(11, 16)}–${wxTimes[i].endTime.slice(11, 16)}`
          : '',
        icon: pMapped.icon,
        desc: pDesc,
        min: pMin ? Math.round(Number(pMin.parameterName)) : null,
        max: pMax ? Math.round(Number(pMax.parameterName)) : null,
        rain: pPop && pPop.parameterName !== '' ? Number(pPop.parameterName) : null,
        comfort: (pCi && pCi.parameterName) || ''
      });
    }

    const dailyByDate = {};
    if (minT !== null && maxT !== null) {
      dailyByDate[state.todayKey] = {
        code: mapped.wmo,
        max: maxT,
        min: minT,
        rain: pop
      };
    }

    return {
      source: 'cwa',
      city: county,
      stationName,
      currentTemp,
      currentCode: mapped.wmo,
      customIcon: mapped.icon,
      customDesc: wxDesc,
      comfort,
      periods,
      dailyByDate
    };
  }

  async function fetchWeather(force = false) {
    const useCwa =
      state.settings.weatherProvider === 'cwa' &&
      Boolean(state.settings.cwaApiKey && state.settings.cwaApiKey.trim());

    const displayCity = useCwa
      ? normalizeCwaCounty(state.settings.cwaCity)
      : (state.settings.weatherCity || '台北');
    el.weatherCity.textContent = displayCity;

    if (!force && state.weather && state.lastWeatherSyncAt && Date.now() - state.lastWeatherSyncAt < WEATHER_TTL_MS) {
      renderWeather();
      return;
    }

    try {
      if (useCwa) {
        const cwaWeather = await fetchCwaWeatherData(
          state.settings.cwaApiKey.trim(),
          state.settings.cwaCity
        );
        state.weather = cwaWeather;
        state.lastWeatherSyncAt = Date.now();

        await storageSet(STORAGE_KEY_WEATHER_CACHE, {
          provider: 'cwa',
          city: cwaWeather.city,
          cachedAt: state.lastWeatherSyncAt,
          weather: state.weather
        });

        renderWeather();
        return;
      }

      const { weatherLat, weatherLon, weatherCity } = state.settings;
      const url =
        `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(weatherLat)}` +
        `&longitude=${encodeURIComponent(weatherLon)}` +
        `&current=temperature_2m,weather_code` +
        `&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max` +
        `&timezone=auto&forecast_days=7`;

      const resp = await fetch(url);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      const dailyByDate = {};
      if (data.daily && Array.isArray(data.daily.time)) {
        data.daily.time.forEach((dateStr, idx) => {
          dailyByDate[dateStr] = {
            code: data.daily.weather_code[idx],
            max: Math.round(data.daily.temperature_2m_max[idx]),
            min: Math.round(data.daily.temperature_2m_min[idx]),
            rain: data.daily.precipitation_probability_max
              ? data.daily.precipitation_probability_max[idx]
              : null
          };
        });
      }

      state.weather = {
        source: 'open-meteo',
        city: weatherCity || '台北',
        currentTemp: Math.round(data.current.temperature_2m),
        currentCode: data.current.weather_code,
        dailyByDate
      };
      state.lastWeatherSyncAt = Date.now();

      await storageSet(STORAGE_KEY_WEATHER_CACHE, {
        provider: 'open-meteo',
        lat: weatherLat,
        lon: weatherLon,
        city: weatherCity,
        cachedAt: state.lastWeatherSyncAt,
        weather: state.weather
      });

      renderWeather();
    } catch (err) {
      console.warn('Weather fetch error:', err);
      if (!state.weather) {
        el.weatherDesc.textContent = '無法取得天氣';
      }
    }
  }

  function decodeWmoWeather(code) {
    if (code === 0) return { icon: '☀️', label: '晴朗' };
    if (code === 1) return { icon: '🌤️', label: '大致晴朗' };
    if (code === 2) return { icon: '⛅', label: '晴時多雲' };
    if (code === 3) return { icon: '☁️', label: '陰天' };
    if (code === 45 || code === 48) return { icon: '🌫️', label: '有霧' };
    if (code >= 51 && code <= 57) return { icon: '🌦️', label: '毛毛雨' };
    if (code >= 61 && code <= 65) return { icon: '🌧️', label: '下雨' };
    if (code >= 66 && code <= 67) return { icon: '🌧️', label: '凍雨' };
    if (code >= 71 && code <= 77) return { icon: '❄️', label: '降雪' };
    if (code >= 80 && code <= 82) return { icon: '🌦️', label: '陣雨' };
    if (code >= 85 && code <= 86) return { icon: '🌨️', label: '陣雪' };
    if (code >= 95) return { icon: '⛈️', label: '雷陣雨' };
    return { icon: '🌤️', label: '多雲' };
  }

  function renderWeather() {
    const useCwa =
      state.settings.weatherProvider === 'cwa' &&
      Boolean(state.settings.cwaApiKey && state.settings.cwaApiKey.trim());
    el.weatherCity.textContent = useCwa
      ? normalizeCwaCounty(state.settings.cwaCity)
      : (state.settings.weatherCity || '台北');
    if (!state.weather) return;

    const info = decodeWmoWeather(state.weather.currentCode);
    const todayForecast = state.weather.dailyByDate && state.weather.dailyByDate[state.todayKey];

    el.weatherIcon.textContent = state.weather.customIcon || info.icon;
    el.weatherTemp.textContent = `${state.weather.currentTemp}°`;
    el.weatherDesc.textContent = state.weather.customDesc || info.label;

    if (state.weather.source === 'cwa') {
      const stationHint = state.weather.stationName ? `（${state.weather.stationName}測站）` : '';
      const comfortHint = state.weather.comfort ? ` · ${state.weather.comfort}` : '';
      el.weatherBar.title = `交通部中央氣象署${stationHint}${comfortHint} · 點擊展開 36 小時預報`;
    } else {
      el.weatherBar.title = 'Open-Meteo 天氣 · 點擊展開多日預報詳情';
    }

    if (todayForecast) {
      el.weatherRange.textContent = `${todayForecast.max}° / ${todayForecast.min}°`;
      el.weatherRain.textContent =
        todayForecast.rain !== null && todayForecast.rain !== undefined
          ? `💧 ${todayForecast.rain}%`
          : '';
    }

    if (el.weatherDetailDrawer && !el.weatherDetailDrawer.classList.contains('hidden')) {
      renderWeatherDetailDrawer();
    }
  }

  function renderWeatherDetailDrawer() {
    if (!el.weatherDetailDrawer || !el.weatherDetailPeriods) return;
    const w = state.weather;
    if (!w) {
      el.weatherDetailTitle.textContent = '天氣預報';
      el.weatherDetailMeta.textContent = '尚未載入天氣資料';
      el.weatherDetailPeriods.innerHTML = '';
      return;
    }

    const frag = document.createDocumentFragment();
    if (w.source === 'cwa' && Array.isArray(w.periods) && w.periods.length > 0) {
      el.weatherDetailTitle.textContent = `🇹🇼 氣象署 36 小時預報 · ${w.city}`;
      const metaParts = [];
      if (w.stationName) metaParts.push(`${w.stationName}測站實測`);
      if (w.comfort) metaParts.push(w.comfort);
      el.weatherDetailMeta.textContent = metaParts.join(' · ');

      w.periods.forEach((p) => {
        const card = document.createElement('div');
        card.className = 'weather-period-card';
        const lbl = document.createElement('div');
        lbl.className = 'wp-label';
        lbl.textContent = p.timeRange ? `${p.label} ${p.timeRange}` : p.label;

        const main = document.createElement('div');
        main.className = 'wp-main';
        const ic = document.createElement('span');
        ic.className = 'wp-icon';
        ic.textContent = p.icon;
        const tp = document.createElement('span');
        tp.className = 'wp-temp';
        tp.textContent = p.min !== null && p.max !== null ? `${p.min}°–${p.max}°` : '--';
        main.appendChild(ic);
        main.appendChild(tp);

        const desc = document.createElement('div');
        desc.className = 'wp-desc';
        desc.textContent = p.desc;
        desc.title = p.desc;

        const sub = document.createElement('div');
        sub.className = 'wp-sub';
        const rainSpan = document.createElement('span');
        rainSpan.textContent = p.rain !== null ? `💧 ${p.rain}%` : '💧 --';
        const ciSpan = document.createElement('span');
        ciSpan.textContent = p.comfort || '';
        sub.appendChild(rainSpan);
        sub.appendChild(ciSpan);

        card.appendChild(lbl);
        card.appendChild(main);
        card.appendChild(desc);
        card.appendChild(sub);
        frag.appendChild(card);
      });
    } else {
      el.weatherDetailTitle.textContent = `🌐 多日預報 · ${w.city || '台北'}`;
      el.weatherDetailMeta.textContent = 'Open-Meteo 5 日預報';
      const dates = Object.keys(w.dailyByDate || {}).sort().slice(0, 5);
      dates.forEach((dk, idx) => {
        const d = w.dailyByDate[dk];
        const dt = parseDateKey(dk);
        const info = decodeWmoWeather(d.code);
        const card = document.createElement('div');
        card.className = 'weather-period-card';

        const lbl = document.createElement('div');
        lbl.className = 'wp-label';
        lbl.textContent = idx === 0
          ? '今天'
          : `${dt.getMonth() + 1}/${dt.getDate()} 週${WEEKDAYS_SUN[dt.getDay()]}`;

        const main = document.createElement('div');
        main.className = 'wp-main';
        const ic = document.createElement('span');
        ic.className = 'wp-icon';
        ic.textContent = info.icon;
        const tp = document.createElement('span');
        tp.className = 'wp-temp';
        tp.textContent = `${d.min}°–${d.max}°`;
        main.appendChild(ic);
        main.appendChild(tp);

        const sub = document.createElement('div');
        sub.className = 'wp-sub';
        const descSpan = document.createElement('span');
        descSpan.textContent = info.label;
        const rainSpan = document.createElement('span');
        rainSpan.textContent = d.rain !== null && d.rain !== undefined ? `💧${d.rain}%` : '';
        sub.appendChild(descSpan);
        sub.appendChild(rainSpan);

        card.appendChild(lbl);
        card.appendChild(main);
        card.appendChild(sub);
        frag.appendChild(card);
      });
    }
    el.weatherDetailPeriods.replaceChildren(frag);
  }

  function toggleWeatherDetailDrawer() {
    if (!el.weatherDetailDrawer) return;
    const willOpen = el.weatherDetailDrawer.classList.contains('hidden');
    el.weatherDetailDrawer.classList.toggle('hidden', !willOpen);
    el.weatherBar.setAttribute('aria-expanded', String(willOpen));
    if (willOpen) {
      renderWeatherDetailDrawer();
    } else {
      el.weatherDetailPeriods.innerHTML = '';
    }
  }

  /* ========================================================================
     Rendering: Upper Monthly View + Lower Detailed Agenda
     ====================================================================== */

  function renderAll() {
    el.demoBanner.classList.toggle('hidden', !state.isDemoMode);
    renderWeather();
    renderCalendarFilterUI();
    renderMonthlyCalendar();
    renderAgenda();
    renderSyncStatus();
  }

  function renderSyncStatus() {
    if (state.isDemoMode) {
      el.syncStatusText.textContent = '示範模式';
      el.syncStatusText.dataset.syncState = 'demo';
      return;
    }
    if (!state.lastSyncAt) {
      el.syncStatusText.textContent = '準備同步';
      el.syncStatusText.dataset.syncState = 'idle';
      return;
    }
    const dt = new Date(state.lastSyncAt);
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    el.syncStatusText.textContent = `已同步 ${hh}:${mm}`;
    el.syncStatusText.dataset.syncState = 'synced';
    if (el.refreshBtn) {
      el.refreshBtn.title = `同步行程、待辦、天氣並掃描 Gmail 新帳單 (R) · 上次同步 ${hh}:${mm}`;
    }
  }

  /* ========================================================================
     Google Calendar Visibility Picker Helpers
     ====================================================================== */

  function getEffectiveCalendarColor(calId, calName, fallbackHex) {
    const overrides = state.settings.calendarColorOverrides || {};
    if (calId && overrides[calId]) return overrides[calId];
    if (calName && overrides[calName]) return overrides[calName];
    if (calId === '__birthdays__') return '#8e24aa';
    return fallbackHex || '#2563eb';
  }

  async function setCalendarColorOverride(cal, hexColor) {
    const key = cal.id || cal.name;
    const overrides = { ...(state.settings.calendarColorOverrides || {}) };
    if (hexColor) {
      overrides[key] = hexColor;
    } else {
      delete overrides[cal.id];
      delete overrides[cal.name];
    }
    state.settings.calendarColorOverrides = overrides;
    await storageSet(STORAGE_KEY_SETTINGS, state.settings);
    renderCalendarFilterUI();
    renderMonthlyCalendar();
    renderAgenda();
  }

  function getAvailableCalendars() {
    const byKey = new Map();

    // 1. 優先放入 GAS 回傳的完整日曆清單（含本月無行程的日曆）
    (state.calendars || []).forEach((c) => {
      const key = c.id || c.name;
      if (!key) return;
      const baseColor = c.id === '__birthdays__' ? '#8e24aa' : (c.color || '#2563eb');
      byKey.set(key, {
        id: c.id || key,
        name: c.name || key,
        rawColor: baseColor,
        color: getEffectiveCalendarColor(c.id || key, c.name || key, baseColor),
        writable: c.writable,
        isPrimary: Boolean(c.isPrimary)
      });
    });

    // 2. 補充從現有行程中發現的日曆（即使未更新 GAS 也能立即使用！）
    (state.events || []).forEach((ev) => {
      const key = ev.calendarId || ev.calendarName;
      if (!key || byKey.has(key)) return;
      const baseColor = key === '__birthdays__' ? '#8e24aa' : (ev.calendarColor || ev.color || '#2563eb');
      byKey.set(key, {
        id: ev.calendarId || key,
        name: ev.calendarName || key,
        rawColor: baseColor,
        color: getEffectiveCalendarColor(ev.calendarId || key, ev.calendarName || key, baseColor),
        writable: undefined,
        isPrimary: false
      });
    });

    return Array.from(byKey.values());
  }

  function getWritableCalendars() {
    const all = getAvailableCalendars();
    const writable = all.filter((c) => {
      if (c.writable === true) return true;
      if (c.writable === false) return false;
      // 尚未更新 GAS 時，先依常見唯讀訂閱日曆 ID/名稱過濾
      const idStr = String(c.id || '');
      const nameStr = String(c.name || '');
      if (/#holiday@group\.v\.calendar\.google\.com|#contacts@group\.v\.calendar\.google\.com/i.test(idStr)) {
        return false;
      }
      if (/^Holidays in |^Birthdays$|^台灣節慶|國定假日/i.test(nameStr)) {
        return false;
      }
      return true;
    });
    return writable.length > 0 ? writable : all;
  }

  function isCalendarHidden(calId, calName) {
    const hidden = state.settings.hiddenCalendars || [];
    if (hidden.length === 0) return false;
    return (calId && hidden.includes(calId)) || (calName && hidden.includes(calName));
  }

  function getVisibleEvents() {
    const overrides = state.settings.calendarColorOverrides || {};
    return (state.events || [])
      .filter((ev) => !isCalendarHidden(ev.calendarId, ev.calendarName))
      .map((ev) => {
        if (ev.isBill) return ev;
        const customHex =
          (ev.calendarId && overrides[ev.calendarId]) ||
          (ev.calendarName && overrides[ev.calendarName]) ||
          (ev.calendarId === '__birthdays__' ? '#8e24aa' : null);
        if (!customHex) return ev;
        return { ...ev, color: customHex, calendarColor: customHex };
      });
  }

  async function toggleCalendarVisibility(cal) {
    const key = cal.id || cal.name;
    const current = new Set(state.settings.hiddenCalendars || []);
    const wasHidden = isCalendarHidden(cal.id, cal.name);

    if (wasHidden) {
      current.delete(cal.id);
      current.delete(cal.name);
    } else {
      current.add(key);
    }

    state.settings.hiddenCalendars = Array.from(current);
    await storageSet(STORAGE_KEY_SETTINGS, state.settings);
    renderCalendarFilterUI();
    renderMonthlyCalendar();
    renderAgenda();
  }

  function getVisibleTasks() {
    return state.settings.showTasks === false ? [] : (state.tasks || []);
  }

  function isBirthdayCalendarMeta(cal) {
    const id = String((cal && cal.id) || '');
    const name = String((cal && cal.name) || '');
    return id === '__birthdays__' || /#contacts@group\.v\.calendar\.google\.com/i.test(id) || /^Birthdays$|^生日$/i.test(name);
  }

  function renderCalendarFilterUI() {
    const cals = getAvailableCalendars();
    const settingsOpen = Boolean(el.settingsModal && !el.settingsModal.classList.contains('hidden'));

    // 1. 月曆下方常駐快速篩選列（直接顯示 Google 日曆、生日、Tasks 與專屬假期，一鍵勾選）
    if (el.calendarFilterDrawer) {
      el.calendarFilterDrawer.classList.remove('hidden');
      const frag = document.createDocumentFragment();
      const filterCals = cals.slice();

      // 確保永遠都有「生日」快選晶片（即使該月份沒有生日事件也能直接開關）
      if (!filterCals.some(isBirthdayCalendarMeta)) {
        filterCals.push({
          id: '__birthdays__',
          name: 'Birthdays',
          color: getEffectiveCalendarColor('__birthdays__', 'Birthdays', '#8e24aa'),
          writable: false,
          isPrimary: false
        });
      }

      let hiddenTotal = 0;
      const totalItems = filterCals.length + 2; // + Tasks + 專屬假期

      filterCals.forEach((cal) => {
        const hidden = isCalendarHidden(cal.id, cal.name);
        if (hidden) hiddenTotal += 1;
        const isBday = isBirthdayCalendarMeta(cal);
        const displayName = isBday ? '🎂 生日' : cal.name;

        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'cal-chip' + (hidden ? ' is-hidden-cal' : '');
        chip.title = hidden ? `點擊顯示「${displayName}」` : `點擊隱藏「${displayName}」`;

        const sw = document.createElement('span');
        sw.className = 'cal-chip-swatch';
        sw.style.backgroundColor = cal.color;

        const lbl = document.createElement('span');
        lbl.textContent = displayName;

        chip.appendChild(sw);
        chip.appendChild(lbl);
        chip.addEventListener('click', () => toggleCalendarVisibility(cal));
        frag.appendChild(chip);
      });

      // Tasks 開關晶片
      const tasksHidden = state.settings.showTasks === false;
      if (tasksHidden) hiddenTotal += 1;
      const taskChip = document.createElement('button');
      taskChip.type = 'button';
      taskChip.className = 'cal-chip' + (tasksHidden ? ' is-hidden-cal' : '');
      taskChip.title = tasksHidden ? '點擊顯示「Tasks」' : '點擊隱藏「Tasks」';
      const taskSw = document.createElement('span');
      taskSw.className = 'cal-chip-swatch';
      taskSw.style.backgroundColor = '#059669';
      const taskLbl = document.createElement('span');
      taskLbl.textContent = 'Tasks';
      taskChip.appendChild(taskSw);
      taskChip.appendChild(taskLbl);
      taskChip.addEventListener('click', async () => {
        state.settings.showTasks = state.settings.showTasks === false;
        await storageSet(STORAGE_KEY_SETTINGS, state.settings);
        renderCalendarFilterUI();
        renderMonthlyCalendar();
        renderAgenda();
      });
      frag.appendChild(taskChip);

      // 專屬假期開關晶片
      const holidaysHidden = state.settings.showHolidays === false;
      if (holidaysHidden) hiddenTotal += 1;
      const holChip = document.createElement('button');
      holChip.type = 'button';
      holChip.className = 'cal-chip' + (holidaysHidden ? ' is-hidden-cal' : '');
      holChip.title = holidaysHidden ? '點擊顯示「專屬假期」' : '點擊隱藏「專屬假期」';
      const holRing = document.createElement('span');
      holRing.className = 'cal-chip-ring';
      const holLbl = document.createElement('span');
      holLbl.textContent = '專屬假期';
      holChip.appendChild(holRing);
      holChip.appendChild(holLbl);
      holChip.addEventListener('click', async () => {
        state.settings.showHolidays = state.settings.showHolidays === false;
        if (el.showHolidaysToggle) el.showHolidaysToggle.checked = state.settings.showHolidays;
        await storageSet(STORAGE_KEY_SETTINGS, state.settings);
        renderCalendarFilterUI();
        renderMonthlyCalendar();
        renderAgenda();
      });
      frag.appendChild(holChip);

      el.calendarFilterDrawer.replaceChildren(frag);

      if (el.calFilterCount) {
        el.calFilterCount.textContent = hiddenTotal > 0 ? `(${totalItems - hiddenTotal}/${totalItems})` : '';
      }
    }

    // 2. 設定抽屜內的勾選清單（僅在設定視窗開啟時渲染，避免平時佔用隱藏 DOM）
    if (el.settingsCalendarList) {
      if (!settingsOpen) {
        if (el.settingsCalendarList.childNodes.length > 0) {
          el.settingsCalendarList.innerHTML = '';
        }
      } else {
        const frag = document.createDocumentFragment();
        if (cals.length === 0) {
          const empty = document.createElement('div');
          empty.className = 'helper-text';
          empty.style.padding = '4px 6px';
          empty.textContent = '完成同步後，這裡會列出你的所有 Google 日曆供勾選。';
          frag.appendChild(empty);
        } else {
          const overrides = state.settings.calendarColorOverrides || {};
          cals.forEach((cal) => {
            const hidden = isCalendarHidden(cal.id, cal.name);
            const hasOverride = Boolean(overrides[cal.id] || overrides[cal.name]);

            const row = document.createElement('div');
            row.className = 'cal-settings-row';

            const leftLabel = document.createElement('label');
            leftLabel.className = 'cal-settings-left';

            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = !hidden;
            cb.style.accentColor = cal.color;
            cb.addEventListener('change', () => toggleCalendarVisibility(cal));

            const nameSpan = document.createElement('span');
            nameSpan.className = 'cal-settings-name';
            nameSpan.textContent = cal.name;

            leftLabel.appendChild(cb);
            leftLabel.appendChild(nameSpan);

            const rightTools = document.createElement('div');
            rightTools.className = 'cal-settings-right';

            if (hasOverride) {
              const resetBtn = document.createElement('button');
              resetBtn.type = 'button';
              resetBtn.className = 'cal-color-reset';
              resetBtn.textContent = '原色';
              resetBtn.title = '恢復預設顏色';
              resetBtn.addEventListener('click', () => setCalendarColorOverride(cal, null));
              rightTools.appendChild(resetBtn);
            }

            const colorInput = document.createElement('input');
            colorInput.type = 'color';
            colorInput.className = 'cal-color-input';
            colorInput.value = normalizeHex6(cal.color);
            colorInput.title = `點擊更改「${cal.name}」的顯示顏色`;
            colorInput.addEventListener('input', (e) => setCalendarColorOverride(cal, e.target.value));
            rightTools.appendChild(colorInput);

            row.appendChild(leftLabel);
            row.appendChild(rightTools);
            frag.appendChild(row);
          });
        }
        el.settingsCalendarList.replaceChildren(frag);
      }
    }
  }

  function normalizeHex6(colorStr) {
    const s = String(colorStr || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s;
    if (/^#[0-9a-f]{3}$/i.test(s)) {
      return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    }
    return '#8e24aa';
  }

  /* ========================================================================
     Customizable Taiwan National Holidays Helpers
     ====================================================================== */

  function getActiveHolidays() {
    if (state.settings.showHolidays === false) return [];
    const deletedArr = state.settings.deletedHolidayIds || [];
    const customs = Array.isArray(state.settings.customHolidays) ? state.settings.customHolidays : [];
    const cacheKey = `${deletedArr.join(',')}|${customs.map((h) => `${h.id}:${h.date}:${h.name}`).join(',')}`;
    if (activeHolidaysCacheKey === cacheKey) {
      return activeHolidaysCacheList;
    }
    const deletedSet = new Set(deletedArr);
    const defaults = DEFAULT_TW_HOLIDAYS.filter((h) => !deletedSet.has(h.id));
    activeHolidaysCacheList = [...defaults, ...customs].sort((a, b) => a.date.localeCompare(b.date));
    activeHolidaysCacheKey = cacheKey;
    return activeHolidaysCacheList;
  }

  function getHolidaysForDate(dateKey) {
    return getActiveHolidays().filter((h) => h.date === dateKey);
  }

  async function deleteHoliday(holiday) {
    if (holiday.isDefault) {
      const deleted = new Set(state.settings.deletedHolidayIds || []);
      deleted.add(holiday.id);
      state.settings.deletedHolidayIds = Array.from(deleted);
    } else {
      state.settings.customHolidays = (state.settings.customHolidays || []).filter(
        (h) => h.id !== holiday.id
      );
    }
    await storageSet(STORAGE_KEY_SETTINGS, state.settings);
    renderMonthlyCalendar();
    renderAgenda();
    renderHolidayManager();
    showToast(
      holiday.isDefault
        ? `已取消「${holiday.name}」（可於設定還原）`
        : `已刪除專屬假日「${holiday.name}」`
    );
  }

  async function restoreHoliday(holidayId) {
    state.settings.deletedHolidayIds = (state.settings.deletedHolidayIds || []).filter(
      (id) => id !== holidayId
    );
    await storageSet(STORAGE_KEY_SETTINGS, state.settings);
    renderMonthlyCalendar();
    renderAgenda();
    renderHolidayManager();
    showToast('已還原該國定假期');
  }

  async function restoreAllDefaultHolidays() {
    state.settings.deletedHolidayIds = [];
    state.settings.showHolidays = true;
    el.showHolidaysToggle.checked = true;
    await storageSet(STORAGE_KEY_SETTINGS, state.settings);
    renderMonthlyCalendar();
    renderAgenda();
    renderHolidayManager();
    showToast('已還原全部台灣 2026–2027 預設國定假期');
  }

  async function addCustomHoliday(dateKey, name) {
    const cleanName = String(name || '').trim();
    if (!dateKey || !cleanName) return;
    const list = Array.isArray(state.settings.customHolidays) ? [...state.settings.customHolidays] : [];
    list.push({
      id: 'custom-hol-' + Date.now(),
      date: dateKey,
      name: cleanName,
      isDefault: false
    });
    state.settings.customHolidays = list;
    state.settings.showHolidays = true;
    await storageSet(STORAGE_KEY_SETTINGS, state.settings);
    renderMonthlyCalendar();
    renderAgenda();
    renderHolidayManager();
  }

  /* ========================================================================
     Lunar Calendar & 24 Solar Terms (#12) + Hover Preview (#13)
     ====================================================================== */

  const SOLAR_TERM_NAMES = [
    '小寒', '大寒', '立春', '雨水', '驚蟄', '春分',
    '清明', '穀雨', '立夏', '小滿', '芒種', '夏至',
    '小暑', '大暑', '立秋', '處暑', '白露', '秋分',
    '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'
  ];
  const SOLAR_TERM_C_21 = [
    5.4055, 20.12, 3.87, 18.73, 5.63, 20.646,
    4.81, 20.1, 5.52, 21.04, 5.678, 21.37,
    7.108, 22.83, 7.5, 23.13, 7.646, 23.042,
    8.318, 23.438, 7.438, 22.36, 7.18, 21.94
  ];
  const LUNAR_DAY_NAMES = [
    '', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
  ];
  const lunarFormatter = (() => {
    try {
      return new Intl.DateTimeFormat('zh-TW-u-ca-chinese', { month: 'long', day: 'numeric' });
    } catch {
      return null;
    }
  })();
  const lunarCache = new Map();

  function getSolarTermForDate(year, month1, day) {
    if (year < 2000 || year > 2099) return '';
    const y = year % 100;
    const baseIdx = (month1 - 1) * 2;
    for (let offset = 0; offset < 2; offset++) {
      const i = baseIdx + offset;
      const leapFix = i < 2 ? Math.floor((y - 1) / 4) : Math.floor(y / 4);
      const termDay = Math.floor(y * 0.2422 + SOLAR_TERM_C_21[i]) - leapFix;
      if (termDay === day) return SOLAR_TERM_NAMES[i];
    }
    return '';
  }

  function getLunarInfo(dateObj, key) {
    const cacheKey = key || toDateKey(dateObj);
    if (lunarCache.has(cacheKey)) return lunarCache.get(cacheKey);
    if (lunarCache.size > 400) lunarCache.clear();

    const term = getSolarTermForDate(dateObj.getFullYear(), dateObj.getMonth() + 1, dateObj.getDate());
    let monthLabel = '';
    let dayNum = 0;
    if (lunarFormatter) {
      try {
        const parts = lunarFormatter.formatToParts(dateObj);
        for (const p of parts) {
          if (p.type === 'month') monthLabel = p.value;
          else if (p.type === 'day') dayNum = parseInt(p.value, 10) || 0;
        }
      } catch {}
    }

    const dayLabel = LUNAR_DAY_NAMES[dayNum] || '';
    const text = term || (dayNum === 1 && monthLabel ? monthLabel : dayLabel);
    const full = monthLabel && dayLabel ? `農曆${monthLabel}${dayLabel}${term ? ' · ' + term : ''}` : term;
    const info = { text, full, isTerm: Boolean(term), isFirst: !term && dayNum === 1 };
    lunarCache.set(cacheKey, info);
    return info;
  }

  let hoverPopoverTimer = null;
  function hideDayHoverPopover() {
    if (hoverPopoverTimer) {
      clearTimeout(hoverPopoverTimer);
      hoverPopoverTimer = null;
    }
    if (el.dayHoverPopover) {
      el.dayHoverPopover.classList.add('hidden');
    }
  }

  function showDayHoverPopover(cellBtn) {
    if (!el.dayHoverPopover || !cellBtn || !cellBtn.dataset.date) return;
    const dateKey = cellBtn.dataset.date;
    const markers = lastMonthMarkersMap[dateKey];
    const items = (markers && markers.previews) || [];
    if (items.length === 0) {
      hideDayHoverPopover();
      return;
    }

    const dt = parseDateKey(dateKey);
    const lunar = state.settings.showLunar !== false ? getLunarInfo(dt, dateKey) : null;

    const frag = document.createDocumentFragment();
    const head = document.createElement('div');
    head.className = 'dhp-header';
    const dateSpan = document.createElement('span');
    dateSpan.textContent = `${dt.getMonth() + 1}/${dt.getDate()} 週${WEEKDAYS_SUN[dt.getDay()]}`;
    head.appendChild(dateSpan);
    if (lunar && lunar.full) {
      const lSpan = document.createElement('span');
      lSpan.className = 'dhp-lunar';
      lSpan.textContent = lunar.full;
      head.appendChild(lSpan);
    }
    frag.appendChild(head);

    const maxShow = 4;
    items.slice(0, maxShow).forEach((it) => {
      const row = document.createElement('div');
      row.className = 'dhp-row';
      const dot = document.createElement('span');
      dot.className = 'dhp-dot';
      dot.style.backgroundColor = it.color;
      row.appendChild(dot);
      if (it.time) {
        const tm = document.createElement('span');
        tm.className = 'dhp-time';
        tm.textContent = it.time;
        row.appendChild(tm);
      }
      const ttl = document.createElement('span');
      ttl.className = 'dhp-title';
      ttl.textContent = it.title;
      row.appendChild(ttl);
      frag.appendChild(row);
    });

    if (items.length > maxShow) {
      const more = document.createElement('div');
      more.className = 'dhp-more';
      more.textContent = `還有 ${items.length - maxShow} 筆…`;
      frag.appendChild(more);
    }

    el.dayHoverPopover.replaceChildren(frag);
    el.dayHoverPopover.classList.remove('hidden');

    // 智慧定位於格子右方或上方，確保不超出視窗邊界
    const rect = cellBtn.getBoundingClientRect();
    const popRect = el.dayHoverPopover.getBoundingClientRect();
    let left = rect.right + 8;
    if (left + popRect.width > window.innerWidth - 8) {
      left = Math.max(8, rect.left - popRect.width - 8);
    }
    let top = rect.top - 4;
    if (top + popRect.height > window.innerHeight - 8) {
      top = Math.max(8, window.innerHeight - popRect.height - 8);
    }
    el.dayHoverPopover.style.left = `${Math.round(left)}px`;
    el.dayHoverPopover.style.top = `${Math.round(top)}px`;
  }

  // O(1) 同月切日：僅切換選取樣式，避免摧毀重建整張 42 格月曆 DOM
  function selectCalendarDayCell(dateKey) {
    const prev = el.calendarGrid.querySelector('.day-cell.is-selected');
    if (prev && prev.dataset.date === dateKey) return true;
    const next = el.calendarGrid.querySelector(`.day-cell[data-date="${dateKey}"]`);
    if (!next) return false;
    if (prev) prev.classList.remove('is-selected');
    next.classList.add('is-selected');
    return true;
  }

  function renderMonthlyCalendar() {
    hideDayHoverPopover();
    el.monthTitle.textContent = `${state.viewYear}年 ${state.viewMonth + 1}月`;
    if (el.openGoogleCalBtn) {
      el.openGoogleCalBtn.href = `https://calendar.google.com/calendar/u/0/r/month/${state.viewYear}/${state.viewMonth + 1}/1`;
      el.openGoogleCalBtn.title = `開啟 Google 日曆 ${state.viewYear}年${state.viewMonth + 1}月（月檢視）`;
    }

    const weekStart = Number(state.settings.weekStartsOn) || 0;
    if (renderedWeekStart !== weekStart) {
      const labels = weekStart === 1 ? WEEKDAYS_MON : WEEKDAYS_SUN;
      const wFrag = document.createDocumentFragment();
      labels.forEach((lbl) => {
        const div = document.createElement('div');
        div.className = 'weekday-cell' + (lbl === '日' || lbl === '六' ? ' is-weekend' : '');
        div.textContent = lbl;
        wFrag.appendChild(div);
      });
      el.weekdayRow.replaceChildren(wFrag);
      renderedWeekStart = weekStart;
    }

    const dayMarkers = computeMonthMarkers();
    lastMonthMarkersMap = dayMarkers;
    const showLunar = state.settings.showLunar !== false;

    const firstDayOfMonth = new Date(state.viewYear, state.viewMonth, 1);
    const firstWeekday = firstDayOfMonth.getDay();
    const leadingDays = (firstWeekday - weekStart + 7) % 7;

    const daysInMonth = new Date(state.viewYear, state.viewMonth + 1, 0).getDate();
    const totalCells = leadingDays + daysInMonth > 35 ? 42 : 35;

    const gridStart = new Date(state.viewYear, state.viewMonth, 1 - leadingDays);
    const gridFrag = document.createDocumentFragment();

    for (let i = 0; i < totalCells; i++) {
      const cellDate = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i);
      const key = toDateKey(cellDate);
      const isCurrentMonth = cellDate.getMonth() === state.viewMonth;
      const isToday = key === state.todayKey;
      const isSelected = key === state.selectedDateKey;
      const markers = dayMarkers[key] || { colors: [], hasTask: false, holidays: [] };
      const hasHoliday = markers.holidays.length > 0;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'day-cell' + (showLunar ? ' has-lunar' : '');
      if (!isCurrentMonth) btn.classList.add('other-month');
      if (hasHoliday) btn.classList.add('is-holiday');
      if (isToday) btn.classList.add('is-today');
      if (isSelected) btn.classList.add('is-selected');
      btn.dataset.date = key;
      btn.setAttribute('aria-label', hasHoliday ? `${key} ${markers.holidays[0].name}` : key);

      const numSpan = document.createElement('span');
      numSpan.className = 'day-number';
      numSpan.textContent = String(cellDate.getDate());
      btn.appendChild(numSpan);

      if (showLunar) {
        const lunar = getLunarInfo(cellDate, key);
        const lSpan = document.createElement('span');
        lSpan.className = 'day-lunar' + (lunar.isTerm ? ' is-term' : (lunar.isFirst ? ' is-first' : ''));
        lSpan.textContent = lunar.text;
        btn.appendChild(lSpan);
      }

      const dotsWrap = document.createElement('span');
      dotsWrap.className = 'day-dots';

      const maxEventDots = markers.hasTask ? 3 : 4;
      markers.colors.slice(0, maxEventDots).forEach((hexColor) => {
        const d = document.createElement('i');
        d.className = 'dot';
        d.style.backgroundColor = hexColor;
        dotsWrap.appendChild(d);
      });

      if (markers.hasTask) {
        const d = document.createElement('i');
        d.className = 'dot dot-task';
        dotsWrap.appendChild(d);
      }
      btn.appendChild(dotsWrap);
      gridFrag.appendChild(btn);
    }

    el.calendarGrid.replaceChildren(gridFrag);
  }

  function computeMonthMarkers() {
    const map = {};
    const ensure = (k) => {
      if (!map[k]) map[k] = { colors: [], hasTask: false, holidays: [], previews: [] };
      return map[k];
    };

    getActiveHolidays().forEach((h) => {
      const m = ensure(h.date);
      m.holidays.push(h);
      m.previews.push({ color: '#eab308', time: '假日', title: h.name });
    });

    getVisibleEvents().forEach((ev) => {
      const start = parseDateKey(ev.startDate);
      const end = parseDateKey(ev.endDate || ev.startDate);
      const evColor = ev.color || (ev.isBill ? '#dc2626' : '#2563eb');
      const timeTag = ev.isBill ? '繳費' : (ev.isAllDay ? '全天' : (ev.startTime || ''));
      for (let d = new Date(start), step = 0; d <= end && step < 45; d.setDate(d.getDate() + 1), step++) {
        const m = ensure(toDateKey(d));
        if (!m.colors.includes(evColor)) {
          m.colors.push(evColor);
        }
        m.previews.push({ color: evColor, time: timeTag, title: ev.title });
      }
    });

    getVisibleTasks().forEach((t) => {
      if (t.dueDate) {
        const m = ensure(t.dueDate);
        m.hasTask = true;
        if (!t.completed) {
          m.previews.push({ color: '#059669', time: '待辦', title: t.title });
        }
      }
    });

    return map;
  }

  function appendLinkifiedText(container, text) {
    const str = String(text || '');
    const urlRegex = /https?:\/\/[^\s<>)"'\]}]+/gi;
    let lastIndex = 0;
    let match;
    while ((match = urlRegex.exec(str)) !== null) {
      if (match.index > lastIndex) {
        container.appendChild(document.createTextNode(str.slice(lastIndex, match.index)));
      }
      const rawUrl = match[0].replace(/[.,;:!?]+$/, '');
      const trailing = match[0].slice(rawUrl.length);
      const a = document.createElement('a');
      a.className = 'note-link';
      a.href = rawUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = rawUrl;
      a.addEventListener('click', (e) => e.stopPropagation());
      container.appendChild(a);
      if (trailing) {
        container.appendChild(document.createTextNode(trailing));
      }
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < str.length) {
      container.appendChild(document.createTextNode(str.slice(lastIndex)));
    }
  }

  function renderNextEventCountdown(dayEvents) {
    if (!el.nextEventCountdown) return;
    if (state.selectedDateKey !== state.todayKey) {
      el.nextEventCountdown.classList.add('hidden');
      return;
    }
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const upcoming = dayEvents
      .filter((ev) => !ev.isAllDay && ev.startTime)
      .map((ev) => ({ ev, startM: parseTimeToMinutes(ev.startTime) }))
      .filter((x) => x.startM !== null && x.startM >= nowMins)
      .sort((a, b) => a.startM - b.startM);

    if (upcoming.length === 0) {
      el.nextEventCountdown.classList.add('hidden');
      return;
    }
    const next = upcoming[0];
    const diff = next.startM - nowMins;
    let relText;
    if (diff <= 1) {
      relText = '即將開始';
    } else if (diff < 60) {
      relText = `${diff} 分鐘後`;
    } else {
      const h = Math.floor(diff / 60);
      const m = diff % 60;
      relText = m > 0 ? `${h} 小時 ${m} 分後` : `${h} 小時後`;
    }
    el.nextEventCountdown.textContent = `下一場 ${next.ev.startTime} · ${relText}`;
    el.nextEventCountdown.title = `${next.ev.startTime} ${next.ev.title}`;
    el.nextEventCountdown.classList.remove('hidden');
  }

  function renderAgenda() {
    const selectedDt = parseDateKey(state.selectedDateKey);
    const weekdayName = WEEKDAYS_SUN[selectedDt.getDay()];
    el.selectedDateTitle.textContent = `${selectedDt.getMonth() + 1}月 ${selectedDt.getDate()}日 週${weekdayName}`;

    if (el.openGoogleCalBtn) {
      el.openGoogleCalBtn.href = `https://calendar.google.com/calendar/u/0/r/month/${state.viewYear}/${state.viewMonth + 1}/1`;
      el.openGoogleCalBtn.title = `在 Google 日曆開啟 ${state.viewYear}年${state.viewMonth + 1}月（月檢視）`;
    }

    // Relative badge
    const diffDays = Math.round(
      (parseDateKey(state.selectedDateKey).getTime() - parseDateKey(state.todayKey).getTime()) /
        (1000 * 60 * 60 * 24)
    );
    if (diffDays === 0) {
      el.selectedDateBadge.textContent = '今天';
      el.selectedDateBadge.className = 'date-rel-badge';
    } else if (diffDays === 1) {
      el.selectedDateBadge.textContent = '明天';
      el.selectedDateBadge.className = 'date-rel-badge muted';
    } else if (diffDays === -1) {
      el.selectedDateBadge.textContent = '昨天';
      el.selectedDateBadge.className = 'date-rel-badge muted';
    } else if (diffDays > 1) {
      el.selectedDateBadge.textContent = `${diffDays} 天後`;
      el.selectedDateBadge.className = 'date-rel-badge muted';
    } else {
      el.selectedDateBadge.textContent = `${Math.abs(diffDays)} 天前`;
      el.selectedDateBadge.className = 'date-rel-badge muted';
    }

    if (state.activeFilter === 'bills') {
      state.activeFilter = 'tasks';
    }

    const dayHolidays = getHolidaysForDate(state.selectedDateKey);

    // Filter visible items belonging to selectedDateKey
    const dayBills = [];
    const dayEvents = [];
    const visibleEvents = getVisibleEvents();
    visibleEvents.forEach((ev) => {
      const startKey = ev.startDate;
      const endKey = ev.endDate || ev.startDate;
      if (state.selectedDateKey >= startKey && state.selectedDateKey <= endKey) {
        if (ev.isBill) dayBills.push(ev);
        else dayEvents.push(ev);
      }
    });

    // 本月所有帳單（未繳排前面，依日期升冪）
    const ymPrefix = `${state.viewYear}-${String(state.viewMonth + 1).padStart(2, '0')}-`;
    const monthBills = visibleEvents
      .filter((ev) => ev.isBill && ev.startDate && ev.startDate.startsWith(ymPrefix))
      .sort((a, b) => {
        if (Boolean(a.isPaid) !== Boolean(b.isPaid)) return Number(Boolean(a.isPaid)) - Number(Boolean(b.isPaid));
        return String(a.startDate || '').localeCompare(String(b.startDate || ''));
      });
    const unpaidMonthBills = monthBills.filter((ev) => !ev.isPaid);

    const visibleTasks = getVisibleTasks();
    const dayTasks = visibleTasks
      .filter((t) => t.dueDate === state.selectedDateKey)
      .sort((a, b) => Number(a.completed) - Number(b.completed));

    // 在「全部」分頁僅顯示當日帳單（零干擾）；切到「Tasks」分頁則在 Limited 內顯示本月所有帳單
    const isTasksTab = state.activeFilter === 'tasks';
    const limitedBillsToShow = state.settings.showTasks === false ? [] : (isTasksTab ? monthBills : dayBills);

    renderNextEventCountdown(dayEvents);

    // Update filter counts（帳單併入 Tasks 計數）
    const taskPillCount = dayTasks.length + (state.settings.showTasks === false ? 0 : (dayBills.length > 0 ? dayBills.length : unpaidMonthBills.length));
    el.countAll.textContent = String(dayEvents.length + (state.settings.showTasks === false ? 0 : dayBills.length) + dayTasks.length);
    el.countEvents.textContent = String(dayEvents.length);
    el.countTasks.textContent = String(taskPillCount);

    el.filterPills.forEach((pill) => {
      const active = pill.dataset.filter === state.activeFilter;
      pill.classList.toggle('active', active);
      pill.setAttribute('aria-selected', String(active));
    });

    const showHolidays = state.activeFilter === 'all' && dayHolidays.length > 0;
    const showEvents = (state.activeFilter === 'all' || state.activeFilter === 'events') && dayEvents.length > 0;
    const showLimitedBills = (state.activeFilter === 'all' || isTasksTab) && limitedBillsToShow.length > 0;
    const showTasks = (state.activeFilter === 'all' || isTasksTab) && (dayTasks.length > 0 || showLimitedBills);

    el.holidaysGroup.classList.toggle('hidden', !showHolidays);
    el.eventsGroup.classList.toggle('hidden', !showEvents);
    el.tasksGroup.classList.toggle('hidden', !showTasks);

    renderHolidaysList(dayHolidays);
    renderEventsList(dayEvents);
    renderLimitedBillsBox(limitedBillsToShow, monthBills, isTasksTab);
    renderTasksList(dayTasks, el.tasksList);

    const anyShown = showHolidays || showEvents || showTasks;
    el.emptyDayState.classList.toggle('hidden', anyShown);

    // Render backlog (undated or overdue incomplete tasks not already shown today)
    const backlogTasks = visibleTasks.filter((t) => {
      if (t.completed) return false;
      if (t.dueDate === state.selectedDateKey) return false;
      return !t.dueDate || t.dueDate < state.todayKey;
    });
    const overdueCount = backlogTasks.filter((t) => t.dueDate && t.dueDate < state.todayKey).length;

    el.backlogDetails.classList.toggle('hidden', backlogTasks.length === 0);
    el.backlogCount.textContent = String(backlogTasks.length);
    if (el.postponeOverdueBtn) {
      el.postponeOverdueBtn.classList.toggle('hidden', overdueCount === 0);
      el.postponeOverdueBtn.textContent = `逾期 ${overdueCount} 筆全移今天`;
    }
    renderTasksList(backlogTasks, el.backlogTasksList, true);
  }

  function parseBillAmountNum(raw) {
    if (!raw) return 0;
    const n = Number(String(raw).replace(/,/g, '').trim());
    return isNaN(n) || n < 0 ? 0 : n;
  }

  async function handleToggleBillPaid(ev) {
    if (!ev) return;
    const prevPaid = Boolean(ev.isPaid);
    const prevTitle = ev.title;
    const prevColor = ev.color;
    const nextPaid = !prevPaid;

    const baseTitle = String(ev.title || '')
      .replace(/^(?:✅|💳)\s*/, '')
      .replace(/^\[(?:已繳|繳費)\]\s*/, '')
      .trim() || '帳單繳費';

    ev.isPaid = nextPaid;
    ev.title = nextPaid ? `✅ [已繳] ${baseTitle}` : `💳 [繳費] ${baseTitle}`;
    ev.color = nextPaid ? '#059669' : '#dc2626';

    renderMonthlyCalendar();
    renderAgenda();

    if (state.isDemoMode) {
      showToast(nextPaid ? `✅ 已標記「${baseTitle}」已繳費（示範）` : `↩️ 已恢復「${baseTitle}」待繳狀態（示範）`);
      return;
    }

    try {
      await gasPost({
        action: 'toggleBillPaid',
        eventId: ev.id,
        originalCalendarId: ev.sourceCalendarId || ev.calendarId || '',
        originalStartIso: ev.startIso || '',
        paid: nextPaid
      });
      await persistCache();
      showToast(nextPaid ? `✅ 已標記「${baseTitle}」已繳費` : `↩️ 已恢復「${baseTitle}」待繳`);
    } catch (err) {
      ev.isPaid = prevPaid;
      ev.title = prevTitle;
      ev.color = prevColor;
      renderMonthlyCalendar();
      renderAgenda();
      showToast('更新繳費狀態失敗（請確認 Code.gs 已更新至 v2.5.0）：' + err.message, 4200);
    }
  }

  function renderHolidaysList(holidays) {
    if (holidays.length === 0) {
      el.holidaysList.innerHTML = '';
      return;
    }
    const frag = document.createDocumentFragment();
    holidays.forEach((h) => {
      const card = document.createElement('article');
      card.className = 'agenda-card holiday-card';

      const left = document.createElement('div');
      left.className = 'holiday-card-left';

      const badge = document.createElement('span');
      badge.className = 'holiday-badge' + (h.isDefault ? '' : ' is-custom');
      badge.textContent = h.isDefault ? '國定假日' : '專屬假日';

      const name = document.createElement('span');
      name.className = 'holiday-name';
      name.textContent = h.name;

      left.appendChild(badge);
      left.appendChild(name);

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'holiday-remove-btn';
      removeBtn.textContent = '✕ 刪除';
      removeBtn.title = '從我的國定假期中移除此假日';
      removeBtn.addEventListener('click', () => deleteHoliday(h));

      card.appendChild(left);
      card.appendChild(removeBtn);
      frag.appendChild(card);
    });
    el.holidaysList.replaceChildren(frag);
  }

  function isEventEditable(ev) {
    if (!ev) return false;
    const calId = String(ev.sourceCalendarId || ev.calendarId || '');
    if (/#holiday@group\.v\.calendar\.google\.com|#contacts@group\.v\.calendar\.google\.com/i.test(calId)) {
      return false;
    }
    const calMeta = (state.calendars || []).find((c) => c.id === calId);
    if (calMeta && calMeta.writable === false) return false;
    return true;
  }

  function createEventActionGroup(ev) {
    const group = document.createElement('div');
    group.className = 'card-action-group';

    const postponeBtn = document.createElement('button');
    postponeBtn.type = 'button';
    postponeBtn.className = 'card-mini-btn';
    postponeBtn.textContent = '+1天';
    postponeBtn.title = '將此行程快速順延一天（同步回 Google 日曆）';
    postponeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      handlePostponeEventByOneDay(ev);
    });

    const dupBtn = document.createElement('button');
    dupBtn.type = 'button';
    dupBtn.className = 'card-mini-btn';
    dupBtn.title = '複製此行程到其他日期';
    dupBtn.setAttribute('aria-label', '複製行程');
    dupBtn.innerHTML =
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<rect x="5.5" y="5.5" width="8" height="8" rx="1.4"/>' +
      '<path d="M10.5 5.5V3.9a1.4 1.4 0 0 0-1.4-1.4H3.9a1.4 1.4 0 0 0-1.4 1.4v5.2a1.4 1.4 0 0 0 1.4 1.4h1.6"/></svg>';
    dupBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openDuplicateEventModal(ev);
    });

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'event-edit-btn';
    editBtn.title = '編輯或刪除此行程（同步回 Google 日曆）';
    editBtn.setAttribute('aria-label', '編輯行程');
    editBtn.innerHTML =
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M11.3 2.7a1.6 1.6 0 0 1 2.2 2.2L5.7 12.7l-3 .8.8-3 7.8-7.8Z"/></svg>';
    editBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openEditEventModal(ev);
    });

    group.appendChild(postponeBtn);
    group.appendChild(dupBtn);
    group.appendChild(editBtn);
    return group;
  }

  function renderLimitedBillsBox(bills, monthBills = [], isTasksTab = false) {
    if (!el.limitedBillsBox || !el.limitedBillsList) return;
    if (!bills || bills.length === 0) {
      el.limitedBillsBox.classList.add('hidden');
      el.limitedBillsList.innerHTML = '';
      return;
    }

    el.limitedBillsBox.classList.remove('hidden');

    if (el.limitedSummaryBadge) {
      const refList = isTasksTab ? monthBills : bills;
      const unpaid = refList.filter((ev) => !ev.isPaid);
      const unpaidSum = unpaid.reduce((acc, ev) => acc + parseBillAmountNum(ev.billAmount), 0);
      if (unpaid.length > 0) {
        const sumTxt = unpaidSum > 0 ? ` · NT$${unpaidSum.toLocaleString()}` : '';
        el.limitedSummaryBadge.textContent = `待繳 ${unpaid.length} 筆${sumTxt}`;
        el.limitedSummaryBadge.className = 'limited-summary-badge';
      } else {
        el.limitedSummaryBadge.textContent = `已全數繳清 ✓`;
        el.limitedSummaryBadge.className = 'limited-summary-badge all-paid';
      }
    }

    const frag = document.createDocumentFragment();
    bills.forEach((ev) => {
      const isPaid = Boolean(ev.isPaid);
      const row = document.createElement('div');
      row.className = 'limited-bill-row' +
        (isPaid ? ' is-paid' : '') +
        (state.highlightItemId === ev.id ? ' search-highlight' : '');

      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'limited-bill-check' + (isPaid ? ' checked' : '');
      checkBtn.title = isPaid ? '已繳費（點此取消）' : '標記已繳費';
      checkBtn.setAttribute('aria-label', checkBtn.title);
      checkBtn.innerHTML = isPaid
        ? '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M2.2 6.3 4.8 8.9 9.8 3.2"/></svg>'
        : '';
      checkBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleToggleBillPaid(ev);
      });

      const cleanTitle = ev.title
        .replace(/^(?:✅|💳)\s*/, '')
        .replace(/^\[(?:已繳|繳費)\]\s*/, '')
        .replace(ev.billAmount ? new RegExp(`\\s*(?:NT\\$|\\$)?\\s*${String(ev.billAmount).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i') : /$^/, '')
        .trim() || '帳單繳費';

      const info = document.createElement('div');
      info.className = 'limited-bill-info';

      const titleLine = document.createElement('div');
      titleLine.className = 'limited-bill-title';
      titleLine.textContent = `💳 ${cleanTitle}`;
      if (ev.billAmount) {
        const amtSpan = document.createElement('strong');
        amtSpan.className = 'limited-bill-amt';
        amtSpan.textContent = ` NT$${ev.billAmount}`;
        titleLine.appendChild(amtSpan);
      }
      info.appendChild(titleLine);

      const right = document.createElement('div');
      right.className = 'limited-bill-right';

      const dueChip = document.createElement('span');
      const shortDate = ev.startDate ? ev.startDate.slice(5).replace('-', '/') : '';
      const isDueToday = ev.startDate === state.todayKey;
      const isOverdue = Boolean(ev.startDate && ev.startDate < state.todayKey && !isPaid);
      dueChip.className = 'limited-due-chip' +
        (isPaid ? ' is-paid' : (isOverdue || isDueToday ? ' is-urgent' : ''));
      dueChip.textContent = isPaid
        ? '已繳費'
        : (isDueToday ? '今天到期' : (isOverdue ? `逾期 ${shortDate}` : `${shortDate} 截止`));
      right.appendChild(dueChip);

      if (ev.gmailUrl) {
        const link = document.createElement('a');
        link.className = 'limited-bill-link';
        link.href = ev.gmailUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.title = '開啟 Gmail 帳單原信';
        link.textContent = '↗';
        link.addEventListener('click', (e) => e.stopPropagation());
        right.appendChild(link);
      }

      if (isEventEditable(ev)) {
        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'limited-bill-edit';
        editBtn.title = '編輯帳單';
        editBtn.setAttribute('aria-label', '編輯帳單');
        editBtn.innerHTML =
          '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
          '<path d="M11.3 2.7a1.6 1.6 0 0 1 2.2 2.2L5.7 12.7l-3 .8.8-3 7.8-7.8Z"/></svg>';
        editBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          openEditEventModal(ev);
        });
        right.appendChild(editBtn);
      }

      row.appendChild(checkBtn);
      row.appendChild(info);
      row.appendChild(right);
      frag.appendChild(row);
    });
    el.limitedBillsList.replaceChildren(frag);
  }

  function extractMeetingLink(ev) {
    const text = `${ev.location || ''}\n${ev.description || ''}`;
    for (const p of MEETING_LINK_PATTERNS) {
      const m = text.match(p.regex);
      if (m) {
        const cleanUrl = m[0].replace(/[.,;:!?)\]}>]+$/, '');
        return { url: cleanUrl, label: p.label };
      }
    }
    return null;
  }

  function formatReminderLabel(mins) {
    if (mins === 0) return '準時提醒';
    if (mins % 1440 === 0) return `${mins / 1440}天前`;
    if (mins % 60 === 0) return `${mins / 60}小時前`;
    return `${mins}分前`;
  }

  function formatMultiDayLabel(ev, currentKey) {
    if (!ev.startDate || !ev.endDate || ev.endDate <= ev.startDate) return null;
    const s = parseDateKey(ev.startDate);
    const e = parseDateKey(ev.endDate);
    const c = parseDateKey(currentKey);
    const totalDays = Math.round((e - s) / 86400000) + 1;
    const dayIndex = Math.max(1, Math.min(totalDays, Math.round((c - s) / 86400000) + 1));
    const sLabel = `${s.getMonth() + 1}/${s.getDate()}`;
    const eLabel = `${e.getMonth() + 1}/${e.getDate()}`;
    return `第 ${dayIndex}/${totalDays} 天 · ${sLabel}–${eLabel}`;
  }

  function renderEventsList(events) {
    if (events.length === 0) {
      el.eventsList.innerHTML = '';
      return;
    }
    const frag = document.createDocumentFragment();
    const isViewingToday = state.selectedDateKey === state.todayKey;
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    const nowLabel = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    const hasTimedEvents = isViewingToday && events.some((e) => !e.isAllDay && e.startTime);
    let nowLineInserted = false;

    const createNowLine = () => {
      const line = document.createElement('div');
      line.className = 'now-time-line';
      const badge = document.createElement('span');
      badge.textContent = `現在 ${nowLabel}`;
      line.appendChild(badge);
      return line;
    };

    events.forEach((ev) => {
      const startM = !ev.isAllDay && ev.startTime ? parseTimeToMinutes(ev.startTime) : null;
      const endM = !ev.isAllDay && ev.endTime ? parseTimeToMinutes(ev.endTime) : null;
      const isPast = isViewingToday && startM !== null && (endM !== null ? endM <= nowMins : startM < nowMins);

      // 在第一個尚未開始的時間行程前插入「現在時間線」
      if (hasTimedEvents && !nowLineInserted && startM !== null && startM >= nowMins) {
        frag.appendChild(createNowLine());
        nowLineInserted = true;
      }

      const card = document.createElement('article');
      card.className = 'agenda-card'
        + (isPast ? ' is-past' : '')
        + (state.highlightItemId === ev.id ? ' search-highlight' : '');

      const main = document.createElement('div');
      main.className = 'card-main';

      const timeCol = document.createElement('div');
      timeCol.className = 'event-time-col';
      if (ev.isAllDay) {
        timeCol.textContent = '全天';
      } else {
        const startSpan = document.createElement('span');
        startSpan.textContent = ev.startTime || '';
        const endSpan = document.createElement('span');
        endSpan.className = 'event-time-end';
        endSpan.textContent = ev.endTime || '';
        timeCol.appendChild(startSpan);
        timeCol.appendChild(endSpan);
      }

      const dot = document.createElement('span');
      dot.className = 'event-color-dot';
      dot.style.backgroundColor = ev.color || '#2563eb';

      const content = document.createElement('div');
      content.className = 'card-content';

      const titleEl = document.createElement('div');
      titleEl.className = 'card-title';
      titleEl.textContent = ev.title;
      content.appendChild(titleEl);

      if (ev.location || ev.calendarName) {
        const meta = document.createElement('div');
        meta.className = 'card-meta';
        if (ev.location) {
          const trimmedLoc = ev.location.trim();
          const isRawUrl = /^https?:\/\//i.test(trimmedLoc);
          if (isRawUrl) {
            const locLink = document.createElement('a');
            locLink.className = 'location-map-link';
            locLink.href = trimmedLoc;
            locLink.target = '_blank';
            locLink.rel = 'noopener noreferrer';
            locLink.textContent = `🔗 ${trimmedLoc}`;
            locLink.addEventListener('click', (e) => e.stopPropagation());
            meta.appendChild(locLink);
          } else {
            const mapLink = document.createElement('a');
            mapLink.className = 'location-map-link';
            mapLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmedLoc)}`;
            mapLink.target = '_blank';
            mapLink.rel = 'noopener noreferrer';
            mapLink.title = `在 Google 地圖搜尋「${trimmedLoc}」`;
            mapLink.textContent = `📍 ${trimmedLoc}`;
            mapLink.addEventListener('click', (e) => e.stopPropagation());
            meta.appendChild(mapLink);
          }
        }
        if (ev.calendarName) {
          const cal = document.createElement('span');
          cal.textContent = ev.calendarName;
          meta.appendChild(cal);
        }
        content.appendChild(meta);
      }

      const multiDayLabel = formatMultiDayLabel(ev, state.selectedDateKey);
      const hasReminder = Array.isArray(ev.popupReminders) && ev.popupReminders.length > 0;
      if (multiDayLabel || ev.isRecurring || hasReminder) {
        const tagRow = document.createElement('div');
        tagRow.className = 'event-tag-row';
        if (multiDayLabel) {
          const spanPill = document.createElement('span');
          spanPill.className = 'event-info-pill';
          spanPill.textContent = `📅 ${multiDayLabel}`;
          tagRow.appendChild(spanPill);
        }
        if (ev.isRecurring) {
          const recPill = document.createElement('span');
          recPill.className = 'event-info-pill';
          recPill.textContent = '🔁 重複';
          tagRow.appendChild(recPill);
        }
        if (hasReminder) {
          const remPill = document.createElement('span');
          remPill.className = 'event-info-pill';
          remPill.textContent = `🔔 ${formatReminderLabel(ev.popupReminders[0])}`;
          tagRow.appendChild(remPill);
        }
        content.appendChild(tagRow);
      }

      const meeting = extractMeetingLink(ev);
      if (meeting) {
        const joinLink = document.createElement('a');
        joinLink.className = 'meeting-join-btn';
        joinLink.href = meeting.url;
        joinLink.target = '_blank';
        joinLink.rel = 'noopener noreferrer';
        joinLink.title = meeting.url;
        joinLink.innerHTML =
          '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
          '<rect x="1.8" y="3.8" width="8.6" height="8.4" rx="1.6"/>' +
          '<path d="M10.4 6.6l3.8-2.1v6.6l-3.8-2.1Z"/>' +
          '</svg>' +
          `<span>${meeting.label}</span>`;
        joinLink.addEventListener('click', (e) => e.stopPropagation());
        content.appendChild(joinLink);
      }

      main.appendChild(timeCol);
      main.appendChild(dot);
      main.appendChild(content);

      if (isEventEditable(ev)) {
        main.appendChild(createEventActionGroup(ev));
      }

      card.appendChild(main);

      if (ev.description && ev.description.trim()) {
        const isExpanded = state.expandedEventIds.has(ev.id);
        const descEl = document.createElement('div');
        descEl.className = 'card-desc' + (isExpanded ? '' : ' clamped');
        appendLinkifiedText(descEl, ev.description.trim());
        card.appendChild(descEl);

        card.style.cursor = 'pointer';
        card.title = isExpanded ? '點擊收合長備註' : '點擊展開完整備註';
        card.addEventListener('click', (e) => {
          if (e.target.closest('a') || e.target.closest('button')) return;
          if (state.expandedEventIds.has(ev.id)) {
            state.expandedEventIds.delete(ev.id);
            descEl.classList.add('clamped');
          } else {
            state.expandedEventIds.add(ev.id);
            descEl.classList.remove('clamped');
          }
        });
      }

      frag.appendChild(card);
    });

    if (hasTimedEvents && !nowLineInserted) {
      frag.appendChild(createNowLine());
    }

    el.eventsList.replaceChildren(frag);
  }

  function renderTasksList(tasks, container, showDueTag = false) {
    if (tasks.length === 0) {
      container.innerHTML = '';
      return;
    }
    const frag = document.createDocumentFragment();
    tasks.forEach((task) => {
      const card = document.createElement('article');
      card.className = 'agenda-card task-card'
        + (task.completed ? ' completed' : '')
        + (state.highlightItemId === task.id ? ' search-highlight' : '');

      const checkBtn = document.createElement('button');
      checkBtn.type = 'button';
      checkBtn.className = 'task-checkbox' + (task.completed ? ' checked' : '');
      checkBtn.setAttribute('aria-label', task.completed ? '標記為未完成' : '標記為完成');
      checkBtn.innerHTML = task.completed
        ? '<svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.2 6.3 4.8 8.9 9.8 3.2"/></svg>'
        : '';
      checkBtn.addEventListener('click', () => handleToggleTask(task));

      const content = document.createElement('div');
      content.className = 'card-content';

      const titleEl = document.createElement('div');
      titleEl.className = 'card-title';
      titleEl.textContent = task.title;
      content.appendChild(titleEl);

      const meta = document.createElement('div');
      meta.className = 'card-meta';
      if (task.taskListTitle) {
        const listTag = document.createElement('span');
        listTag.className = 'task-list-tag';
        listTag.textContent = task.taskListTitle;
        meta.appendChild(listTag);
      }
      if (showDueTag && task.dueDate && task.dueDate < state.todayKey) {
        const overdue = document.createElement('span');
        overdue.className = 'task-overdue-tag';
        overdue.textContent = `逾期 ${task.dueDate.slice(5)}`;
        meta.appendChild(overdue);
      } else if (showDueTag && !task.dueDate) {
        const undated = document.createElement('span');
        undated.textContent = '無期限';
        meta.appendChild(undated);
      }
      if (meta.childNodes.length > 0) {
        content.appendChild(meta);
      }

      if (task.notes && task.notes.trim()) {
        const notesEl = document.createElement('div');
        notesEl.className = 'task-notes';
        appendLinkifiedText(notesEl, task.notes.trim());
        content.appendChild(notesEl);
      }

      const actionsCol = document.createElement('div');
      actionsCol.className = 'task-actions-col';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'event-edit-btn';
      editBtn.title = '編輯此待辦事項（標題、日期、備註）';
      editBtn.setAttribute('aria-label', '編輯待辦');
      editBtn.innerHTML =
        '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
        '<path d="M11.3 2.7a1.6 1.6 0 0 1 2.2 2.2L5.7 12.7l-3 .8.8-3 7.8-7.8Z"/></svg>';
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        openEditTaskModal(task);
      });

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'task-delete-btn';
      delBtn.title = '刪除此待辦事項';
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        handleDeleteTask(task);
      });

      actionsCol.appendChild(editBtn);
      actionsCol.appendChild(delBtn);

      card.appendChild(checkBtn);
      card.appendChild(content);
      card.appendChild(actionsCol);
      frag.appendChild(card);
    });
    container.replaceChildren(frag);
  }

  /* ========================================================================
     Task & Event Actions
     ====================================================================== */

  async function handleToggleTask(task) {
    const nextCompleted = !task.completed;
    task.completed = nextCompleted;
    renderAgenda();

    if (state.isDemoMode) {
      showToast(nextCompleted ? '已完成待辦（示範）' : '已恢復待辦（示範）');
      return;
    }

    try {
      await gasPost({
        action: 'toggleTask',
        taskListId: task.taskListId,
        taskId: task.id,
        completed: nextCompleted
      });
    } catch (err) {
      task.completed = !nextCompleted;
      renderAgenda();
      showToast('更新 Task 失敗：' + err.message, 3500);
    }
  }

  async function handleDeleteTask(task) {
    const backup = [...state.tasks];
    state.tasks = state.tasks.filter((t) => t.id !== task.id);
    renderMonthlyCalendar();
    renderAgenda();

    if (state.isDemoMode) {
      showToast('已刪除待辦（示範）');
      return;
    }

    try {
      await gasPost({
        action: 'deleteTask',
        taskListId: task.taskListId,
        taskId: task.id
      });
      showToast('已刪除 Google Task');
    } catch (err) {
      state.tasks = backup;
      renderMonthlyCalendar();
      renderAgenda();
      showToast('刪除失敗：' + err.message, 3500);
    }
  }

  async function handlePostponeOverdueTasks() {
    const overdue = state.tasks.filter((t) => !t.completed && t.dueDate && t.dueDate < state.todayKey);
    if (overdue.length === 0) return;

    const prevDates = overdue.map((t) => ({ task: t, oldDue: t.dueDate }));
    overdue.forEach((t) => {
      t.dueDate = state.todayKey;
    });
    renderMonthlyCalendar();
    renderAgenda();

    if (state.isDemoMode) {
      showToast(`已將 ${overdue.length} 筆逾期待辦移至今天（示範）`);
      return;
    }

    try {
      await gasPost({
        action: 'postponeTasks',
        dueDate: state.todayKey,
        items: overdue.map((t) => ({ taskListId: t.taskListId, taskId: t.id }))
      });
      await persistCache();
      showToast(`已將 ${overdue.length} 筆逾期待辦全數移至今天`);
    } catch (err) {
      prevDates.forEach(({ task, oldDue }) => {
        task.dueDate = oldDue;
      });
      renderMonthlyCalendar();
      renderAgenda();
      showToast('順延待辦失敗（請確認 Code.gs 已更新至 v2.0）：' + err.message, 4000);
    }
  }

  async function handlePostponeEventByOneDay(ev) {
    if (!ev) return;
    const nextStart = offsetDateKey(parseDateKey(ev.startDate), 1);
    const nextEnd = ev.endDate && ev.endDate > ev.startDate
      ? offsetDateKey(parseDateKey(ev.endDate), 1)
      : nextStart;
    const cleanTitle = ev.isBill
      ? ev.title.replace(/^💳\s*/, '').replace(/^\[繳費\]\s*/, '')
      : ev.title;

    if (state.isDemoMode) {
      ev.startDate = nextStart;
      ev.endDate = nextEnd;
      renderMonthlyCalendar();
      renderAgenda();
      showToast(`已順延至 ${nextStart.slice(5)}（示範）`);
      return;
    }

    try {
      await gasPost({
        action: 'updateEvent',
        eventId: ev.id,
        originalCalendarId: ev.sourceCalendarId || ev.calendarId || '',
        originalStartIso: ev.startIso || '',
        title: cleanTitle,
        date: nextStart,
        endDate: nextEnd,
        isAllDay: Boolean(ev.isAllDay),
        startTime: ev.startTime || null,
        endTime: ev.endTime || null,
        location: ev.location || '',
        description: ev.description || '',
        isBill: Boolean(ev.isBill),
        calendarId: ev.sourceCalendarId || ev.calendarId || '',
        colorId: ev.eventColorId || '',
        reminderMinutes: Array.isArray(ev.popupReminders) && ev.popupReminders.length > 0
          ? String(ev.popupReminders[0])
          : 'default'
      });
      await syncMonthData();
      showToast(`已將「${cleanTitle}」順延至 ${nextStart.slice(5)}`);
    } catch (err) {
      showToast('順延行程失敗：' + err.message, 3500);
    }
  }

  /* ========================================================================
     Natural Language Smart Quick Add (#3)
     ====================================================================== */

  function parseSmartQuickInput(raw) {
    const original = String(raw || '').trim();
    if (!original) return null;

    let text = original;
    let dateKey = state.selectedDateKey;
    let hasDateCue = false;
    let hasTimeCue = false;
    let isAllDay = false;
    let startTime = null;
    let endTime = null;
    let location = '';
    let isBill = false;

    const todayDt = parseDateKey(state.todayKey);

    // 1. 解析 @地點
    const locMatch = text.match(/@([^\s@]+)/);
    if (locMatch) {
      location = locMatch[1].trim();
      text = text.replace(locMatch[0], ' ');
    }

    // 2. 解析相對日期（今天 / 明天 / 後天 / 大後天 / 本週X / 下週X / 週X）
    const relMap = { '今天': 0, '今日': 0, '明天': 1, '明日': 1, '後天': 2, '大後天': 3 };
    const relMatch = text.match(/(大後天|今天|今日|明天|明日|後天)/);
    if (relMatch) {
      dateKey = offsetDateKey(todayDt, relMap[relMatch[1]]);
      hasDateCue = true;
      text = text.replace(relMatch[0], ' ');
    } else {
      const wdMap = { '日': 0, '天': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 };
      const wdMatch = text.match(/(下週|下周|下星期|本週|本周|這週|這周|週|周|星期)([日天一二三四五六])/);
      if (wdMatch) {
        const prefix = wdMatch[1];
        const targetDow = wdMap[wdMatch[2]];
        const curDow = todayDt.getDay();
        let delta = (targetDow - curDow + 7) % 7;
        if (prefix.startsWith('下')) {
          delta = delta === 0 ? 7 : delta + (curDow <= targetDow ? 7 : 0);
        } else if (delta === 0 && !prefix.startsWith('本') && !prefix.startsWith('這')) {
          delta = 7;
        }
        dateKey = offsetDateKey(todayDt, delta);
        hasDateCue = true;
        text = text.replace(wdMatch[0], ' ');
      } else {
        // 明確 M/D 或 M月D日
        const mdMatch = text.match(/(?:(\d{4})[-/年])?(\d{1,2})[/月](\d{1,2})[日號]?/);
        if (mdMatch) {
          const mNum = parseInt(mdMatch[2], 10);
          const dNum = parseInt(mdMatch[3], 10);
          if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
            let yNum = mdMatch[1] ? parseInt(mdMatch[1], 10) : todayDt.getFullYear();
            const candidate = new Date(yNum, mNum - 1, dNum);
            if (!mdMatch[1] && toDateKey(candidate) < offsetDateKey(todayDt, -30)) {
              yNum += 1;
            }
            dateKey = toDateKey(new Date(yNum, mNum - 1, dNum));
            hasDateCue = true;
            text = text.replace(mdMatch[0], ' ');
          }
        }
      }
    }

    // 3. 解析「全天」或時間（14:30、14:30-16:00、下午3點半、晚上8點）
    if (/全天|整天/.test(text)) {
      isAllDay = true;
      hasTimeCue = true;
      text = text.replace(/全天|整天/g, ' ');
    } else {
      const rangeMatch = text.match(/(\d{1,2}):(\d{2})\s*[-–~到至]\s*(\d{1,2}):(\d{2})/);
      if (rangeMatch) {
        const sh = Math.min(23, parseInt(rangeMatch[1], 10));
        const sm = Math.min(59, parseInt(rangeMatch[2], 10));
        const eh = Math.min(23, parseInt(rangeMatch[3], 10));
        const em = Math.min(59, parseInt(rangeMatch[4], 10));
        startTime = `${pad2(sh)}:${pad2(sm)}`;
        endTime = `${pad2(eh)}:${pad2(em)}`;
        hasTimeCue = true;
        text = text.replace(rangeMatch[0], ' ');
      } else {
        const hhmmMatch = text.match(/(上午|早上|中午|下午|晚上|傍晚)?\s*(\d{1,2}):(\d{2})/);
        if (hhmmMatch) {
          let h = parseInt(hhmmMatch[2], 10);
          const m = Math.min(59, parseInt(hhmmMatch[3], 10));
          const mer = hhmmMatch[1] || '';
          if ((mer === '下午' || mer === '晚上' || mer === '傍晚') && h < 12) h += 12;
          if (h >= 0 && h <= 23) {
            startTime = `${pad2(h)}:${pad2(m)}`;
            endTime = formatMinutesToTime(Math.min(23 * 60 + 55, h * 60 + m + 60));
            hasTimeCue = true;
            text = text.replace(hhmmMatch[0], ' ');
          }
        } else {
          const zhTimeMatch = text.match(/(上午|早上|中午|下午|晚上|傍晚)?\s*(\d{1,2})點(半|(\d{1,2})分?)?/);
          if (zhTimeMatch) {
            let h = parseInt(zhTimeMatch[2], 10);
            const m = zhTimeMatch[3] === '半' ? 30 : (zhTimeMatch[4] ? Math.min(59, parseInt(zhTimeMatch[4], 10)) : 0);
            const mer = zhTimeMatch[1] || '';
            if ((mer === '下午' || mer === '晚上' || mer === '傍晚') && h < 12) h += 12;
            if (mer === '中午' && h < 11) h += 12;
            if (h >= 0 && h <= 23) {
              startTime = `${pad2(h)}:${pad2(m)}`;
              endTime = formatMinutesToTime(Math.min(23 * 60 + 55, h * 60 + m + 60));
              hasTimeCue = true;
              text = text.replace(zhTimeMatch[0], ' ');
            }
          }
        }
      }
    }

    // 4. 偵測是否為繳費帳單（有金額 $ / NT$ 或「繳費／繳...費」）
    if (/(?:NT\$?|TWD|\$)\s*[\d,]+/i.test(original) || /^繳.+費|繳費|帳單/.test(text.trim())) {
      isBill = true;
    }

    const cleanTitle = text.replace(/\s+/g, ' ').trim();
    const isSmartEvent = Boolean(hasDateCue || hasTimeCue || location || isBill);

    return {
      mode: isSmartEvent ? (isBill ? 'bill' : 'event') : 'task',
      title: cleanTitle || original,
      dateKey,
      isAllDay: isBill || isAllDay || !startTime,
      startTime: isBill ? null : startTime,
      endTime: isBill ? null : endTime,
      location: isBill ? '' : location
    };
  }

  function renderQuickAddPreview() {
    if (!el.quickAddPreview) return;
    const raw = el.quickTaskInput.value.trim();
    if (!raw) {
      el.quickAddPreview.classList.add('hidden');
      el.quickAddPreview.innerHTML = '';
      return;
    }
    const parsed = parseSmartQuickInput(raw);
    if (!parsed || parsed.mode === 'task') {
      el.quickAddPreview.classList.add('hidden');
      el.quickAddPreview.innerHTML = '';
      return;
    }

    const frag = document.createDocumentFragment();
    const badge = document.createElement('span');
    badge.className = 'qap-badge';
    badge.textContent = parsed.mode === 'bill' ? '💳 智慧建帳單' : '📅 智慧建行程';
    frag.appendChild(badge);

    const addChip = (txt) => {
      const s = document.createElement('span');
      s.className = 'qap-chip';
      s.textContent = txt;
      frag.appendChild(s);
    };

    addChip(parsed.title);
    addChip(parsed.dateKey.slice(5).replace('-', '/'));
    addChip(parsed.isAllDay ? '全天' : `${parsed.startTime}–${parsed.endTime}`);
    if (parsed.location) addChip(`📍 ${parsed.location}`);

    el.quickAddPreview.replaceChildren(frag);
    el.quickAddPreview.classList.remove('hidden');
  }

  async function handleQuickAddTask(rawInput) {
    const clean = rawInput.trim();
    if (!clean) return;

    const parsed = parseSmartQuickInput(clean);
    if (el.quickAddPreview) {
      el.quickAddPreview.classList.add('hidden');
      el.quickAddPreview.innerHTML = '';
    }

    // 若偵測到自然語言日期／時間／地點／帳單線索 → 直接建立 Google 日曆行程或繳費
    if (parsed && (parsed.mode === 'event' || parsed.mode === 'bill')) {
      const isBill = parsed.mode === 'bill';
      const targetCal = getWritableCalendars().find((c) => c.id === state.settings.lastCalendarId) ||
        getWritableCalendars()[0] || { id: '', name: '主要日曆', color: '#2563eb' };

      if (state.isDemoMode) {
        const amtMatch = parsed.title.match(/(?:NT\$?|TWD|\$)\s*([\d,]+)/i);
        state.events.push({
          id: 'demo-quick-' + Date.now(),
          calendarId: targetCal.id || targetCal.name,
          sourceCalendarId: targetCal.id || targetCal.name,
          calendarName: targetCal.name,
          calendarColor: targetCal.color,
          color: isBill ? '#dc2626' : targetCal.color,
          title: isBill && !parsed.title.includes('[繳費]') ? `💳 [繳費] ${parsed.title}` : parsed.title,
          description: '',
          location: parsed.location,
          isAllDay: parsed.isAllDay,
          startDate: parsed.dateKey,
          endDate: parsed.dateKey,
          startTime: parsed.startTime,
          endTime: parsed.endTime,
          isBill,
          billAmount: amtMatch ? amtMatch[1] : null,
          gmailUrl: null
        });
        state.selectedDateKey = parsed.dateKey;
        const dt = parseDateKey(parsed.dateKey);
        state.viewYear = dt.getFullYear();
        state.viewMonth = dt.getMonth();
        renderMonthlyCalendar();
        renderAgenda();
        showToast(`已智慧建立${isBill ? '繳費提醒' : '行程'}「${parsed.title}」（示範）`);
        return;
      }

      try {
        await gasPost({
          action: 'createEvent',
          title: parsed.title,
          date: parsed.dateKey,
          endDate: parsed.dateKey,
          isAllDay: parsed.isAllDay,
          startTime: parsed.startTime,
          endTime: parsed.endTime,
          location: parsed.location,
          description: '',
          isBill,
          calendarId: targetCal.id || ''
        });
        state.selectedDateKey = parsed.dateKey;
        const dt = parseDateKey(parsed.dateKey);
        state.viewYear = dt.getFullYear();
        state.viewMonth = dt.getMonth();
        await syncMonthData();
        showToast(`已智慧寫入 Google 日曆：${parsed.title}`);
      } catch (err) {
        showToast('智慧建立行程失敗：' + err.message, 3500);
      }
      return;
    }

    const defaultList = state.taskLists[0] || { id: '@default', title: '我的待辦' };

    if (state.isDemoMode) {
      state.tasks.unshift({
        id: 'demo-task-' + Date.now(),
        taskListId: defaultList.id,
        taskListTitle: defaultList.title,
        title: clean,
        notes: '',
        completed: false,
        dueDate: state.selectedDateKey
      });
      renderMonthlyCalendar();
      renderAgenda();
      showToast('已新增待辦（示範）');
      return;
    }

    try {
      const res = await gasPost({
        action: 'createTask',
        title: clean,
        dueDate: state.selectedDateKey,
        taskListId: defaultList.id
      });
      state.tasks.unshift({
        ...res.task,
        taskListTitle: defaultList.title
      });
      renderMonthlyCalendar();
      renderAgenda();
      showToast('已新增 Google Task');
    } catch (err) {
      showToast('新增 Task 失敗：' + err.message, 3500);
    }
  }

  /* ========================================================================
     Global Search Modal (#1: Instant Cache Search + GAS Full-Year Search)
     ====================================================================== */

  function openSearchModal() {
    if (!el.searchModal) return;
    hideDayHoverPopover();
    el.searchModal.classList.remove('hidden');
    el.globalSearchInput.value = '';
    el.searchMetaText.textContent = '輸入關鍵字即時搜尋已快取月份的行程、帳單與待辦（可點「搜整年」查全年度）';
    el.searchResultsList.innerHTML = '';
    if (el.remoteSearchBtn) {
      el.remoteSearchBtn.classList.toggle('hidden', state.isDemoMode);
    }
    el.globalSearchInput.focus();
  }

  function closeSearchModal() {
    if (!el.searchModal) return;
    el.searchModal.classList.add('hidden');
    el.searchResultsList.innerHTML = '';
  }

  function collectAllLocalSearchEvents() {
    const seen = new Set();
    const out = [];
    const addArr = (arr) => {
      if (!Array.isArray(arr)) return;
      arr.forEach((ev) => {
        if (!ev || !ev.startDate) return;
        const k = `${ev.id || ''}|${ev.startDate}|${ev.startTime || ''}`;
        if (!seen.has(k)) {
          seen.add(k);
          out.push(ev);
        }
      });
    };
    addArr(state.events);
    Object.values(state.monthCache || {}).forEach((entry) => {
      if (entry && Array.isArray(entry.events)) addArr(entry.events);
    });
    return out;
  }

  function renderSearchResults(items, metaLabel) {
    el.searchMetaText.textContent = metaLabel;
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'helper-text';
      empty.style.padding = '12px 4px';
      empty.textContent = '找不到相符結果，可以試著改用其他關鍵字或點擊「搜整年」。';
      el.searchResultsList.replaceChildren(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    items.slice(0, 60).forEach((item) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'search-result-row';

      const left = document.createElement('div');
      left.className = 'sr-left';

      const dot = document.createElement('span');
      dot.className = 'sr-dot';
      dot.style.backgroundColor = item.color || '#2563eb';

      const body = document.createElement('div');
      body.className = 'sr-body';

      const title = document.createElement('div');
      title.className = 'sr-title';
      title.textContent = item.title;
      body.appendChild(title);

      if (item.sub) {
        const sub = document.createElement('div');
        sub.className = 'sr-sub';
        sub.textContent = item.sub;
        body.appendChild(sub);
      }

      left.appendChild(dot);
      left.appendChild(body);

      const dateCol = document.createElement('div');
      dateCol.className = 'sr-date';
      dateCol.textContent = item.dateLabel;

      row.appendChild(left);
      row.appendChild(dateCol);
      row.addEventListener('click', () => jumpToSearchResult(item));
      frag.appendChild(row);
    });
    el.searchResultsList.replaceChildren(frag);
  }

  function runLocalSearch() {
    const q = el.globalSearchInput.value.trim().toLowerCase();
    if (!q) {
      el.searchMetaText.textContent = '輸入關鍵字即時搜尋已快取月份的行程、帳單與待辦';
      el.searchResultsList.innerHTML = '';
      return;
    }

    const results = [];
    collectAllLocalSearchEvents().forEach((ev) => {
      const hay = `${ev.title || ''}\n${ev.location || ''}\n${ev.description || ''}\n${ev.calendarName || ''}`.toLowerCase();
      if (hay.includes(q)) {
        const subParts = [];
        if (ev.location) subParts.push(`📍 ${ev.location}`);
        if (ev.description) subParts.push(ev.description.replace(/\[bill-msg-id:[^\]]+\]/g, '').replace(/\s+/g, ' ').trim());
        results.push({
          id: ev.id,
          dateKey: ev.startDate,
          title: ev.title,
          sub: subParts.join(' · '),
          color: ev.color || (ev.isBill ? '#dc2626' : '#2563eb'),
          dateLabel: `${ev.startDate}${ev.startTime ? ' ' + ev.startTime : ''}`
        });
      }
    });

    state.tasks.forEach((t) => {
      const hay = `${t.title || ''}\n${t.notes || ''}\n${t.taskListTitle || ''}`.toLowerCase();
      if (hay.includes(q)) {
        results.push({
          id: t.id,
          dateKey: t.dueDate || state.todayKey,
          title: `${t.completed ? '☑' : '☐'} ${t.title}`,
          sub: [t.taskListTitle, t.notes].filter(Boolean).join(' · '),
          color: '#059669',
          dateLabel: t.dueDate ? `${t.dueDate} 待辦` : '未定日期'
        });
      }
    });

    results.sort((a, b) => b.dateKey.localeCompare(a.dateKey));
    renderSearchResults(results, `在本地快取找到 ${results.length} 筆結果`);
  }

  async function runRemoteSearch() {
    const q = el.globalSearchInput.value.trim();
    if (!q) {
      showToast('請先輸入要搜尋的關鍵字');
      return;
    }
    if (state.isDemoMode) {
      runLocalSearch();
      return;
    }
    el.remoteSearchBtn.disabled = true;
    el.searchMetaText.textContent = `正在連線 Google 日曆搜尋「${q}」…`;
    try {
      const data = await gasGet({ action: 'searchEvents', q });
      const items = (data.events || []).map((ev) => ({
        id: ev.id,
        dateKey: ev.startDate,
        title: ev.title,
        sub: [ev.location ? `📍 ${ev.location}` : '', (ev.description || '').replace(/\s+/g, ' ').trim()].filter(Boolean).join(' · '),
        color: ev.color || (ev.isBill ? '#dc2626' : '#2563eb'),
        dateLabel: `${ev.startDate}${ev.startTime ? ' ' + ev.startTime : ''}`
      }));
      renderSearchResults(items, `Google 日曆前後一年半共找到 ${items.length} 筆`);
    } catch (err) {
      el.searchMetaText.textContent = '遠端搜尋失敗（請確認 Code.gs 已更新至 v2.0）：' + err.message;
    } finally {
      el.remoteSearchBtn.disabled = false;
    }
  }

  function jumpToSearchResult(item) {
    closeSearchModal();
    if (!item || !item.dateKey) return;
    const d = parseDateKey(item.dateKey);
    const crossed = d.getFullYear() !== state.viewYear || d.getMonth() !== state.viewMonth;
    state.selectedDateKey = item.dateKey;
    state.activeFilter = 'all';
    state.highlightItemId = item.id || null;

    if (crossed) {
      state.viewYear = d.getFullYear();
      state.viewMonth = d.getMonth();
      state.expandedEventIds.clear();
      if (!state.isDemoMode) {
        applyCachedMonth(state.viewYear, state.viewMonth);
      }
      renderMonthlyCalendar();
      renderAgenda();
      syncMonthData({ silent: true });
    } else {
      if (!selectCalendarDayCell(item.dateKey)) {
        renderMonthlyCalendar();
      }
      renderAgenda();
    }

    setTimeout(() => {
      if (state.highlightItemId === item.id) {
        state.highlightItemId = null;
      }
    }, 2800);
  }

  /* ========================================================================
     Add Modal & Settings Modal
     ====================================================================== */

  function setReminderSelectValue(val) {
    // 清除上次動態新增的自訂提醒選項
    Array.from(el.itemReminderSelect.querySelectorAll('option[data-custom="true"]')).forEach((opt) => opt.remove());
    const strVal = String(val ?? 'default');
    const exists = Array.from(el.itemReminderSelect.options).some((opt) => opt.value === strVal);
    if (!exists && strVal !== 'default' && strVal !== 'none' && !isNaN(Number(strVal))) {
      const customOpt = document.createElement('option');
      customOpt.value = strVal;
      customOpt.dataset.custom = 'true';
      customOpt.textContent = formatReminderLabel(Number(strVal));
      el.itemReminderSelect.appendChild(customOpt);
    }
    el.itemReminderSelect.value = strVal;
  }

  /* ========================================================================
     24-Hour Analog Clock Time Picker (No Typing, No AM/PM)
     ====================================================================== */

  const CLOCK_DIAL_CENTER = 120;
  const CLOCK_OUTER_RADIUS = 94;
  const CLOCK_INNER_RADIUS = 60;
  const CLOCK_RING_THRESHOLD = 77;
  const CLOCK_OUTER_HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  const CLOCK_INNER_HOURS = [0, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23];

  const clockState = {
    target: 'start', // 'start' | 'end'
    mode: 'hour',    // 'hour' | 'minute'
    hour: 9,
    minute: 0,
    isPointerDown: false,
    pointerStartX: 0,
    pointerStartY: 0,
    didDrag: false
  };

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function parseTimeToMinutes(hhmm) {
    const m = String(hhmm || '').match(/^(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const h = Math.max(0, Math.min(23, Number(m[1])));
    const min = Math.max(0, Math.min(59, Number(m[2])));
    return h * 60 + min;
  }

  function formatMinutesToTime(totalMins) {
    const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMins));
    return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
  }

  function setTimeFieldValue(which, hhmm) {
    const normalized = /^\d{2}:\d{2}$/.test(String(hhmm || ''))
      ? hhmm
      : (which === 'end' ? '10:00' : '09:00');
    if (which === 'start') {
      el.itemStartTimeInput.value = normalized;
      if (el.startTimeDisplay) el.startTimeDisplay.textContent = normalized;
    } else {
      el.itemEndTimeInput.value = normalized;
      if (el.endTimeDisplay) el.endTimeDisplay.textContent = normalized;
    }
  }

  function openClockPicker(target) {
    clockState.target = target === 'end' ? 'end' : 'start';
    clockState.mode = 'hour';
    clockState.isPointerDown = false;
    clockState.didDrag = false;

    const currentVal = target === 'end' ? el.itemEndTimeInput.value : el.itemStartTimeInput.value;
    const total = parseTimeToMinutes(currentVal);
    if (total !== null) {
      clockState.hour = Math.floor(total / 60);
      clockState.minute = total % 60;
    } else {
      clockState.hour = target === 'end' ? 10 : 9;
      clockState.minute = 0;
    }

    el.clockPickerTitle.textContent = target === 'end' ? '選擇結束時間' : '選擇開始時間';
    renderClockPicker();
    el.clockPickerModal.classList.remove('hidden');
  }

  function closeClockPicker() {
    clockState.isPointerDown = false;
    el.clockPickerModal.classList.add('hidden');
    if (el.clockNumbersLayer) {
      el.clockNumbersLayer.innerHTML = '';
    }
  }

  function commitClockPicker() {
    const chosen = `${pad2(clockState.hour)}:${pad2(clockState.minute)}`;
    if (clockState.target === 'start') {
      const prevStart = parseTimeToMinutes(el.itemStartTimeInput.value);
      const prevEnd = parseTimeToMinutes(el.itemEndTimeInput.value);
      const duration = (prevStart !== null && prevEnd !== null && prevEnd > prevStart)
        ? (prevEnd - prevStart)
        : 60;

      setTimeFieldValue('start', chosen);

      // 同日行程更改開始時間時，自動順延結束時間以維持原時長（預設 +1 小時）
      const isSameDay = !el.itemEndDateInput.value || el.itemEndDateInput.value === el.itemDateInput.value;
      const newStart = clockState.hour * 60 + clockState.minute;
      if (isSameDay) {
        setTimeFieldValue('end', formatMinutesToTime(Math.min(23 * 60 + 55, newStart + duration)));
      }
    } else {
      setTimeFieldValue('end', chosen);
    }
    closeClockPicker();
  }

  function renderClockPicker() {
    const isHourMode = clockState.mode === 'hour';
    el.clockHourChip.textContent = pad2(clockState.hour);
    el.clockMinChip.textContent = pad2(clockState.minute);
    el.clockHourChip.classList.toggle('active', isHourMode);
    el.clockMinChip.classList.toggle('active', !isHourMode);
    el.clockHourChip.setAttribute('aria-selected', String(isHourMode));
    el.clockMinChip.setAttribute('aria-selected', String(!isHourMode));

    el.clockPickerHint.textContent = isHourMode
      ? '24 小時制 · 外圈 1–12 / 內圈 13–00'
      : '點選 5 分鐘刻度或拖曳微調分鐘';

    el.clockQuickMins.classList.toggle('hidden', isHourMode);
    if (!isHourMode) {
      el.clockQuickBtns.forEach((btn) => {
        btn.classList.toggle('active', Number(btn.dataset.min) === clockState.minute);
      });
    }

    // 繪製錶盤數字
    el.clockNumbersLayer.innerHTML = '';
    if (isHourMode) {
      // 外圈：12, 1..11
      CLOCK_OUTER_HOURS.forEach((h, idx) => {
        const rad = (idx * 30 * Math.PI) / 180;
        const x = CLOCK_DIAL_CENTER + CLOCK_OUTER_RADIUS * Math.sin(rad);
        const y = CLOCK_DIAL_CENTER - CLOCK_OUTER_RADIUS * Math.cos(rad);
        const span = document.createElement('span');
        span.className = 'clock-num' + (clockState.hour === h ? ' is-selected' : '');
        span.style.left = `${x}px`;
        span.style.top = `${y}px`;
        span.textContent = String(h);
        el.clockNumbersLayer.appendChild(span);
      });

      // 內圈：00, 13..23
      CLOCK_INNER_HOURS.forEach((h, idx) => {
        const rad = (idx * 30 * Math.PI) / 180;
        const x = CLOCK_DIAL_CENTER + CLOCK_INNER_RADIUS * Math.sin(rad);
        const y = CLOCK_DIAL_CENTER - CLOCK_INNER_RADIUS * Math.cos(rad);
        const span = document.createElement('span');
        span.className = 'clock-num is-inner' + (clockState.hour === h ? ' is-selected' : '');
        span.style.left = `${x}px`;
        span.style.top = `${y}px`;
        span.textContent = h === 0 ? '00' : String(h);
        el.clockNumbersLayer.appendChild(span);
      });

      const isInner = clockState.hour === 0 || clockState.hour >= 13;
      const angle = (clockState.hour % 12) * 30;
      el.clockHand.style.height = `${isInner ? CLOCK_INNER_RADIUS : CLOCK_OUTER_RADIUS}px`;
      el.clockHand.style.transform = `rotate(${angle}deg)`;
      el.clockHandTip.classList.toggle('is-inner', isInner);
      el.clockHandTip.classList.remove('is-between');
    } else {
      for (let idx = 0; idx < 12; idx++) {
        const mVal = idx * 5;
        const rad = (idx * 30 * Math.PI) / 180;
        const x = CLOCK_DIAL_CENTER + CLOCK_OUTER_RADIUS * Math.sin(rad);
        const y = CLOCK_DIAL_CENTER - CLOCK_OUTER_RADIUS * Math.cos(rad);
        const span = document.createElement('span');
        span.className = 'clock-num' + (clockState.minute === mVal ? ' is-selected' : '');
        span.style.left = `${x}px`;
        span.style.top = `${y}px`;
        span.textContent = pad2(mVal);
        el.clockNumbersLayer.appendChild(span);
      }

      const angle = clockState.minute * 6;
      el.clockHand.style.height = `${CLOCK_OUTER_RADIUS}px`;
      el.clockHand.style.transform = `rotate(${angle}deg)`;
      el.clockHandTip.classList.remove('is-inner');
      el.clockHandTip.classList.toggle('is-between', clockState.minute % 5 !== 0);
    }
  }

  function updateClockFromPointer(clientX, clientY, snapFiveMin = false) {
    const rect = el.clockDial.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    const deg = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;

    if (clockState.mode === 'hour') {
      const sector = Math.round(deg / 30) % 12;
      const threshold = (rect.width / 2) * (CLOCK_RING_THRESHOLD / CLOCK_DIAL_CENTER);
      const isInner = dist < threshold;
      clockState.hour = isInner ? CLOCK_INNER_HOURS[sector] : CLOCK_OUTER_HOURS[sector];
    } else {
      if (snapFiveMin) {
        clockState.minute = (Math.round(deg / 30) * 5) % 60;
      } else {
        clockState.minute = Math.round(deg / 6) % 60;
      }
    }
    renderClockPicker();
  }

  function openAddModal(defaultType = 'event') {
    state.editingEvent = null;
    state.editingTask = null;
    state.addModalType = defaultType;
    el.addModalTitle.textContent = '新增項目';
    el.addTypeSwitcher.classList.remove('hidden');
    el.deleteEventBtn.classList.add('hidden');
    resetDeleteConfirmBtn();
    el.submitAddBtn.textContent = '儲存';

    el.itemTitleInput.value = '';
    el.itemDateInput.value = state.selectedDateKey;
    el.itemDateInput.dataset.prevDate = state.selectedDateKey;
    el.itemEndDateInput.value = state.selectedDateKey;
    el.itemEndDateInput.min = state.selectedDateKey;
    el.itemAllDayInput.checked = defaultType === 'bill';
    setTimeFieldValue('start', '09:00');
    setTimeFieldValue('end', '10:00');
    el.itemRecurrenceSelect.value = 'none';
    el.itemRecurrenceUntilInput.value = '';
    el.itemRecurrenceUntilInput.min = state.selectedDateKey;
    setReminderSelectValue('default');
    el.itemLocationInput.value = '';
    el.itemNotesInput.value = '';

    // 預設選取上次使用的可寫入日曆（或第一個可寫入日曆）
    const writable = getWritableCalendars();
    const preferred = writable.find((c) => c.id === state.settings.lastCalendarId) || writable[0];
    state.selectedCreateCalId = preferred ? preferred.id : '';
    state.selectedCreateColorId = '';
    el.calSelectMenu.classList.add('hidden');
    el.eventColorMenu.classList.add('hidden');
    renderCreateCalendarPicker();
    renderEventColorPicker();

    // Populate task lists dropdown
    el.itemTaskListSelect.innerHTML = '';
    const lists = state.taskLists.length ? state.taskLists : [{ id: '@default', title: '預設清單' }];
    lists.forEach((l) => {
      const opt = document.createElement('option');
      opt.value = l.id;
      opt.textContent = l.title;
      el.itemTaskListSelect.appendChild(opt);
    });

    updateAddModalFields();
    el.addModal.classList.remove('hidden');
    el.itemTitleInput.focus();
  }

  function openEditEventModal(ev) {
    state.editingEvent = ev;
    state.editingTask = null;
    state.addModalType = ev.isBill ? 'bill' : 'event';
    el.addModalTitle.textContent = ev.isBill ? '編輯繳費提醒' : '編輯行程';
    el.addTypeSwitcher.classList.add('hidden');
    el.deleteEventBtn.classList.remove('hidden');
    resetDeleteConfirmBtn();
    el.submitAddBtn.textContent = '更新至 Google';

    el.itemTitleInput.value = ev.isBill
      ? ev.title.replace(/^💳\s*/, '').replace(/^\[繳費\]\s*/, '')
      : ev.title;
    const startDate = ev.startDate || state.selectedDateKey;
    const endDate = ev.endDate && ev.endDate >= startDate ? ev.endDate : startDate;
    el.itemDateInput.value = startDate;
    el.itemDateInput.dataset.prevDate = startDate;
    el.itemEndDateInput.value = endDate;
    el.itemEndDateInput.min = startDate;
    el.itemAllDayInput.checked = Boolean(ev.isAllDay);
    setTimeFieldValue('start', ev.startTime || '09:00');
    setTimeFieldValue('end', ev.endTime || '10:00');
    el.itemRecurrenceSelect.value = 'none';
    el.itemRecurrenceUntilInput.value = '';
    const existingReminder =
      Array.isArray(ev.popupReminders) && ev.popupReminders.length > 0
        ? String(ev.popupReminders[0])
        : 'default';
    setReminderSelectValue(existingReminder);
    el.itemLocationInput.value = ev.location || '';
    el.itemNotesInput.value = ev.description || '';

    const srcCalId = ev.sourceCalendarId || ev.calendarId || '';
    state.selectedCreateCalId = srcCalId;
    state.selectedCreateColorId = ev.eventColorId || '';
    el.calSelectMenu.classList.add('hidden');
    el.eventColorMenu.classList.add('hidden');
    renderCreateCalendarPicker();
    renderEventColorPicker();

    updateAddModalFields();
    el.addModal.classList.remove('hidden');
    el.itemTitleInput.focus();
  }

  function openDuplicateEventModal(ev) {
    state.editingEvent = null;
    state.editingTask = null;
    state.addModalType = ev.isBill ? 'bill' : 'event';
    el.addModalTitle.textContent = ev.isBill ? '複製繳費提醒' : '複製行程到新日期';
    el.addTypeSwitcher.classList.add('hidden');
    el.deleteEventBtn.classList.add('hidden');
    resetDeleteConfirmBtn();
    el.submitAddBtn.textContent = '建立複本';

    el.itemTitleInput.value = ev.isBill
      ? ev.title.replace(/^💳\s*/, '').replace(/^\[繳費\]\s*/, '')
      : ev.title;
    const nextDay = offsetDateKey(parseDateKey(ev.startDate || state.selectedDateKey), 1);
    const spanDays = ev.endDate && ev.endDate > ev.startDate
      ? Math.round((parseDateKey(ev.endDate) - parseDateKey(ev.startDate)) / 86400000)
      : 0;
    const nextEnd = offsetDateKey(parseDateKey(nextDay), spanDays);
    el.itemDateInput.value = nextDay;
    el.itemDateInput.dataset.prevDate = nextDay;
    el.itemEndDateInput.value = nextEnd;
    el.itemEndDateInput.min = nextDay;
    el.itemAllDayInput.checked = Boolean(ev.isAllDay);
    setTimeFieldValue('start', ev.startTime || '09:00');
    setTimeFieldValue('end', ev.endTime || '10:00');
    el.itemRecurrenceSelect.value = 'none';
    el.itemRecurrenceUntilInput.value = '';
    el.itemRecurrenceUntilInput.min = nextDay;
    const existingReminder =
      Array.isArray(ev.popupReminders) && ev.popupReminders.length > 0
        ? String(ev.popupReminders[0])
        : 'default';
    setReminderSelectValue(existingReminder);
    el.itemLocationInput.value = ev.location || '';
    el.itemNotesInput.value = ev.description || '';

    state.selectedCreateCalId = ev.sourceCalendarId || ev.calendarId || '';
    state.selectedCreateColorId = ev.eventColorId || '';
    el.calSelectMenu.classList.add('hidden');
    el.eventColorMenu.classList.add('hidden');
    renderCreateCalendarPicker();
    renderEventColorPicker();

    updateAddModalFields();
    el.addModal.classList.remove('hidden');
    el.itemDateInput.focus();
  }

  function openEditTaskModal(task) {
    state.editingEvent = null;
    state.editingTask = task;
    state.addModalType = 'task';
    el.addModalTitle.textContent = '編輯待辦事項';
    el.addTypeSwitcher.classList.add('hidden');
    el.deleteEventBtn.classList.remove('hidden');
    resetDeleteConfirmBtn();
    el.submitAddBtn.textContent = '更新待辦';

    el.itemTitleInput.value = task.title || '';
    el.itemDateInput.value = task.dueDate || state.selectedDateKey;
    el.itemDateInput.dataset.prevDate = el.itemDateInput.value;
    el.itemNotesInput.value = task.notes || '';

    updateAddModalFields();
    el.addModal.classList.remove('hidden');
    el.itemTitleInput.focus();
  }

  let deleteConfirmTimer = null;
  function resetDeleteConfirmBtn() {
    if (deleteConfirmTimer) {
      clearTimeout(deleteConfirmTimer);
      deleteConfirmTimer = null;
    }
    if (el.deleteEventBtn) {
      el.deleteEventBtn.dataset.armed = 'false';
      el.deleteEventBtn.textContent = state.editingTask ? '刪除待辦' : '刪除行程';
    }
  }

  function getSelectedCreateCalendar() {
    const writable = getWritableCalendars();
    return writable.find((c) => c.id === state.selectedCreateCalId) || writable[0] || {
      id: '',
      name: '主要日曆',
      color: '#2563eb'
    };
  }

  function renderCreateCalendarPicker() {
    const writable = getWritableCalendars();
    const current = getSelectedCreateCalendar();

    el.calSelectDot.style.backgroundColor = current.color || '#2563eb';
    el.calSelectLabel.textContent = current.name || '主要日曆';

    el.calSelectMenu.innerHTML = '';
    const listToRender = writable.length ? writable : [current];

    listToRender.forEach((cal) => {
      const isActive = cal.id === current.id;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'cal-select-item' + (isActive ? ' active' : '');
      item.setAttribute('role', 'option');
      item.setAttribute('aria-selected', String(isActive));

      const check = document.createElement('span');
      check.className = 'cal-select-check';
      check.textContent = isActive ? '✓' : '';

      const dot = document.createElement('span');
      dot.className = 'cal-select-dot';
      dot.style.backgroundColor = cal.color || '#2563eb';

      const name = document.createElement('span');
      name.className = 'cal-select-label';
      name.textContent = cal.name;

      item.appendChild(check);
      item.appendChild(dot);
      item.appendChild(name);

      item.addEventListener('click', () => {
        state.selectedCreateCalId = cal.id;
        el.calSelectMenu.classList.add('hidden');
        el.calSelectBtn.setAttribute('aria-expanded', 'false');
        renderCreateCalendarPicker();
        renderEventColorPicker();
      });

      el.calSelectMenu.appendChild(item);
    });
  }

  function renderEventColorPicker() {
    const currentCal = getSelectedCreateCalendar();
    const chosenOverride = GOOGLE_EVENT_COLORS.find((c) => c.id === state.selectedCreateColorId);
    const activeHex = chosenOverride ? chosenOverride.hex : (currentCal.color || '#2563eb');

    el.eventColorDot.style.backgroundColor = activeHex;
    el.eventColorBtn.title = chosenOverride
      ? `行程顏色：${chosenOverride.label}`
      : `行程顏色：跟隨「${currentCal.name}」原色`;

    el.eventColorMenu.innerHTML = '';

    // 第一顆：跟隨所選日曆原色
    const defaultBtn = document.createElement('button');
    defaultBtn.type = 'button';
    defaultBtn.className = 'color-swatch-btn' + (!state.selectedCreateColorId ? ' active' : '');
    defaultBtn.style.backgroundColor = currentCal.color || '#2563eb';
    defaultBtn.title = `跟隨「${currentCal.name}」原色`;
    defaultBtn.textContent = !state.selectedCreateColorId ? '✓' : '';
    defaultBtn.addEventListener('click', () => {
      state.selectedCreateColorId = '';
      el.eventColorMenu.classList.add('hidden');
      renderEventColorPicker();
    });
    el.eventColorMenu.appendChild(defaultBtn);

    GOOGLE_EVENT_COLORS.forEach((c) => {
      const isSelected = state.selectedCreateColorId === c.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'color-swatch-btn' + (isSelected ? ' active' : '');
      btn.style.backgroundColor = c.hex;
      btn.title = c.label;
      btn.textContent = isSelected ? '✓' : '';
      btn.addEventListener('click', () => {
        state.selectedCreateColorId = c.id;
        el.eventColorMenu.classList.add('hidden');
        renderEventColorPicker();
      });
      el.eventColorMenu.appendChild(btn);
    });
  }

  function updateAddModalFields() {
    const t = state.addModalType;
    el.typeBtns.forEach((b) => b.classList.toggle('active', b.dataset.type === t));

    const isTask = t === 'task';
    const isBill = t === 'bill';
    const isHoliday = t === 'holiday';
    const isEvent = t === 'event';
    const isEditing = Boolean(state.editingEvent);

    el.itemDateLabel.textContent = isEvent ? '開始日期' : '日期';
    el.endDateField.classList.toggle('hidden', !isEvent);
    el.allDayField.classList.toggle('hidden', !isEvent);
    el.timeFields.classList.toggle('hidden', !isEvent || el.itemAllDayInput.checked);

    // 重複規則僅在新增行程/繳費時顯示；提醒支援行程與繳費（新增與編輯皆可）
    const showRecurrence = (isEvent || isBill) && !isEditing;
    const showReminder = isEvent || isBill;
    el.recurrenceField.classList.toggle('hidden', !showRecurrence);
    el.reminderField.classList.toggle('hidden', !showReminder);
    el.recurrenceReminderRow.classList.toggle('hidden', !showRecurrence && !showReminder);

    const hasRecurrence = showRecurrence && el.itemRecurrenceSelect.value !== 'none';
    el.recurrenceUntilField.classList.toggle('hidden', !hasRecurrence);

    const showRecurringHint = isEditing && Boolean(state.editingEvent && state.editingEvent.isRecurring);
    el.recurringEditHint.classList.toggle('hidden', !showRecurringHint);

    el.locationField.classList.toggle('hidden', !isEvent);
    el.calendarPickerField.classList.toggle('hidden', isTask || isHoliday);
    el.taskListField.classList.toggle('hidden', !isTask || Boolean(state.editingTask));
    el.itemNotesInput.parentElement.classList.toggle('hidden', isHoliday);

    if (isBill) {
      el.itemTitleInput.placeholder = '例如：國泰世華信用卡 NT$8,500';
    } else if (isTask) {
      el.itemTitleInput.placeholder = '例如：寄送報價單、繳納水費…';
    } else if (isHoliday) {
      el.itemTitleInput.placeholder = '例如：我的特休、生日假、公司彈性放假…';
    } else {
      el.itemTitleInput.placeholder = '例如：產品會議、牙醫預約…';
    }
  }

  async function handleAddFormSubmit(e) {
    e.preventDefault();
    const title = el.itemTitleInput.value.trim();
    const date = el.itemDateInput.value;
    const notes = el.itemNotesInput.value.trim();
    if (!title || !date) return;

    el.submitAddBtn.disabled = true;
    const t = state.addModalType;

    try {
      if (t === 'holiday') {
        await addCustomHoliday(date, title);
        showToast(`已新增專屬假日「${title}」`);
      } else if (t === 'task') {
        if (state.editingTask) {
          const origTask = state.editingTask;
          if (state.isDemoMode) {
            origTask.title = title;
            origTask.dueDate = date;
            origTask.notes = notes;
            showToast('已更新待辦事項（示範）');
          } else {
            const res = await gasPost({
              action: 'updateTask',
              taskListId: origTask.taskListId,
              taskId: origTask.id,
              title,
              dueDate: date,
              notes
            });
            origTask.title = (res.task && res.task.title) || title;
            origTask.dueDate = res.task ? res.task.dueDate : date;
            origTask.notes = res.task ? res.task.notes : notes;
            await persistCache();
            showToast('已更新 Google Task');
          }
        } else {
          const listId = el.itemTaskListSelect.value;
          const listObj = state.taskLists.find((l) => l.id === listId);
          if (state.isDemoMode) {
            state.tasks.unshift({
              id: 'demo-task-' + Date.now(),
              taskListId: listId,
              taskListTitle: listObj ? listObj.title : '我的待辦',
              title,
              notes,
              completed: false,
              dueDate: date
            });
          } else {
            const res = await gasPost({
              action: 'createTask',
              title,
              dueDate: date,
              notes,
              taskListId: listId
            });
            state.tasks.unshift({
              ...res.task,
              taskListTitle: listObj ? listObj.title : 'Tasks'
            });
          }
          showToast('已新增 Google Task');
        }
      } else {
        const isBill = t === 'bill';
        const isAllDay = isBill || el.itemAllDayInput.checked;
        const rawEndDate = !isBill && el.itemEndDateInput.value ? el.itemEndDateInput.value : date;
        const endDate = rawEndDate >= date ? rawEndDate : date;
        const startTime = isAllDay ? null : el.itemStartTimeInput.value;
        const endTime = isAllDay ? null : el.itemEndTimeInput.value;
        const location = isBill ? '' : el.itemLocationInput.value.trim();
        const recurrence = !state.editingEvent ? (el.itemRecurrenceSelect.value || 'none') : 'none';
        const recurrenceUntil =
          recurrence !== 'none' && el.itemRecurrenceUntilInput.value
            ? el.itemRecurrenceUntilInput.value
            : '';
        const reminderMinutes = el.itemReminderSelect.value || 'default';
        const parsedDemoReminders =
          reminderMinutes !== 'default' && reminderMinutes !== 'none' && !isNaN(Number(reminderMinutes))
            ? [Number(reminderMinutes)]
            : [];
        const targetCal = getSelectedCreateCalendar();
        const chosenColor = GOOGLE_EVENT_COLORS.find((c) => c.id === state.selectedCreateColorId);

        if (state.editingEvent) {
          const orig = state.editingEvent;
          if (state.isDemoMode) {
            const amtMatch = (title + ' ' + notes).match(/(?:NT\$?|TWD|\$)\s*([\d,]+)/i);
            const idx = state.events.findIndex((item) => item.id === orig.id);
            if (idx !== -1) {
              state.events[idx] = {
                ...orig,
                calendarId: targetCal.id || targetCal.name,
                sourceCalendarId: targetCal.id || targetCal.name,
                calendarName: targetCal.name,
                calendarColor: targetCal.color,
                color: chosenColor ? chosenColor.hex : (isBill ? '#dc2626' : targetCal.color),
                eventColorId: state.selectedCreateColorId || '',
                title: isBill ? `💳 [繳費] ${title}` : title,
                description: notes,
                location,
                isAllDay,
                startDate: date,
                endDate,
                startTime,
                endTime,
                popupReminders: parsedDemoReminders,
                isBill,
                billAmount: amtMatch ? amtMatch[1] : null
              };
            }
          } else {
            await gasPost({
              action: 'updateEvent',
              eventId: orig.id,
              originalCalendarId: orig.sourceCalendarId || orig.calendarId || '',
              originalStartIso: orig.startIso || '',
              title,
              date,
              endDate,
              isAllDay,
              startTime,
              endTime,
              location,
              description: notes,
              isBill,
              calendarId: targetCal.id || '',
              colorId: state.selectedCreateColorId || '',
              reminderMinutes
            });
            await syncMonthData();
          }
          showToast('已更新並同步至 Google 日曆');
        } else {
          if (targetCal.id) {
            state.settings.lastCalendarId = targetCal.id;
            await storageSet(STORAGE_KEY_SETTINGS, state.settings);
          }

          if (state.isDemoMode) {
            const amtMatch = (title + ' ' + notes).match(/(?:NT\$?|TWD|\$)\s*([\d,]+)/i);
            state.events.push({
              id: 'demo-ev-' + Date.now(),
              calendarId: targetCal.id || targetCal.name,
              sourceCalendarId: targetCal.id || targetCal.name,
              calendarName: targetCal.name,
              calendarColor: targetCal.color,
              color: chosenColor ? chosenColor.hex : (isBill ? '#dc2626' : targetCal.color),
              eventColorId: state.selectedCreateColorId || '',
              title: isBill ? `💳 [繳費] ${title}` : title,
              description: notes,
              location,
              isAllDay,
              startDate: date,
              endDate,
              startTime,
              endTime,
              isRecurring: recurrence !== 'none',
              popupReminders: parsedDemoReminders,
              isBill,
              billAmount: amtMatch ? amtMatch[1] : null,
              gmailUrl: null
            });
          } else {
            await gasPost({
              action: 'createEvent',
              title,
              date,
              endDate,
              isAllDay,
              startTime,
              endTime,
              location,
              description: notes,
              isBill,
              calendarId: targetCal.id || '',
              colorId: state.selectedCreateColorId || '',
              recurrence,
              recurrenceUntil,
              reminderMinutes
            });
            await syncMonthData();
          }
          showToast(isBill ? `已新增繳費提醒至「${targetCal.name}」` : `已新增行程至「${targetCal.name}」`);
        }
      }

      state.editingEvent = null;
      state.editingTask = null;
      state.selectedDateKey = date;
      el.addModal.classList.add('hidden');
      renderMonthlyCalendar();
      renderAgenda();
    } catch (err) {
      showToast('儲存失敗：' + err.message, 4000);
    } finally {
      el.submitAddBtn.disabled = false;
    }
  }

  async function handleDeleteEditingEvent() {
    const orig = state.editingEvent;
    const origTask = state.editingTask;
    if (!orig && !origTask) return;

    // 兩段式點擊確認（避免跨網域 iframe 擋掉瀏覽器 confirm 彈窗）
    if (el.deleteEventBtn.dataset.armed !== 'true') {
      el.deleteEventBtn.dataset.armed = 'true';
      el.deleteEventBtn.textContent = '再點一次確定刪除';
      deleteConfirmTimer = setTimeout(resetDeleteConfirmBtn, 3200);
      return;
    }

    resetDeleteConfirmBtn();
    el.submitAddBtn.disabled = true;
    el.deleteEventBtn.disabled = true;

    try {
      if (origTask) {
        state.editingTask = null;
        el.addModal.classList.add('hidden');
        await handleDeleteTask(origTask);
        return;
      }
      if (state.isDemoMode) {
        state.events = state.events.filter((item) => item.id !== orig.id);
      } else {
        await gasPost({
          action: 'deleteEvent',
          eventId: orig.id,
          originalCalendarId: orig.sourceCalendarId || orig.calendarId || '',
          originalStartIso: orig.startIso || ''
        });
        await syncMonthData();
      }
      state.editingEvent = null;
      el.addModal.classList.add('hidden');
      renderMonthlyCalendar();
      renderAgenda();
      showToast('已從 Google 日曆刪除此行程');
    } catch (err) {
      showToast('刪除失敗：' + err.message, 4000);
    } finally {
      el.submitAddBtn.disabled = false;
      el.deleteEventBtn.disabled = false;
    }
  }

  function renderWeatherProviderUI() {
    const provider = state.settings.weatherProvider === 'cwa' ? 'cwa' : 'open-meteo';
    el.weatherProviderBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.provider === provider);
    });
    if (el.cwaSettingsBlock) {
      el.cwaSettingsBlock.classList.toggle('hidden', provider !== 'cwa');
    }
    if (el.openMeteoSettingsBlock) {
      el.openMeteoSettingsBlock.classList.toggle('hidden', provider === 'cwa');
    }
  }

  function setActiveSettingsTab(tabName) {
    const valid = ['appearance', 'account', 'mail', 'weather', 'holidays'];
    const target = valid.includes(tabName) ? tabName : 'appearance';
    state.activeSettingsTab = target;
    el.settingsTabBtns.forEach((btn) => {
      const active = btn.dataset.settingsTab === target;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    el.settingsTabPanels.forEach((panel) => {
      panel.classList.toggle('hidden', panel.dataset.settingsPanel !== target);
    });
    if (target === 'account') renderCalendarFilterUI();
    if (target === 'holidays') renderHolidayManager();
    if (target === 'mail') {
      if (window.SmartCalMail && typeof window.SmartCalMail.onSettingsTabVisible === 'function') {
        window.SmartCalMail.onSettingsTabVisible();
      } else {
        ensureMailModule().then((m) => m && m.onSettingsTabVisible && m.onSettingsTabVisible());
      }
    }
  }

  function openSettingsModal(initialTab = 'appearance') {
    hideDayHoverPopover();
    if (window.SmartCalMail && typeof window.SmartCalMail.onSettingsOpen === 'function') {
      window.SmartCalMail.onSettingsOpen();
    }
    el.gasUrlInput.value = state.settings.gasUrl || '';
    el.gasTokenInput.value = state.settings.gasToken || '';
    el.cwaCitySelect.value = normalizeCwaCounty(state.settings.cwaCity || '臺北市');
    el.cwaApiKeyInput.value = state.settings.cwaApiKey || '';
    el.cwaFeedback.textContent = '';
    el.cwaFeedback.className = 'helper-text';
    el.weekStartSelect.value = String(state.settings.weekStartsOn || 0);
    el.showHolidaysToggle.checked = state.settings.showHolidays !== false;
    if (el.showLunarToggle) el.showLunarToggle.checked = state.settings.showLunar !== false;
    if (el.showBadgeToggle) el.showBadgeToggle.checked = state.settings.showBadge !== false;
    if (el.desktopNotifToggle) el.desktopNotifToggle.checked = state.settings.desktopNotifications !== false;
    el.inlineHolidayDate.value = state.selectedDateKey;
    el.inlineHolidayName.value = '';
    el.citySearchInput.value = '';
    el.cityResults.innerHTML = '';
    el.cityResults.classList.add('hidden');
    el.connFeedback.textContent = '';
    el.connFeedback.className = 'helper-text';
    if (el.backupFeedback) {
      el.backupFeedback.textContent = '';
      el.backupFeedback.className = 'helper-text';
    }
    if (el.importBackupBox) el.importBackupBox.classList.add('hidden');
    if (el.importBackupInput) el.importBackupInput.value = '';
    updateWeatherLocLabel();
    renderAppearanceSettings();
    renderWeatherProviderUI();
    el.settingsModal.classList.remove('hidden');
    setActiveSettingsTab(typeof initialTab === 'string' ? initialTab : 'appearance');
  }

  function closeSettingsModal() {
    el.settingsModal.classList.add('hidden');
    if (el.holidayManagerList) el.holidayManagerList.innerHTML = '';
    if (el.deletedHolidaysList) el.deletedHolidaysList.innerHTML = '';
    if (el.settingsCalendarList) el.settingsCalendarList.innerHTML = '';
    if (el.cityResults) {
      el.cityResults.innerHTML = '';
      el.cityResults.classList.add('hidden');
    }
  }

  function renderHolidayManager() {
    if (!el.holidayManagerList) return;
    if (el.settingsModal && el.settingsModal.classList.contains('hidden')) {
      if (el.holidayManagerList.childNodes.length > 0) el.holidayManagerList.innerHTML = '';
      if (el.deletedHolidaysList && el.deletedHolidaysList.childNodes.length > 0) el.deletedHolidaysList.innerHTML = '';
      return;
    }

    const deletedSet = new Set(state.settings.deletedHolidayIds || []);
    const activeDefaults = DEFAULT_TW_HOLIDAYS.filter((h) => !deletedSet.has(h.id));
    const customs = Array.isArray(state.settings.customHolidays) ? state.settings.customHolidays : [];
    const activeAll = [...activeDefaults, ...customs].sort((a, b) => a.date.localeCompare(b.date));

    // 將目前月份之後的假日排在最上方方便檢視，過期假日排在後面
    const currentMonthStart = state.todayKey.slice(0, 7) + '-01';
    const upcoming = activeAll.filter((h) => h.date >= currentMonthStart);
    const past = activeAll.filter((h) => h.date < currentMonthStart);
    const orderedActive = [...upcoming, ...past];

    const activeFrag = document.createDocumentFragment();
    if (orderedActive.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'helper-text';
      empty.style.padding = '6px';
      empty.textContent = '目前沒有任何專屬假期，可在上方新增或點「還原全部預設」。';
      activeFrag.appendChild(empty);
    } else {
      orderedActive.forEach((h) => {
        const row = document.createElement('div');
        row.className = 'holiday-mgr-row';

        const info = document.createElement('div');
        info.className = 'holiday-mgr-info';

        const dateSpan = document.createElement('span');
        dateSpan.className = 'holiday-mgr-date';
        dateSpan.textContent = h.date.replace(/-/g, '/');

        const nameSpan = document.createElement('span');
        nameSpan.className = 'holiday-mgr-name';
        nameSpan.textContent = h.name;

        info.appendChild(dateSpan);
        info.appendChild(nameSpan);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'holiday-mgr-action delete';
        delBtn.textContent = '刪除';
        delBtn.addEventListener('click', () => deleteHoliday(h));

        row.appendChild(info);
        row.appendChild(delBtn);
        activeFrag.appendChild(row);
      });
    }
    el.holidayManagerList.replaceChildren(activeFrag);

    // 已取消的預設國定假日（摺疊收納，隨時可還原）
    const removedDefaults = DEFAULT_TW_HOLIDAYS.filter((h) => deletedSet.has(h.id));
    if (el.deletedHolidaysDetails && el.deletedHolidaysList && el.deletedHolidaysCount) {
      el.deletedHolidaysDetails.classList.toggle('hidden', removedDefaults.length === 0);
      el.deletedHolidaysCount.textContent = String(removedDefaults.length);

      const delFrag = document.createDocumentFragment();
      removedDefaults.forEach((h) => {
        const row = document.createElement('div');
        row.className = 'holiday-mgr-row is-deleted';

        const info = document.createElement('div');
        info.className = 'holiday-mgr-info';

        const dateSpan = document.createElement('span');
        dateSpan.className = 'holiday-mgr-date';
        dateSpan.textContent = h.date.replace(/-/g, '/');

        const nameSpan = document.createElement('span');
        nameSpan.className = 'holiday-mgr-name';
        nameSpan.textContent = h.name;

        info.appendChild(dateSpan);
        info.appendChild(nameSpan);

        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'holiday-mgr-action restore';
        restoreBtn.textContent = '還原';
        restoreBtn.addEventListener('click', () => restoreHoliday(h.id));

        row.appendChild(info);
        row.appendChild(restoreBtn);
        delFrag.appendChild(row);
      });
      el.deletedHolidaysList.replaceChildren(delFrag);
    }
  }

  function updateWeatherLocLabel() {
    const { weatherCity, weatherLat, weatherLon } = state.settings;
    el.currentWeatherLocLabel.textContent = `目前：${weatherCity} (${Number(weatherLat).toFixed(2)}, ${Number(weatherLon).toFixed(2)})`;
  }

  async function handleTestConnection() {
    const urlVal = el.gasUrlInput.value.trim();
    const tokVal = el.gasTokenInput.value.trim();
    if (!urlVal || !tokVal) {
      el.connFeedback.textContent = '請先填寫 Web App 網址與 API Token';
      el.connFeedback.className = 'helper-text err';
      return;
    }

    el.connFeedback.textContent = '測試連線中…';
    el.connFeedback.className = 'helper-text';

    try {
      const testUrl = new URL(urlVal);
      testUrl.searchParams.set('action', 'ping');
      testUrl.searchParams.set('token', tokVal);
      const resp = await fetch(testUrl.toString(), { redirect: 'follow' });
      const data = await resp.json();
      if (!data.ok) throw new Error(data.error || '驗證失敗');

      const taskMsg = data.tasksEnabled ? 'Tasks API 已啟用' : '⚠️ 尚未啟用 Tasks API';
      const verMsg = data.apiVersion ? ` · GAS v${data.apiVersion}` : ' · GAS 舊版（建議更新 Code.gs）';
      el.connFeedback.textContent = `✅ 連線成功！時區：${data.timeZone}（${taskMsg}${verMsg}）`;
      el.connFeedback.className = 'helper-text ok';
    } catch (err) {
      el.connFeedback.textContent = '❌ 連線失敗：' + err.message;
      el.connFeedback.className = 'helper-text err';
    }
  }

  async function handleCitySearch() {
    const q = el.citySearchInput.value.trim();
    if (!q) return;

    el.cityResults.innerHTML = '<div class="helper-text">搜尋中…</div>';
    el.cityResults.classList.remove('hidden');

    try {
      const resp = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=zh&format=json`
      );
      const data = await resp.json();
      const results = data.results || [];
      el.cityResults.innerHTML = '';

      if (results.length === 0) {
        el.cityResults.innerHTML = '<div class="helper-text">找不到相符城市，請嘗試英文名稱（例如 Taipei, Taichung）</div>';
        return;
      }

      results.forEach((item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'city-option';
        const region = [item.admin1, item.country].filter(Boolean).join(', ');
        btn.textContent = `${item.name}${region ? ' · ' + region : ''}`;
        btn.addEventListener('click', () => {
          state.settings.weatherCity = item.name;
          state.settings.weatherLat = item.latitude;
          state.settings.weatherLon = item.longitude;
          updateWeatherLocLabel();
          el.cityResults.classList.add('hidden');
          fetchWeather(true);
          showToast(`天氣地點已更新為 ${item.name}`);
        });
        el.cityResults.appendChild(btn);
      });
    } catch (err) {
      el.cityResults.innerHTML = `<div class="helper-text err">搜尋失敗：${err.message}</div>`;
    }
  }

  function handleUseGps() {
    if (!navigator.geolocation) {
      showToast('瀏覽器不支援 GPS 定位');
      return;
    }
    showToast('取得目前位置中…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        state.settings.weatherCity = '目前位置';
        state.settings.weatherLat = pos.coords.latitude;
        state.settings.weatherLon = pos.coords.longitude;
        updateWeatherLocLabel();
        fetchWeather(true);
        showToast('已更新為目前位置天氣');
      },
      () => {
        showToast('無法取得位置權限，請改用城市搜尋', 3000);
      },
      { timeout: 8000 }
    );
  }

  async function handleTestCwaConnection() {
    const apiKey = el.cwaApiKeyInput.value.trim();
    const county = el.cwaCitySelect.value || '臺北市';
    if (!apiKey) {
      el.cwaFeedback.textContent = '請先輸入中央氣象署授權碼（CWA-...）';
      el.cwaFeedback.className = 'helper-text err';
      return;
    }

    el.cwaFeedback.textContent = '連線交通部中央氣象署中…';
    el.cwaFeedback.className = 'helper-text';

    try {
      const data = await fetchCwaWeatherData(apiKey, county);
      const todayFc = data.dailyByDate && data.dailyByDate[state.todayKey];
      const rangeStr = todayFc ? `（${todayFc.min}°–${todayFc.max}°，降雨 ${todayFc.rain ?? '--'}%）` : '';
      el.cwaFeedback.textContent = `✅ 連線成功！${data.city} ${data.customIcon} ${data.currentTemp}° ${data.customDesc}${rangeStr}`;
      el.cwaFeedback.className = 'helper-text ok';
    } catch (err) {
      el.cwaFeedback.textContent = '❌ 測試失敗：' + err.message;
      el.cwaFeedback.className = 'helper-text err';
    }
  }

  async function handleExportSettingsBackup() {
    const payload = {
      smartCalendarBackup: 2,
      exportedAt: new Date().toISOString(),
      settings: { ...state.settings }
    };
    const jsonStr = JSON.stringify(payload, null, 2);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(jsonStr);
        el.backupFeedback.textContent = '✅ 已複製完整設定備份碼到剪貼簿！（含 GAS、氣象署、日曆顏色與專屬假日）';
        el.backupFeedback.className = 'helper-text ok';
        showToast('已複製設定備份碼');
        return;
      }
    } catch {}
    // 剪貼簿不可用時，直接顯示在匯入文字框方便手動全選複製
    el.importBackupBox.classList.remove('hidden');
    el.importBackupInput.value = jsonStr;
    el.importBackupInput.select();
    el.backupFeedback.textContent = '已產生設定備份碼，請複製上方 JSON 內容保存。';
    el.backupFeedback.className = 'helper-text ok';
  }

  async function handleImportSettingsBackup() {
    const raw = (el.importBackupInput.value || '').trim();
    if (!raw) {
      el.backupFeedback.textContent = '請先貼上設定備份碼（JSON 格式）';
      el.backupFeedback.className = 'helper-text err';
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      const incoming = parsed && parsed.settings && typeof parsed.settings === 'object'
        ? parsed.settings
        : (parsed && typeof parsed === 'object' && ('gasUrl' in parsed || 'theme' in parsed) ? parsed : null);
      if (!incoming) {
        throw new Error('格式不符合 Smart Calendar 設定檔');
      }

      // 僅接受合法設定白名單欄位
      const nextSettings = { ...DEFAULT_SETTINGS };
      Object.keys(DEFAULT_SETTINGS).forEach((k) => {
        if (incoming[k] !== undefined) nextSettings[k] = incoming[k];
      });

      state.settings = nextSettings;
      state.isDemoMode = !isConfigured();
      await storageSet(STORAGE_KEY_SETTINGS, state.settings);

      applyTheme(state.settings.theme);
      applyAccentColor(state.settings.accentColor);
      applyDisplayScale(state.settings.displayScale);
      closeSettingsModal();

      if (state.isDemoMode) {
        loadDemoData();
        renderAll();
      } else {
        renderAll();
        await syncMonthData();
      }
      fetchWeather(true);
      showToast('✅ 設定已完整還原！');
    } catch (err) {
      el.backupFeedback.textContent = '❌ 匯入失敗：' + err.message;
      el.backupFeedback.className = 'helper-text err';
    }
  }

  async function handleSettingsSubmit(e) {
    e.preventDefault();
    state.settings.gasUrl = el.gasUrlInput.value.trim();
    state.settings.gasToken = el.gasTokenInput.value.trim();
    state.settings.cwaCity = normalizeCwaCounty(el.cwaCitySelect.value || '臺北市');
    state.settings.cwaApiKey = el.cwaApiKeyInput.value.trim();
    state.settings.weekStartsOn = Number(el.weekStartSelect.value) || 0;
    state.settings.showHolidays = el.showHolidaysToggle.checked;
    if (el.showLunarToggle) state.settings.showLunar = el.showLunarToggle.checked;
    if (el.showBadgeToggle) state.settings.showBadge = el.showBadgeToggle.checked;
    if (el.desktopNotifToggle) state.settings.desktopNotifications = el.desktopNotifToggle.checked;
    state.isDemoMode = !isConfigured();

    await storageSet(STORAGE_KEY_SETTINGS, state.settings);
    if (window.SmartCalMail && typeof window.SmartCalMail.onSettingsSave === 'function') {
      await window.SmartCalMail.onSettingsSave();
    }
    closeSettingsModal();

    if (state.isDemoMode) {
      loadDemoData();
      renderAll();
      updateGasUpgradeBanner();
      showToast('設定已儲存（示範模式）');
    } else {
      renderMonthlyCalendar();
      showToast('設定已儲存，正在同步 Google 資料…');
      await syncMonthData();
    }
    fetchWeather(true);
  }

  /* ========================================================================
     Theme, Accent & Toast Helpers (#14)
     ====================================================================== */

  const VALID_THEMES = ['light', 'dark', 'midnight', 'sage', 'oled'];
  const DARK_THEMES = new Set(['dark', 'midnight', 'oled']);
  const VALID_ACCENTS = ['coral', 'blue', 'emerald', 'violet', 'amber', 'rose'];

  function applyTheme(theme) {
    const normalized = VALID_THEMES.includes(theme) ? theme : 'light';
    document.documentElement.setAttribute('data-theme', normalized);
    if (window.AndroidBridge && typeof window.AndroidBridge.setTheme === 'function') {
      try {
        window.AndroidBridge.setTheme(DARK_THEMES.has(normalized) ? 'dark' : 'light');
      } catch {}
    }
    renderAppearanceSettings();
  }

  function applyAccentColor(accent) {
    const normalized = VALID_ACCENTS.includes(accent) ? accent : 'coral';
    if (normalized === 'coral') {
      document.documentElement.removeAttribute('data-accent');
    } else {
      document.documentElement.setAttribute('data-accent', normalized);
    }
    renderAppearanceSettings();
  }

  function applyDisplayScale(scale) {
    const normalized = scale === 'large' ? 'large' : 'normal';
    document.documentElement.setAttribute('data-scale', normalized);
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage({ type: 'SMARTCAL_POPUP_SCALE', scale: normalized }, '*');
      } catch {}
    }
    renderAppearanceSettings();
  }

  function renderAppearanceSettings() {
    const isAndroidApp = Boolean(window.AndroidBridge);
    if (el.androidWidgetSettingsField) {
      el.androidWidgetSettingsField.classList.toggle('hidden', !isAndroidApp);
    }
    if (el.appearanceSectionTitle) {
      el.appearanceSectionTitle.textContent = isAndroidApp
        ? '外觀與小工具設定（點選即時套用）'
        : '外觀與顯示設定（點選即時套用）';
    }

    const activeTheme = VALID_THEMES.includes(state.settings.theme) ? state.settings.theme : 'light';
    const activeAccent = VALID_ACCENTS.includes(state.settings.accentColor) ? state.settings.accentColor : 'coral';
    const activeScale = state.settings.displayScale === 'large' ? 'large' : 'normal';
    const activeWidgetStyle = state.settings.widgetStyle || 'glass-dark';

    el.themeOptBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.theme === activeTheme);
    });
    el.accentSwatchBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.accent === activeAccent);
    });
    el.scaleOptBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.scale === activeScale);
    });
    el.widgetStyleBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.widgetStyle === activeWidgetStyle);
    });
  }

  let toastTimer = null;
  function showToast(msg, durationOrOpts = 2600) {
    let duration = 2600;
    let isError = false;
    let actionLabel = '';
    let onAction = null;

    if (typeof durationOrOpts === 'number') {
      duration = durationOrOpts;
    } else if (typeof durationOrOpts === 'boolean') {
      isError = durationOrOpts;
      duration = isError ? 4000 : 2600;
    } else if (durationOrOpts && typeof durationOrOpts === 'object') {
      isError = Boolean(durationOrOpts.isError);
      duration = Number(durationOrOpts.duration) || (durationOrOpts.actionLabel ? 5200 : (isError ? 4000 : 2600));
      actionLabel = String(durationOrOpts.actionLabel || '');
      onAction = typeof durationOrOpts.onAction === 'function' ? durationOrOpts.onAction : null;
    }

    el.toast.innerHTML = '';
    el.toast.classList.toggle('is-error', isError);

    const span = document.createElement('span');
    span.textContent = msg;
    el.toast.appendChild(span);

    if (actionLabel && onAction) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action-btn';
      btn.textContent = actionLabel;
      btn.addEventListener('click', () => {
        if (toastTimer) clearTimeout(toastTimer);
        el.toast.classList.add('hidden');
        try {
          onAction();
        } catch (err) {
          console.error('Toast action error:', err);
        }
      });
      el.toast.appendChild(btn);
    }

    el.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.add('hidden');
    }, duration);
  }

  /* ========================================================================
     Navigation & Keyboard Shortcut Helpers
     ====================================================================== */

  function navigateMonthBy(deltaMonths) {
    state.viewMonth += deltaMonths;
    while (state.viewMonth < 0) {
      state.viewMonth += 12;
      state.viewYear -= 1;
    }
    while (state.viewMonth > 11) {
      state.viewMonth -= 12;
      state.viewYear += 1;
    }
    state.expandedEventIds.clear();
    if (!state.isDemoMode) {
      applyCachedMonth(state.viewYear, state.viewMonth);
    }
    renderMonthlyCalendar();
    renderAgenda();
    syncMonthData({ silent: true, skipTasks: true, maxCacheAgeMs: 90 * 1000 });
  }

  function jumpToToday() {
    const now = new Date();
    const prevKey = getMonthKey(state.viewYear, state.viewMonth);
    const prevTodayKey = state.todayKey;
    state.todayKey = toDateKey(now);
    state.viewYear = now.getFullYear();
    state.viewMonth = now.getMonth();
    state.selectedDateKey = state.todayKey;
    const nextKey = getMonthKey(state.viewYear, state.viewMonth);
    const crossedMonth = prevKey !== nextKey;
    if (crossedMonth) {
      state.expandedEventIds.clear();
      if (!state.isDemoMode) {
        applyCachedMonth(state.viewYear, state.viewMonth);
      }
      renderMonthlyCalendar();
    } else if (prevTodayKey !== state.todayKey || !selectCalendarDayCell(state.selectedDateKey)) {
      renderMonthlyCalendar();
    }
    renderAgenda();
    syncMonthData({ silent: true, skipTasks: true, maxCacheAgeMs: 90 * 1000 });
  }

  function moveSelectedDateBy(deltaDays) {
    const base = parseDateKey(state.selectedDateKey);
    const next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaDays);
    const nextKey = toDateKey(next);
    const crossedMonth = next.getFullYear() !== state.viewYear || next.getMonth() !== state.viewMonth;

    state.selectedDateKey = nextKey;
    if (crossedMonth) {
      state.viewYear = next.getFullYear();
      state.viewMonth = next.getMonth();
      state.expandedEventIds.clear();
      if (!state.isDemoMode) {
        applyCachedMonth(state.viewYear, state.viewMonth);
      }
      renderMonthlyCalendar();
      renderAgenda();
      syncMonthData({ silent: true, skipTasks: true, maxCacheAgeMs: 90 * 1000 });
    } else {
      if (!selectCalendarDayCell(nextKey)) {
        renderMonthlyCalendar();
      }
      renderAgenda();
    }
  }

  function isTypingInField(target) {
    if (!target) return false;
    const tag = String(target.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
  }

  function handleGlobalKeydown(e) {
    // Ctrl+K / Cmd+K 隨時開啟全域搜尋
    if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) {
      e.preventDefault();
      openSearchModal();
      return;
    }

    if (e.key === 'Escape') {
      if (el.searchModal && !el.searchModal.classList.contains('hidden')) {
        closeSearchModal();
        return;
      }
      if (el.clockPickerModal && !el.clockPickerModal.classList.contains('hidden')) {
        closeClockPicker();
        return;
      }
      if (!el.addModal.classList.contains('hidden')) {
        el.addModal.classList.add('hidden');
        return;
      }
      if (!el.settingsModal.classList.contains('hidden')) {
        closeSettingsModal();
        return;
      }
      const composeModal = document.getElementById('mailComposeModal');
      if (composeModal && !composeModal.classList.contains('hidden')) {
        composeModal.classList.add('hidden');
        return;
      }
      if (el.weatherDetailDrawer && !el.weatherDetailDrawer.classList.contains('hidden')) {
        toggleWeatherDetailDrawer();
      }
      return;
    }

    // 有彈窗開啟、在郵件模式或正在輸入文字時，不攔截日曆快捷鍵
    const appShell = document.getElementById('app');
    if (
      (appShell && appShell.dataset.view === 'mail') ||
      (el.searchModal && !el.searchModal.classList.contains('hidden')) ||
      (el.clockPickerModal && !el.clockPickerModal.classList.contains('hidden')) ||
      !el.addModal.classList.contains('hidden') ||
      !el.settingsModal.classList.contains('hidden') ||
      isTypingInField(e.target) ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    ) {
      return;
    }

    if (e.key === '/') {
      e.preventDefault();
      openSearchModal();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      moveSelectedDateBy(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      moveSelectedDateBy(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveSelectedDateBy(-7);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveSelectedDateBy(7);
    } else if (e.key === 't' || e.key === 'T') {
      e.preventDefault();
      jumpToToday();
    } else if (e.key === 'n' || e.key === 'N') {
      e.preventDefault();
      openAddModal('event');
    } else if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      fetchWeather(true);
      syncMonthData(true);
    } else if (e.key === '[') {
      e.preventDefault();
      navigateMonthBy(-1);
    } else if (e.key === ']') {
      e.preventDefault();
      navigateMonthBy(1);
    }
  }

  /* ========================================================================
     Event Listeners
     ====================================================================== */

  function bindEvents() {
    el.prevMonthBtn.addEventListener('click', () => navigateMonthBy(-1));
    el.nextMonthBtn.addEventListener('click', () => navigateMonthBy(1));
    el.todayBtn.addEventListener('click', jumpToToday);

    // 單一事件委派處理全部月曆日期格點擊與懸停預覽氣泡（取代原本 42 個 closure）
    el.calendarGrid.addEventListener('click', (e) => {
      hideDayHoverPopover();
      const btn = e.target.closest('.day-cell');
      if (!btn || !btn.dataset.date) return;
      const key = btn.dataset.date;
      const isOtherMonth = btn.classList.contains('other-month');
      state.selectedDateKey = key;
      if (isOtherMonth) {
        const cellDate = parseDateKey(key);
        state.viewYear = cellDate.getFullYear();
        state.viewMonth = cellDate.getMonth();
        state.expandedEventIds.clear();
        if (!state.isDemoMode) {
          applyCachedMonth(state.viewYear, state.viewMonth);
        }
        renderMonthlyCalendar();
        renderAgenda();
        syncMonthData({ silent: true });
        return;
      }
      if (!selectCalendarDayCell(key)) {
        renderMonthlyCalendar();
      }
      renderAgenda();
    });

    el.calendarGrid.addEventListener('mouseover', (e) => {
      const btn = e.target.closest('.day-cell');
      if (!btn || !btn.dataset.date) return;
      if (hoverPopoverTimer) clearTimeout(hoverPopoverTimer);
      hoverPopoverTimer = setTimeout(() => showDayHoverPopover(btn), 160);
    });

    el.calendarGrid.addEventListener('mouseleave', hideDayHoverPopover);

    // 全域搜尋彈窗 (#1)
    if (el.openSearchBtn) el.openSearchBtn.addEventListener('click', openSearchModal);
    if (el.closeSearchBtn) el.closeSearchBtn.addEventListener('click', closeSearchModal);
    if (el.searchModal) {
      el.searchModal.addEventListener('click', (e) => {
        if (e.target === el.searchModal) closeSearchModal();
      });
    }
    if (el.globalSearchInput) {
      el.globalSearchInput.addEventListener('input', runLocalSearch);
      el.globalSearchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !state.isDemoMode && el.searchResultsList.children.length === 0) {
          e.preventDefault();
          runRemoteSearch();
        }
      });
    }
    if (el.remoteSearchBtn) el.remoteSearchBtn.addEventListener('click', runRemoteSearch);

    el.refreshBtn.addEventListener('click', async () => {
      el.refreshBtn.classList.add('spinning');
      try {
        fetchWeather(true);
        await syncMonthData(true);
        if (!state.isDemoMode) {
          const billRes = await gasPost({ action: 'syncBills' }).catch(() => null);
          if (billRes && billRes.addedCount > 0) {
            showToast(`同步完成 · 新掃描到 ${billRes.addedCount} 筆帳單已收入 Tasks · Limited`, 3800);
            await syncMonthData({ silent: true });
          }
        }
      } finally {
        el.refreshBtn.classList.remove('spinning');
      }
    });

    if (el.popoutWinBtn) {
      el.popoutWinBtn.addEventListener('click', () => {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'SMARTCAL_OPEN_POPOUT' }, '*');
        }
      });
    }

    if (el.scanBillsBtn) {
      el.scanBillsBtn.addEventListener('click', triggerGmailBillScan);
    }

    // 設定分頁頁籤切換 (#11)
    el.settingsTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        setActiveSettingsTab(btn.dataset.settingsTab);
      });
    });

    // 5 套配色主題與 6 款強調色即時切換 (#14)
    el.themeOptBtns.forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextTheme = VALID_THEMES.includes(btn.dataset.theme) ? btn.dataset.theme : 'light';
        state.settings.theme = nextTheme;
        applyTheme(nextTheme);
        await storageSet(STORAGE_KEY_SETTINGS, state.settings);
      });
    });

    el.accentSwatchBtns.forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextAccent = VALID_ACCENTS.includes(btn.dataset.accent) ? btn.dataset.accent : 'coral';
        state.settings.accentColor = nextAccent;
        applyAccentColor(nextAccent);
        await storageSet(STORAGE_KEY_SETTINGS, state.settings);
      });
    });

    el.scaleOptBtns.forEach((btn) => {
      btn.addEventListener('click', async () => {
        state.settings.displayScale = btn.dataset.scale === 'large' ? 'large' : 'normal';
        applyDisplayScale(state.settings.displayScale);
        await storageSet(STORAGE_KEY_SETTINGS, state.settings);
        showToast(state.settings.displayScale === 'large' ? '整體介面已切換為「放大」' : '整體介面已切換為「標準」');
      });
    });

    const widgetStyleLabels = {
      'glass-dark': '暗色毛玻璃',
      'glass-light': '亮色毛玻璃',
      'solid-dark': '實色深色',
      'solid-light': '實色淺色'
    };

    el.widgetStyleBtns.forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextStyle = btn.dataset.widgetStyle || 'glass-dark';
        state.settings.widgetStyle = nextStyle;
        renderAppearanceSettings();
        await storageSet(STORAGE_KEY_SETTINGS, state.settings);
        showToast(`Android 小工具外觀已切換為「${widgetStyleLabels[nextStyle] || nextStyle}」`);
      });
    });

    // 農曆 / 徽章 / 桌面通知開關即時生效
    if (el.showLunarToggle) {
      el.showLunarToggle.addEventListener('change', async () => {
        state.settings.showLunar = el.showLunarToggle.checked;
        await storageSet(STORAGE_KEY_SETTINGS, state.settings);
        renderMonthlyCalendar();
      });
    }
    if (el.showBadgeToggle) {
      el.showBadgeToggle.addEventListener('change', async () => {
        state.settings.showBadge = el.showBadgeToggle.checked;
        await storageSet(STORAGE_KEY_SETTINGS, state.settings);
      });
    }
    if (el.desktopNotifToggle) {
      el.desktopNotifToggle.addEventListener('change', async () => {
        state.settings.desktopNotifications = el.desktopNotifToggle.checked;
        await storageSet(STORAGE_KEY_SETTINGS, state.settings);
      });
    }

    // 設定備份與還原 (#15)
    if (el.exportSettingsBtn) el.exportSettingsBtn.addEventListener('click', handleExportSettingsBackup);
    if (el.toggleImportBoxBtn) {
      el.toggleImportBoxBtn.addEventListener('click', () => {
        el.importBackupBox.classList.toggle('hidden');
        if (!el.importBackupBox.classList.contains('hidden')) {
          el.importBackupInput.focus();
        }
      });
    }
    if (el.applyImportBackupBtn) el.applyImportBackupBtn.addEventListener('click', handleImportSettingsBackup);

    el.settingsBtn.addEventListener('click', () => openSettingsModal('appearance'));
    el.weatherBar.addEventListener('click', toggleWeatherDetailDrawer);
    if (el.openWeatherSettingsBtn) {
      el.openWeatherSettingsBtn.addEventListener('click', () => {
        if (el.weatherDetailDrawer && !el.weatherDetailDrawer.classList.contains('hidden')) {
          toggleWeatherDetailDrawer();
        }
        openSettingsModal('weather');
      });
    }
    el.openSetupFromBannerBtn.addEventListener('click', () => openSettingsModal('account'));
    if (el.dismissGasUpgradeBtn) {
      el.dismissGasUpgradeBtn.addEventListener('click', () => {
        state.gasUpgradeDismissed = true;
        updateGasUpgradeBanner();
      });
    }

    // 智慧一句話快速新增即時預覽 (#3)
    el.quickTaskInput.addEventListener('input', renderQuickAddPreview);

    // 逾期待辦一鍵全部移至今天 (#5)
    if (el.postponeOverdueBtn) {
      el.postponeOverdueBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        handlePostponeOverdueTasks();
      });
    }

    // Filter pills
    el.filterPills.forEach((pill) => {
      pill.addEventListener('click', () => {
        state.activeFilter = pill.dataset.filter;
        renderAgenda();
      });
    });

    // Quick add task
    el.quickTaskForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const val = el.quickTaskInput.value;
      el.quickTaskInput.value = '';
      await handleQuickAddTask(val);
    });

    // Add / Edit Modal
    el.openAddModalBtn.addEventListener('click', () => openAddModal('event'));
    el.closeAddModalBtn.addEventListener('click', () => el.addModal.classList.add('hidden'));
    el.cancelAddBtn.addEventListener('click', () => el.addModal.classList.add('hidden'));
    el.deleteEventBtn.addEventListener('click', handleDeleteEditingEvent);
    el.addModal.addEventListener('click', (e) => {
      if (e.target === el.addModal) {
        el.addModal.classList.add('hidden');
        return;
      }
      if (!e.target.closest('.cal-dropdown')) {
        el.calSelectMenu.classList.add('hidden');
        el.calSelectBtn.setAttribute('aria-expanded', 'false');
      }
      if (!e.target.closest('.color-dropdown')) {
        el.eventColorMenu.classList.add('hidden');
      }
    });

    // 24-Hour Analog Clock Time Picker
    el.startTimeBtn.addEventListener('click', () => openClockPicker('start'));
    el.endTimeBtn.addEventListener('click', () => openClockPicker('end'));
    el.closeClockPickerBtn.addEventListener('click', closeClockPicker);
    el.clockCancelBtn.addEventListener('click', closeClockPicker);
    el.clockConfirmBtn.addEventListener('click', commitClockPicker);
    el.clockPickerModal.addEventListener('click', (e) => {
      if (e.target === el.clockPickerModal) {
        closeClockPicker();
      }
    });
    el.clockHourChip.addEventListener('click', () => {
      clockState.mode = 'hour';
      renderClockPicker();
    });
    el.clockMinChip.addEventListener('click', () => {
      clockState.mode = 'minute';
      renderClockPicker();
    });
    el.clockQuickBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        clockState.minute = Number(btn.dataset.min) || 0;
        renderClockPicker();
        commitClockPicker();
      });
    });

    el.clockDial.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      clockState.isPointerDown = true;
      clockState.pointerStartX = e.clientX;
      clockState.pointerStartY = e.clientY;
      clockState.didDrag = false;
      if (typeof el.clockDial.setPointerCapture === 'function') {
        try {
          el.clockDial.setPointerCapture(e.pointerId);
        } catch {}
      }
      updateClockFromPointer(e.clientX, e.clientY, clockState.mode === 'minute');
    });

    el.clockDial.addEventListener('pointermove', (e) => {
      if (!clockState.isPointerDown) return;
      e.preventDefault();
      if (!clockState.didDrag && Math.hypot(e.clientX - clockState.pointerStartX, e.clientY - clockState.pointerStartY) > 6) {
        clockState.didDrag = true;
      }
      updateClockFromPointer(e.clientX, e.clientY, !clockState.didDrag && clockState.mode === 'minute');
    });

    const finishClockPointer = (e) => {
      if (!clockState.isPointerDown) return;
      clockState.isPointerDown = false;
      if (e && typeof e.clientX === 'number') {
        updateClockFromPointer(e.clientX, e.clientY, !clockState.didDrag && clockState.mode === 'minute');
      }
      if (clockState.mode === 'hour') {
        // 選完小時自動切到選分鐘，零多餘點擊
        setTimeout(() => {
          if (!el.clockPickerModal.classList.contains('hidden')) {
            clockState.mode = 'minute';
            renderClockPicker();
          }
        }, 140);
      } else {
        // 選完分鐘自動套用關閉
        setTimeout(() => {
          if (!el.clockPickerModal.classList.contains('hidden')) {
            commitClockPicker();
          }
        }, 120);
      }
    };

    el.clockDial.addEventListener('pointerup', finishClockPointer);
    el.clockDial.addEventListener('pointercancel', () => {
      clockState.isPointerDown = false;
    });

    el.calSelectBtn.addEventListener('click', () => {
      const willOpen = el.calSelectMenu.classList.contains('hidden');
      el.calSelectMenu.classList.toggle('hidden', !willOpen);
      el.calSelectBtn.setAttribute('aria-expanded', String(willOpen));
      el.eventColorMenu.classList.add('hidden');
    });

    el.eventColorBtn.addEventListener('click', () => {
      const willOpen = el.eventColorMenu.classList.contains('hidden');
      el.eventColorMenu.classList.toggle('hidden', !willOpen);
      el.calSelectMenu.classList.add('hidden');
      el.calSelectBtn.setAttribute('aria-expanded', 'false');
    });

    el.typeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.addModalType = btn.dataset.type;
        updateAddModalFields();
      });
    });
    el.itemDateInput.addEventListener('change', () => {
      const newStart = el.itemDateInput.value;
      const prevStart = el.itemDateInput.dataset.prevDate || '';
      if (newStart) {
        el.itemEndDateInput.min = newStart;
        el.itemRecurrenceUntilInput.min = newStart;
        if (!el.itemEndDateInput.value || el.itemEndDateInput.value < newStart || el.itemEndDateInput.value === prevStart) {
          el.itemEndDateInput.value = newStart;
        }
        el.itemDateInput.dataset.prevDate = newStart;
      }
    });
    el.itemRecurrenceSelect.addEventListener('change', updateAddModalFields);
    el.itemAllDayInput.addEventListener('change', updateAddModalFields);
    el.addItemForm.addEventListener('submit', handleAddFormSubmit);

    // Settings Modal
    el.closeSettingsBtn.addEventListener('click', closeSettingsModal);
    el.settingsModal.addEventListener('click', (e) => {
      if (e.target === el.settingsModal) closeSettingsModal();
    });
    el.toggleTokenVisBtn.addEventListener('click', () => {
      const isPass = el.gasTokenInput.type === 'password';
      el.gasTokenInput.type = isPass ? 'text' : 'password';
      el.toggleTokenVisBtn.textContent = isPass ? '隱藏' : '顯示';
    });
    el.testConnBtn.addEventListener('click', handleTestConnection);

    // 台灣氣象署 (CWA) / Open-Meteo 天氣來源切換與測試
    el.weatherProviderBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.settings.weatherProvider = btn.dataset.provider === 'cwa' ? 'cwa' : 'open-meteo';
        renderWeatherProviderUI();
      });
    });
    el.toggleCwaKeyVisBtn.addEventListener('click', () => {
      const isPass = el.cwaApiKeyInput.type === 'password';
      el.cwaApiKeyInput.type = isPass ? 'text' : 'password';
      el.toggleCwaKeyVisBtn.textContent = isPass ? '隱藏' : '顯示';
    });
    el.testCwaBtn.addEventListener('click', handleTestCwaConnection);
    el.cwaCitySelect.addEventListener('change', () => {
      state.settings.cwaCity = normalizeCwaCounty(el.cwaCitySelect.value);
    });

    el.manualScanBillsBtn.addEventListener('click', async () => {
      // 先暫存輸入值再執行掃描
      if (el.gasUrlInput.value.trim() && el.gasTokenInput.value.trim()) {
        state.settings.gasUrl = el.gasUrlInput.value.trim();
        state.settings.gasToken = el.gasTokenInput.value.trim();
        state.isDemoMode = false;
        await storageSet(STORAGE_KEY_SETTINGS, state.settings);
      }
      await triggerGmailBillScan();
    });
    el.searchCityBtn.addEventListener('click', handleCitySearch);
    el.citySearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleCitySearch();
      }
    });
    el.useGpsBtn.addEventListener('click', handleUseGps);

    // 點擊日期欄位任意位置（不限右側小月曆圖示）即自動彈出日期選擇器
    document.querySelectorAll('input[type="date"]').forEach((dateInput) => {
      dateInput.addEventListener('click', () => {
        if (typeof dateInput.showPicker === 'function') {
          try {
            dateInput.showPicker();
          } catch {}
        }
      });
    });

    // Holiday Manager controls
    el.showHolidaysToggle.addEventListener('change', async () => {
      state.settings.showHolidays = el.showHolidaysToggle.checked;
      await storageSet(STORAGE_KEY_SETTINGS, state.settings);
      renderCalendarFilterUI();
      renderMonthlyCalendar();
      renderAgenda();
    });

    const handleInlineAddHoliday = async () => {
      const d = el.inlineHolidayDate.value;
      const n = el.inlineHolidayName.value.trim();
      if (!d || !n) {
        showToast('請選擇日期並輸入假日名稱');
        return;
      }
      await addCustomHoliday(d, n);
      el.inlineHolidayName.value = '';
      showToast(`已新增專屬假日「${n}」`);
    };

    el.inlineHolidayAddBtn.addEventListener('click', handleInlineAddHoliday);
    el.inlineHolidayName.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleInlineAddHoliday();
      }
    });

    el.restoreHolidaysBtn.addEventListener('click', restoreAllDefaultHolidays);

    el.settingsForm.addEventListener('submit', handleSettingsSubmit);

    el.resetDemoBtn.addEventListener('click', async () => {
      state.settings.gasUrl = '';
      state.settings.gasToken = '';
      state.isDemoMode = true;
      await storageSet(STORAGE_KEY_SETTINGS, state.settings);
      closeSettingsModal();
      loadDemoData();
      renderAll();
      updateGasUpgradeBanner();
      showToast('已切換回預覽示範資料');
    });

    // 全域鍵盤快捷鍵與背景靜默刷新
    document.addEventListener('keydown', handleGlobalKeydown);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        maybeBackgroundRefresh();
      }
    });
    window.addEventListener('focus', maybeBackgroundRefresh);
  }

  /* ========================================================================
     Date Utilities
     ====================================================================== */

  function toDateKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseDateKey(key) {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function offsetDateKey(baseDate, offsetDays) {
    const d = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + offsetDays);
    return toDateKey(d);
  }

  // 提供給 mail.js 的安全模組橋接介面（共享設定、GAS API、快取儲存、Toast 與新增行程/待辦彈窗）
  window.SmartCalBridge = {
    getSettings: () => ({ ...state.settings }),
    isGasConfigured: () => isConfigured(),
    gasGet: (paramsObj) => gasGet(paramsObj),
    gasPost: (payload) => gasPost(payload),
    storageGet: (key) => storageGet(key),
    storageSet: (key, value) => storageSet(key, value),
    showToast: (msg, opts = false) => showToast(msg, opts),
    openSettings: (tab = 'mail') => openSettingsModal(tab),
    refreshCalendar: () => (isConfigured() ? syncMonthData({ silent: true }) : Promise.resolve()),
    openAddModalWithPrefill: (prefill = {}) => {
      const type = ['event', 'bill', 'task', 'holiday'].includes(prefill.type) ? prefill.type : 'event';
      openAddModal(type);
      if (prefill.title) el.itemTitleInput.value = String(prefill.title);
      if (prefill.date && /^\d{4}-\d{2}-\d{2}$/.test(prefill.date)) {
        el.itemDateInput.value = prefill.date;
        el.itemDateInput.dataset.prevDate = prefill.date;
        el.itemEndDateInput.value = prefill.date;
        el.itemEndDateInput.min = prefill.date;
      }
      if (type === 'event') {
        if (prefill.startTime && /^\d{2}:\d{2}$/.test(prefill.startTime)) {
          el.itemAllDayInput.checked = false;
          setTimeFieldValue('start', prefill.startTime);
          if (prefill.endTime && /^\d{2}:\d{2}$/.test(prefill.endTime)) {
            setTimeFieldValue('end', prefill.endTime);
          } else {
            const [hh, mm] = prefill.startTime.split(':').map(Number);
            const endH = String(Math.min(23, hh + 1)).padStart(2, '0');
            setTimeFieldValue('end', `${endH}:${String(mm).padStart(2, '0')}`);
          }
        } else if (prefill.allDay !== undefined) {
          el.itemAllDayInput.checked = Boolean(prefill.allDay);
        }
      }
      if (prefill.location) el.itemLocationInput.value = String(prefill.location);
      if (prefill.notes) el.itemNotesInput.value = String(prefill.notes);
      updateAddModalFields();
    },
    createSnoozeReminder: async ({ mode = 'event', title, date, startTime = '09:00', endTime = '09:30', notes = '' } = {}) => {
      if (state.isDemoMode) {
        if (mode === 'task') {
          state.tasks.push({
            id: `demo-snooze-${Date.now()}`,
            taskListId: 'demo-list',
            taskListTitle: '我的待辦',
            title,
            notes,
            dueDate: date,
            completed: false
          });
        } else {
          state.events.push({
            id: `demo-snooze-${Date.now()}`,
            calendarId: 'demo-primary',
            calendarName: '主要日曆',
            color: '#2563eb',
            title,
            description: notes,
            location: '',
            isAllDay: false,
            startDate: date,
            endDate: date,
            startTime,
            endTime,
            isBill: false,
            isPaid: false
          });
        }
        renderAll();
        return { ok: true, demo: true };
      }

      if (mode === 'task' && state.tasksEnabled) {
        const listId = (state.taskLists[0] && state.taskLists[0].id) || '@default';
        await gasPost({
          action: 'createTask',
          taskListId: listId,
          title,
          dueDate: date,
          notes
        });
      } else {
        await gasPost({
          action: 'createEvent',
          title,
          date,
          endDate: date,
          isAllDay: false,
          startTime,
          endTime,
          description: notes,
          location: '',
          reminderMinutes: '0',
          calendarId: state.settings.lastCalendarId || ''
        });
      }
      await syncMonthData({ silent: true });
      return { ok: true };
    }
  };

  // 延遲載入 mail.js（首屏日曆免解析 109KB 郵件腳本，點「郵件」或瀏覽器空閒時自動載入）
  let mailScriptPromise = null;
  function ensureMailModule() {
    if (window.SmartCalMail) {
      return Promise.resolve(window.SmartCalMail.ready ? window.SmartCalMail.ready().then(() => window.SmartCalMail) : window.SmartCalMail);
    }
    if (mailScriptPromise) return mailScriptPromise;
    mailScriptPromise = new Promise((resolve) => {
      const src = (document.body && document.body.dataset.mailSrc) || 'mail.js';
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.onload = () => {
        if (window.SmartCalMail && typeof window.SmartCalMail.ready === 'function') {
          window.SmartCalMail.ready().then(() => resolve(window.SmartCalMail));
        } else {
          resolve(window.SmartCalMail || null);
        }
      };
      script.onerror = () => {
        mailScriptPromise = null;
        resolve(null);
      };
      document.body.appendChild(script);
    });
    return mailScriptPromise;
  }

  function setupPerformanceBoot() {
    // 1. 在線上部署環境（GitHub Pages / localhost）註冊輕量 Service Worker，達成 0ms 本機秒開
    if (
      'serviceWorker' in navigator &&
      (location.protocol === 'https:' || location.hostname === '127.0.0.1' || location.hostname === 'localhost')
    ) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }

    // 2. 在 mail.js 尚未載入前，若使用者立刻點「郵件」或按 Alt+2，即時按需載入並無縫切換
    const mailTabBtn = document.getElementById('viewTabMail');
    if (mailTabBtn) {
      mailTabBtn.addEventListener('click', () => {
        if (!window.SmartCalMail) {
          ensureMailModule().then((m) => m && m.setView && m.setView('mail'));
        }
      });
    }
    document.addEventListener('keydown', (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.key === '2' && !window.SmartCalMail) {
        e.preventDefault();
        ensureMailModule().then((m) => m && m.setView && m.setView('mail'));
      }
    });

    // 3. 若網址指定 ?view=mail 立刻載入，否則等日曆首屏完成後在空閒時間預載
    const params = new URLSearchParams(window.location.search);
    if (params.get('view') === 'mail') {
      ensureMailModule();
    } else if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(() => ensureMailModule(), { timeout: 1400 });
    } else {
      setTimeout(() => ensureMailModule(), 700);
    }
  }

  // Boot
  document.addEventListener('DOMContentLoaded', () => {
    init();
    setupPerformanceBoot();
  });
})();
