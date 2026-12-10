/* ==========================================================================
   Smart Calendar 側邊月曆 — Side Panel Controller
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY_SETTINGS = 'smartcal_settings_v1';
  const STORAGE_KEY_CACHE = 'smartcal_cache_v1';

  const DEFAULT_SETTINGS = {
    gasUrl: '',
    gasToken: '',
    weatherCity: '台北',
    weatherLat: 25.033,
    weatherLon: 121.5654,
    weekStartsOn: 0, // 0 = Sunday, 1 = Monday
    theme: 'light',
    showHolidays: true,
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

  const state = {
    settings: { ...DEFAULT_SETTINGS },
    todayKey: toDateKey(new Date()),
    viewYear: new Date().getFullYear(),
    viewMonth: new Date().getMonth(), // 0-indexed
    selectedDateKey: toDateKey(new Date()),
    activeFilter: 'all', // all | bills | events | tasks
    addModalType: 'event', // event | bill | task | holiday
    editingEvent: null,
    selectedCreateCalId: '',
    selectedCreateColorId: '', // '' = follow calendar color
    calendars: [],
    events: [],
    tasks: [],
    taskLists: [],
    tasksEnabled: true,
    weather: null, // { current, dailyByDate }
    isDemoMode: true,
    isLoading: false,
    lastSyncAt: null,
    expandedEventIds: new Set()
  };

  // DOM References
  const el = {
    monthTitle: document.getElementById('monthTitle'),
    prevMonthBtn: document.getElementById('prevMonthBtn'),
    todayBtn: document.getElementById('todayBtn'),
    nextMonthBtn: document.getElementById('nextMonthBtn'),
    openGoogleCalBtn: document.getElementById('openGoogleCalBtn'),
    scanBillsBtn: document.getElementById('scanBillsBtn'),
    refreshBtn: document.getElementById('refreshBtn'),
    themeBtn: document.getElementById('themeBtn'),
    themeIconSun: document.getElementById('themeIconSun'),
    themeIconMoon: document.getElementById('themeIconMoon'),
    settingsBtn: document.getElementById('settingsBtn'),

    weatherBar: document.getElementById('weatherBar'),
    weatherIcon: document.getElementById('weatherIcon'),
    weatherTemp: document.getElementById('weatherTemp'),
    weatherDesc: document.getElementById('weatherDesc'),
    weatherRange: document.getElementById('weatherRange'),
    weatherRain: document.getElementById('weatherRain'),
    weatherCity: document.getElementById('weatherCity'),

    demoBanner: document.getElementById('demoBanner'),
    openSetupFromBannerBtn: document.getElementById('openSetupFromBannerBtn'),

    weekdayRow: document.getElementById('weekdayRow'),
    calendarGrid: document.getElementById('calendarGrid'),
    toggleCalFilterBtn: document.getElementById('toggleCalFilterBtn'),
    calendarFilterDrawer: document.getElementById('calendarFilterDrawer'),
    syncStatusText: document.getElementById('syncStatusText'),

    selectedDateTitle: document.getElementById('selectedDateTitle'),
    selectedDateBadge: document.getElementById('selectedDateBadge'),
    selectedDayForecast: document.getElementById('selectedDayForecast'),
    openAddModalBtn: document.getElementById('openAddModalBtn'),

    filterPills: Array.from(document.querySelectorAll('.filter-pill')),
    countAll: document.getElementById('countAll'),
    countBills: document.getElementById('countBills'),
    countEvents: document.getElementById('countEvents'),
    countTasks: document.getElementById('countTasks'),

    holidaysGroup: document.getElementById('holidaysGroup'),
    holidaysList: document.getElementById('holidaysList'),
    billsGroup: document.getElementById('billsGroup'),
    billsList: document.getElementById('billsList'),
    eventsGroup: document.getElementById('eventsGroup'),
    eventsList: document.getElementById('eventsList'),
    tasksGroup: document.getElementById('tasksGroup'),
    tasksList: document.getElementById('tasksList'),
    emptyDayState: document.getElementById('emptyDayState'),

    quickTaskForm: document.getElementById('quickTaskForm'),
    quickTaskInput: document.getElementById('quickTaskInput'),

    backlogDetails: document.getElementById('backlogDetails'),
    backlogCount: document.getElementById('backlogCount'),
    backlogTasksList: document.getElementById('backlogTasksList'),

    toast: document.getElementById('toast'),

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
    itemDateInput: document.getElementById('itemDateInput'),
    allDayField: document.getElementById('allDayField'),
    itemAllDayInput: document.getElementById('itemAllDayInput'),
    timeFields: document.getElementById('timeFields'),
    itemStartTimeInput: document.getElementById('itemStartTimeInput'),
    itemEndTimeInput: document.getElementById('itemEndTimeInput'),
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
    closeSettingsBtn: document.getElementById('closeSettingsBtn'),
    settingsForm: document.getElementById('settingsForm'),
    gasUrlInput: document.getElementById('gasUrlInput'),
    gasTokenInput: document.getElementById('gasTokenInput'),
    toggleTokenVisBtn: document.getElementById('toggleTokenVisBtn'),
    testConnBtn: document.getElementById('testConnBtn'),
    manualScanBillsBtn: document.getElementById('manualScanBillsBtn'),
    connFeedback: document.getElementById('connFeedback'),
    citySearchInput: document.getElementById('citySearchInput'),
    searchCityBtn: document.getElementById('searchCityBtn'),
    cityResults: document.getElementById('cityResults'),
    useGpsBtn: document.getElementById('useGpsBtn'),
    currentWeatherLocLabel: document.getElementById('currentWeatherLocLabel'),
    settingsCalendarList: document.getElementById('settingsCalendarList'),
    showHolidaysToggle: document.getElementById('showHolidaysToggle'),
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
     Initialization
     ====================================================================== */

  async function init() {
    const saved = await storageGet(STORAGE_KEY_SETTINGS);
    if (saved && typeof saved === 'object') {
      state.settings = { ...DEFAULT_SETTINGS, ...saved };
    }
    state.isDemoMode = !isConfigured();

    applyTheme(state.settings.theme);
    bindEvents();
    renderAll();

    // Load cached data first for instant perceived speed
    if (!state.isDemoMode) {
      const cached = await storageGet(STORAGE_KEY_CACHE);
      if (cached && Array.isArray(cached.events)) {
        state.calendars = cached.calendars || [];
        state.events = normalizeBirthdayEvents(cached.events, state.calendars);
        state.tasks = cached.tasks || [];
        state.taskLists = cached.taskLists || [];
        state.lastSyncAt = cached.lastSyncAt || null;
        renderAll();
      }
      syncMonthData();
    } else {
      loadDemoData();
      renderAll();
    }

    fetchWeather();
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
        description: '確認下季 Roadmap 與側邊欄交互規格。',
        location: 'Google Meet',
        isAllDay: false,
        startDate: d0,
        endDate: d0,
        startTime: '10:00',
        endTime: '11:00',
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
        title: '週末咖啡廳閱讀 & 整理筆記',
        description: '',
        location: '民生社區',
        isAllDay: false,
        startDate: d4,
        endDate: d4,
        startTime: '14:00',
        endTime: '16:30',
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

  async function syncMonthData(showSuccessToast = false) {
    if (state.isDemoMode) {
      renderAll();
      if (showSuccessToast) showToast('目前為示範模式，請在設定中連結 GAS');
      return;
    }

    state.isLoading = true;
    el.refreshBtn.classList.add('spinning');
    el.syncStatusText.textContent = '同步中…';

    try {
      const range = getVisibleRangeForMonth(state.viewYear, state.viewMonth);
      const data = await gasGet({
        action: 'getMonthData',
        start: range.start,
        end: range.end
      });

      if (Array.isArray(data.calendars)) {
        state.calendars = data.calendars;
      }
      state.events = normalizeBirthdayEvents(data.events || [], state.calendars);
      state.tasks = data.tasks || [];
      state.taskLists = data.taskLists || [];
      state.tasksEnabled = data.tasksEnabled !== false;
      state.lastSyncAt = new Date().toISOString();

      await storageSet(STORAGE_KEY_CACHE, {
        calendars: state.calendars,
        events: state.events,
        tasks: state.tasks,
        taskLists: state.taskLists,
        lastSyncAt: state.lastSyncAt
      });

      renderAll();
      if (!state.tasksEnabled && data.tasksError) {
        showToast(data.tasksError, 4500);
      } else if (showSuccessToast) {
        showToast('已同步最新行事曆與 Tasks');
      }
    } catch (err) {
      console.error('Sync failed:', err);
      el.syncStatusText.textContent = '同步失敗';
      showToast('同步失敗：' + err.message, 4000);
    } finally {
      state.isLoading = false;
      el.refreshBtn.classList.remove('spinning');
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
     Weather API (Open-Meteo — Free, No API Key Required)
     ====================================================================== */

  async function fetchWeather() {
    const { weatherLat, weatherLon, weatherCity } = state.settings;
    el.weatherCity.textContent = weatherCity || '台北';

    try {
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
        currentTemp: Math.round(data.current.temperature_2m),
        currentCode: data.current.weather_code,
        dailyByDate
      };

      renderWeather();
      renderSelectedDayForecast();
    } catch (err) {
      console.warn('Weather fetch error:', err);
      el.weatherDesc.textContent = '無法取得天氣';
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
    el.weatherCity.textContent = state.settings.weatherCity || '台北';
    if (!state.weather) return;

    const info = decodeWmoWeather(state.weather.currentCode);
    const todayForecast = state.weather.dailyByDate[state.todayKey];

    el.weatherIcon.textContent = info.icon;
    el.weatherTemp.textContent = `${state.weather.currentTemp}°`;
    el.weatherDesc.textContent = info.label;

    if (todayForecast) {
      el.weatherRange.textContent = `${todayForecast.max}° / ${todayForecast.min}°`;
      el.weatherRain.textContent =
        todayForecast.rain !== null && todayForecast.rain !== undefined
          ? `💧 ${todayForecast.rain}%`
          : '';
    }
  }

  function renderSelectedDayForecast() {
    if (!state.weather || !state.weather.dailyByDate[state.selectedDateKey]) {
      el.selectedDayForecast.classList.add('hidden');
      return;
    }
    const f = state.weather.dailyByDate[state.selectedDateKey];
    const info = decodeWmoWeather(f.code);
    const rainText = f.rain !== null && f.rain !== undefined ? ` · 💧${f.rain}%` : '';
    el.selectedDayForecast.textContent = `${info.icon} ${f.min}°–${f.max}°${rainText}`;
    el.selectedDayForecast.classList.remove('hidden');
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
      return;
    }
    if (!state.lastSyncAt) {
      el.syncStatusText.textContent = '準備同步';
      return;
    }
    const dt = new Date(state.lastSyncAt);
    const hh = String(dt.getHours()).padStart(2, '0');
    const mm = String(dt.getMinutes()).padStart(2, '0');
    el.syncStatusText.textContent = `已同步 ${hh}:${mm}`;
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

  function renderCalendarFilterUI() {
    const cals = getAvailableCalendars();

    // 1. 月曆下方快速篩選抽屜
    if (el.calendarFilterDrawer) {
      el.calendarFilterDrawer.innerHTML = '';
      if (cals.length === 0) {
        const msg = document.createElement('span');
        msg.className = 'helper-inline';
        msg.textContent = '同步 Google 行事曆後即可在此勾選顯示的日曆';
        el.calendarFilterDrawer.appendChild(msg);
      } else {
        cals.forEach((cal) => {
          const hidden = isCalendarHidden(cal.id, cal.name);
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'cal-chip' + (hidden ? ' is-hidden-cal' : '');
          chip.title = hidden ? `點擊顯示「${cal.name}」` : `點擊隱藏「${cal.name}」`;

          const sw = document.createElement('span');
          sw.className = 'cal-chip-swatch';
          sw.style.backgroundColor = cal.color;

          const lbl = document.createElement('span');
          lbl.textContent = cal.name;

          chip.appendChild(sw);
          chip.appendChild(lbl);
          chip.addEventListener('click', () => toggleCalendarVisibility(cal));
          el.calendarFilterDrawer.appendChild(chip);
        });
      }
    }

    // 更新按鈕上顯示的隱藏數量提示
    if (el.toggleCalFilterBtn) {
      const hiddenCount = cals.filter((c) => isCalendarHidden(c.id, c.name)).length;
      const isOpen = el.calendarFilterDrawer && !el.calendarFilterDrawer.classList.contains('hidden');
      const arrow = isOpen ? '▴' : '▾';
      el.toggleCalFilterBtn.textContent = hiddenCount > 0
        ? `日曆 (${cals.length - hiddenCount}/${cals.length}) ${arrow}`
        : `日曆 ${arrow}`;
      el.toggleCalFilterBtn.classList.toggle('active', isOpen || hiddenCount > 0);
    }

    // 2. 設定抽屜內的勾選清單（附每本日曆的顏色自訂圓點）
    if (el.settingsCalendarList) {
      el.settingsCalendarList.innerHTML = '';
      if (cals.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'helper-text';
        empty.style.padding = '4px 6px';
        empty.textContent = '完成同步後，這裡會列出你的所有 Google 日曆供勾選。';
        el.settingsCalendarList.appendChild(empty);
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
          el.settingsCalendarList.appendChild(row);
        });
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
    const deletedSet = new Set(state.settings.deletedHolidayIds || []);
    const defaults = DEFAULT_TW_HOLIDAYS.filter((h) => !deletedSet.has(h.id));
    const customs = Array.isArray(state.settings.customHolidays) ? state.settings.customHolidays : [];
    return [...defaults, ...customs].sort((a, b) => a.date.localeCompare(b.date));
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

  function renderMonthlyCalendar() {
    el.monthTitle.textContent = `${state.viewYear}年 ${state.viewMonth + 1}月`;

    const weekStart = Number(state.settings.weekStartsOn) || 0;
    const labels = weekStart === 1 ? WEEKDAYS_MON : WEEKDAYS_SUN;
    el.weekdayRow.innerHTML = '';
    labels.forEach((lbl) => {
      const div = document.createElement('div');
      div.className = 'weekday-cell' + (lbl === '日' || lbl === '六' ? ' is-weekend' : '');
      div.textContent = lbl;
      el.weekdayRow.appendChild(div);
    });

    // Build lookup map of dateKey -> { colors: string[], hasTask: boolean, holidays: Holiday[] }
    const dayMarkers = computeMonthMarkers();

    const firstDayOfMonth = new Date(state.viewYear, state.viewMonth, 1);
    const firstWeekday = firstDayOfMonth.getDay();
    const leadingDays = (firstWeekday - weekStart + 7) % 7;

    const daysInMonth = new Date(state.viewYear, state.viewMonth + 1, 0).getDate();
    const totalCells = leadingDays + daysInMonth > 35 ? 42 : 35;

    const gridStart = new Date(state.viewYear, state.viewMonth, 1 - leadingDays);
    el.calendarGrid.innerHTML = '';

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
      btn.className = 'day-cell';
      if (!isCurrentMonth) btn.classList.add('other-month');
      if (hasHoliday) btn.classList.add('is-holiday');
      if (isToday) btn.classList.add('is-today');
      if (isSelected) btn.classList.add('is-selected');
      btn.dataset.date = key;
      btn.setAttribute('aria-label', hasHoliday ? `${key} ${markers.holidays[0].name}` : key);
      if (hasHoliday) {
        btn.title = markers.holidays.map((h) => h.name).join('、');
      }

      const numSpan = document.createElement('span');
      numSpan.className = 'day-number';
      numSpan.textContent = String(cellDate.getDate());
      btn.appendChild(numSpan);

      const dotsWrap = document.createElement('span');
      dotsWrap.className = 'day-dots';

      // 上方圓點直接使用與下方詳細行程完全一致的 Google 日曆原色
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

      btn.addEventListener('click', () => {
        state.selectedDateKey = key;
        if (!isCurrentMonth) {
          state.viewYear = cellDate.getFullYear();
          state.viewMonth = cellDate.getMonth();
          syncMonthData();
        }
        renderMonthlyCalendar();
        renderAgenda();
      });

      el.calendarGrid.appendChild(btn);
    }
  }

  function computeMonthMarkers() {
    const map = {};
    const ensure = (k) => {
      if (!map[k]) map[k] = { colors: [], hasTask: false, holidays: [] };
      return map[k];
    };

    getVisibleEvents().forEach((ev) => {
      const start = parseDateKey(ev.startDate);
      const end = parseDateKey(ev.endDate || ev.startDate);
      const evColor = ev.color || (ev.isBill ? '#dc2626' : '#2563eb');
      // Cap multi-day expansion at 45 days for safety
      for (let d = new Date(start), step = 0; d <= end && step < 45; d.setDate(d.getDate() + 1), step++) {
        const m = ensure(toDateKey(d));
        if (!m.colors.includes(evColor)) {
          m.colors.push(evColor);
        }
      }
    });

    state.tasks.forEach((t) => {
      if (t.dueDate) {
        ensure(t.dueDate).hasTask = true;
      }
    });

    getActiveHolidays().forEach((h) => {
      ensure(h.date).holidays.push(h);
    });

    return map;
  }

  function renderAgenda() {
    const selectedDt = parseDateKey(state.selectedDateKey);
    const weekdayName = WEEKDAYS_SUN[selectedDt.getDay()];
    el.selectedDateTitle.textContent = `${selectedDt.getMonth() + 1}月 ${selectedDt.getDate()}日 週${weekdayName}`;

    if (el.openGoogleCalBtn) {
      el.openGoogleCalBtn.href = `https://calendar.google.com/calendar/u/0/r/day/${selectedDt.getFullYear()}/${selectedDt.getMonth() + 1}/${selectedDt.getDate()}`;
      el.openGoogleCalBtn.title = `在 Google 日曆開啟 ${selectedDt.getMonth() + 1}/${selectedDt.getDate()}`;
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

    renderSelectedDayForecast();

    const dayHolidays = getHolidaysForDate(state.selectedDateKey);

    // Filter visible items belonging to selectedDateKey
    const dayBills = [];
    const dayEvents = [];
    getVisibleEvents().forEach((ev) => {
      const startKey = ev.startDate;
      const endKey = ev.endDate || ev.startDate;
      if (state.selectedDateKey >= startKey && state.selectedDateKey <= endKey) {
        if (ev.isBill) dayBills.push(ev);
        else dayEvents.push(ev);
      }
    });

    const dayTasks = state.tasks
      .filter((t) => t.dueDate === state.selectedDateKey)
      .sort((a, b) => Number(a.completed) - Number(b.completed));

    // Update filter counts
    el.countAll.textContent = String(dayBills.length + dayEvents.length + dayTasks.length);
    el.countBills.textContent = String(dayBills.length);
    el.countEvents.textContent = String(dayEvents.length);
    el.countTasks.textContent = String(dayTasks.length);

    el.filterPills.forEach((pill) => {
      const active = pill.dataset.filter === state.activeFilter;
      pill.classList.toggle('active', active);
      pill.setAttribute('aria-selected', String(active));
    });

    const showHolidays = state.activeFilter === 'all' && dayHolidays.length > 0;
    const showBills = (state.activeFilter === 'all' || state.activeFilter === 'bills') && dayBills.length > 0;
    const showEvents = (state.activeFilter === 'all' || state.activeFilter === 'events') && dayEvents.length > 0;
    const showTasks = (state.activeFilter === 'all' || state.activeFilter === 'tasks') && dayTasks.length > 0;

    el.holidaysGroup.classList.toggle('hidden', !showHolidays);
    el.billsGroup.classList.toggle('hidden', !showBills);
    el.eventsGroup.classList.toggle('hidden', !showEvents);
    el.tasksGroup.classList.toggle('hidden', !showTasks);

    renderHolidaysList(dayHolidays);
    renderBillsList(dayBills);
    renderEventsList(dayEvents);
    renderTasksList(dayTasks, el.tasksList);

    const anyShown = showHolidays || showBills || showEvents || showTasks;
    el.emptyDayState.classList.toggle('hidden', anyShown);

    // Render backlog (undated or overdue incomplete tasks not already shown today)
    const backlogTasks = state.tasks.filter((t) => {
      if (t.completed) return false;
      if (t.dueDate === state.selectedDateKey) return false;
      return !t.dueDate || t.dueDate < state.todayKey;
    });

    el.backlogDetails.classList.toggle('hidden', backlogTasks.length === 0);
    el.backlogCount.textContent = String(backlogTasks.length);
    renderTasksList(backlogTasks, el.backlogTasksList, true);
  }

  function renderHolidaysList(holidays) {
    el.holidaysList.innerHTML = '';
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
      el.holidaysList.appendChild(card);
    });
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

  function createEditEventButton(ev) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'event-edit-btn';
    btn.title = '編輯或刪除此行程（同步回 Google 日曆）';
    btn.setAttribute('aria-label', '編輯行程');
    btn.innerHTML =
      '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
      '<path d="M11.3 2.7a1.6 1.6 0 0 1 2.2 2.2L5.7 12.7l-3 .8.8-3 7.8-7.8Z"/></svg>';
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      openEditEventModal(ev);
    });
    return btn;
  }

  function renderBillsList(bills) {
    el.billsList.innerHTML = '';
    bills.forEach((ev) => {
      const card = document.createElement('article');
      card.className = 'agenda-card bill-card';

      const cleanTitle = ev.title.replace(/^💳\s*/, '').replace(/^\[繳費\]\s*/, '');
      const top = document.createElement('div');
      top.className = 'card-top';

      const content = document.createElement('div');
      content.className = 'card-content';

      const titleEl = document.createElement('div');
      titleEl.className = 'card-title';
      titleEl.textContent = cleanTitle;

      const meta = document.createElement('div');
      meta.className = 'card-meta';

      const badge = document.createElement('span');
      badge.className = 'bill-badge';
      badge.textContent = '繳費截止';
      meta.appendChild(badge);

      if (ev.calendarName) {
        const calSpan = document.createElement('span');
        calSpan.textContent = ev.calendarName;
        meta.appendChild(calSpan);
      }

      content.appendChild(titleEl);
      content.appendChild(meta);
      top.appendChild(content);

      if (ev.billAmount) {
        const amt = document.createElement('div');
        amt.className = 'bill-amount';
        amt.textContent = `NT$${ev.billAmount}`;
        top.appendChild(amt);
      }

      if (isEventEditable(ev)) {
        top.appendChild(createEditEventButton(ev));
      }

      card.appendChild(top);

      if (ev.gmailUrl) {
        const link = document.createElement('a');
        link.className = 'gmail-link';
        link.href = ev.gmailUrl;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        link.textContent = '開啟 Gmail 帳單原信 ↗';
        card.appendChild(link);
      }

      if (ev.description) {
        const cleanDesc = ev.description.replace(/\[bill-msg-id:[^\]]+\]/g, '').trim();
        if (cleanDesc) {
          const isExpanded = state.expandedEventIds.has(ev.id);
          const descEl = document.createElement('div');
          descEl.className = 'card-desc' + (isExpanded ? '' : ' hidden');
          descEl.textContent = cleanDesc;
          card.appendChild(descEl);

          card.style.cursor = 'pointer';
          card.addEventListener('click', (e) => {
            if (e.target.closest('a') || e.target.closest('button')) return;
            if (state.expandedEventIds.has(ev.id)) {
              state.expandedEventIds.delete(ev.id);
            } else {
              state.expandedEventIds.add(ev.id);
            }
            descEl.classList.toggle('hidden');
          });
        }
      }

      el.billsList.appendChild(card);
    });
  }

  function renderEventsList(events) {
    el.eventsList.innerHTML = '';
    events.forEach((ev) => {
      const card = document.createElement('article');
      card.className = 'agenda-card';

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
          const loc = document.createElement('span');
          loc.textContent = `📍 ${ev.location}`;
          meta.appendChild(loc);
        }
        if (ev.calendarName) {
          const cal = document.createElement('span');
          cal.textContent = ev.calendarName;
          meta.appendChild(cal);
        }
        content.appendChild(meta);
      }

      main.appendChild(timeCol);
      main.appendChild(dot);
      main.appendChild(content);

      if (isEventEditable(ev)) {
        main.appendChild(createEditEventButton(ev));
      }

      card.appendChild(main);

      if (ev.description && ev.description.trim()) {
        const isExpanded = state.expandedEventIds.has(ev.id);
        const descEl = document.createElement('div');
        descEl.className = 'card-desc' + (isExpanded ? '' : ' hidden');
        descEl.textContent = ev.description.trim();
        card.appendChild(descEl);

        card.style.cursor = 'pointer';
        card.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          if (state.expandedEventIds.has(ev.id)) {
            state.expandedEventIds.delete(ev.id);
          } else {
            state.expandedEventIds.add(ev.id);
          }
          descEl.classList.toggle('hidden');
        });
      }

      el.eventsList.appendChild(card);
    });
  }

  function renderTasksList(tasks, container, showDueTag = false) {
    container.innerHTML = '';
    tasks.forEach((task) => {
      const card = document.createElement('article');
      card.className = 'agenda-card task-card' + (task.completed ? ' completed' : '');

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
      if (task.notes) {
        const notesSpan = document.createElement('span');
        notesSpan.textContent = task.notes;
        meta.appendChild(notesSpan);
      }
      if (meta.childNodes.length > 0) {
        content.appendChild(meta);
      }

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'task-delete-btn';
      delBtn.title = '刪除此 Task';
      delBtn.textContent = '✕';
      delBtn.addEventListener('click', () => handleDeleteTask(task));

      card.appendChild(checkBtn);
      card.appendChild(content);
      card.appendChild(delBtn);
      container.appendChild(card);
    });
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

  async function handleQuickAddTask(title) {
    const clean = title.trim();
    if (!clean) return;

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
     Add Modal & Settings Modal
     ====================================================================== */

  function openAddModal(defaultType = 'event') {
    state.editingEvent = null;
    state.addModalType = defaultType;
    el.addModalTitle.textContent = '新增項目';
    el.addTypeSwitcher.classList.remove('hidden');
    el.deleteEventBtn.classList.add('hidden');
    resetDeleteConfirmBtn();
    el.submitAddBtn.textContent = '儲存';

    el.itemTitleInput.value = '';
    el.itemDateInput.value = state.selectedDateKey;
    el.itemAllDayInput.checked = defaultType === 'bill';
    el.itemStartTimeInput.value = '09:00';
    el.itemEndTimeInput.value = '10:00';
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
    state.addModalType = ev.isBill ? 'bill' : 'event';
    el.addModalTitle.textContent = ev.isBill ? '編輯繳費提醒' : '編輯行程';
    el.addTypeSwitcher.classList.add('hidden');
    el.deleteEventBtn.classList.remove('hidden');
    resetDeleteConfirmBtn();
    el.submitAddBtn.textContent = '更新至 Google';

    el.itemTitleInput.value = ev.isBill
      ? ev.title.replace(/^💳\s*/, '').replace(/^\[繳費\]\s*/, '')
      : ev.title;
    el.itemDateInput.value = ev.startDate || state.selectedDateKey;
    el.itemAllDayInput.checked = Boolean(ev.isAllDay);
    el.itemStartTimeInput.value = ev.startTime || '09:00';
    el.itemEndTimeInput.value = ev.endTime || '10:00';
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

  let deleteConfirmTimer = null;
  function resetDeleteConfirmBtn() {
    if (deleteConfirmTimer) {
      clearTimeout(deleteConfirmTimer);
      deleteConfirmTimer = null;
    }
    if (el.deleteEventBtn) {
      el.deleteEventBtn.dataset.armed = 'false';
      el.deleteEventBtn.textContent = '刪除行程';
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

    el.allDayField.classList.toggle('hidden', isTask || isBill || isHoliday);
    el.timeFields.classList.toggle('hidden', isTask || isBill || isHoliday || el.itemAllDayInput.checked);
    el.locationField.classList.toggle('hidden', isTask || isBill || isHoliday);
    el.calendarPickerField.classList.toggle('hidden', isTask || isHoliday);
    el.taskListField.classList.toggle('hidden', !isTask);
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
      } else {
        const isBill = t === 'bill';
        const isAllDay = isBill || el.itemAllDayInput.checked;
        const startTime = isAllDay ? null : el.itemStartTimeInput.value;
        const endTime = isAllDay ? null : el.itemEndTimeInput.value;
        const location = isBill ? '' : el.itemLocationInput.value.trim();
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
                endDate: date,
                startTime,
                endTime,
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
              isAllDay,
              startTime,
              endTime,
              location,
              description: notes,
              isBill,
              calendarId: targetCal.id || '',
              colorId: state.selectedCreateColorId || ''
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
              endDate: date,
              startTime,
              endTime,
              isBill,
              billAmount: amtMatch ? amtMatch[1] : null,
              gmailUrl: null
            });
          } else {
            await gasPost({
              action: 'createEvent',
              title,
              date,
              isAllDay,
              startTime,
              endTime,
              location,
              description: notes,
              isBill,
              calendarId: targetCal.id || '',
              colorId: state.selectedCreateColorId || ''
            });
            await syncMonthData();
          }
          showToast(isBill ? `已新增繳費提醒至「${targetCal.name}」` : `已新增行程至「${targetCal.name}」`);
        }
      }

      state.editingEvent = null;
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
    if (!orig) return;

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

  function openSettingsModal() {
    el.gasUrlInput.value = state.settings.gasUrl || '';
    el.gasTokenInput.value = state.settings.gasToken || '';
    el.weekStartSelect.value = String(state.settings.weekStartsOn || 0);
    el.showHolidaysToggle.checked = state.settings.showHolidays !== false;
    el.inlineHolidayDate.value = state.selectedDateKey;
    el.inlineHolidayName.value = '';
    el.citySearchInput.value = '';
    el.cityResults.innerHTML = '';
    el.cityResults.classList.add('hidden');
    el.connFeedback.textContent = '';
    el.connFeedback.className = 'helper-text';
    updateWeatherLocLabel();
    renderCalendarFilterUI();
    renderHolidayManager();
    el.settingsModal.classList.remove('hidden');
  }

  function renderHolidayManager() {
    if (!el.holidayManagerList) return;

    const deletedSet = new Set(state.settings.deletedHolidayIds || []);
    const activeDefaults = DEFAULT_TW_HOLIDAYS.filter((h) => !deletedSet.has(h.id));
    const customs = Array.isArray(state.settings.customHolidays) ? state.settings.customHolidays : [];
    const activeAll = [...activeDefaults, ...customs].sort((a, b) => a.date.localeCompare(b.date));

    // 將目前月份之後的假日排在最上方方便檢視，過期假日排在後面
    const currentMonthStart = state.todayKey.slice(0, 7) + '-01';
    const upcoming = activeAll.filter((h) => h.date >= currentMonthStart);
    const past = activeAll.filter((h) => h.date < currentMonthStart);
    const orderedActive = [...upcoming, ...past];

    el.holidayManagerList.innerHTML = '';

    if (orderedActive.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'helper-text';
      empty.style.padding = '6px';
      empty.textContent = '目前沒有任何專屬假期，可在上方新增或點「還原全部預設」。';
      el.holidayManagerList.appendChild(empty);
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
        el.holidayManagerList.appendChild(row);
      });
    }

    // 已取消的預設國定假日（摺疊收納，隨時可還原）
    const removedDefaults = DEFAULT_TW_HOLIDAYS.filter((h) => deletedSet.has(h.id));
    if (el.deletedHolidaysDetails && el.deletedHolidaysList && el.deletedHolidaysCount) {
      el.deletedHolidaysDetails.classList.toggle('hidden', removedDefaults.length === 0);
      el.deletedHolidaysCount.textContent = String(removedDefaults.length);
      el.deletedHolidaysList.innerHTML = '';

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
        el.deletedHolidaysList.appendChild(row);
      });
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
      el.connFeedback.textContent = `✅ 連線成功！時區：${data.timeZone}（${taskMsg}）`;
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
          fetchWeather();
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
        fetchWeather();
        showToast('已更新為目前位置天氣');
      },
      () => {
        showToast('無法取得位置權限，請改用城市搜尋', 3000);
      },
      { timeout: 8000 }
    );
  }

  async function handleSettingsSubmit(e) {
    e.preventDefault();
    state.settings.gasUrl = el.gasUrlInput.value.trim();
    state.settings.gasToken = el.gasTokenInput.value.trim();
    state.settings.weekStartsOn = Number(el.weekStartSelect.value) || 0;
    state.settings.showHolidays = el.showHolidaysToggle.checked;
    state.isDemoMode = !isConfigured();

    await storageSet(STORAGE_KEY_SETTINGS, state.settings);
    el.settingsModal.classList.add('hidden');

    if (state.isDemoMode) {
      loadDemoData();
      renderAll();
      showToast('設定已儲存（示範模式）');
    } else {
      showToast('設定已儲存，正在同步 Google 資料…');
      await syncMonthData();
    }
    fetchWeather();
  }

  /* ========================================================================
     Theme & Toast Helpers
     ====================================================================== */

  function applyTheme(theme) {
    const isDark = theme === 'dark';
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    el.themeIconSun.classList.toggle('hidden', !isDark);
    el.themeIconMoon.classList.toggle('hidden', isDark);
  }

  let toastTimer = null;
  function showToast(msg, duration = 2600) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.classList.add('hidden');
    }, duration);
  }

  /* ========================================================================
     Event Listeners
     ====================================================================== */

  function bindEvents() {
    el.prevMonthBtn.addEventListener('click', () => {
      state.viewMonth -= 1;
      if (state.viewMonth < 0) {
        state.viewMonth = 11;
        state.viewYear -= 1;
      }
      renderMonthlyCalendar();
      syncMonthData();
    });

    el.nextMonthBtn.addEventListener('click', () => {
      state.viewMonth += 1;
      if (state.viewMonth > 11) {
        state.viewMonth = 0;
        state.viewYear += 1;
      }
      renderMonthlyCalendar();
      syncMonthData();
    });

    el.todayBtn.addEventListener('click', () => {
      const now = new Date();
      state.todayKey = toDateKey(now);
      state.viewYear = now.getFullYear();
      state.viewMonth = now.getMonth();
      state.selectedDateKey = state.todayKey;
      renderMonthlyCalendar();
      renderAgenda();
      syncMonthData();
    });

    el.refreshBtn.addEventListener('click', () => {
      fetchWeather();
      syncMonthData(true);
    });

    el.scanBillsBtn.addEventListener('click', triggerGmailBillScan);

    el.themeBtn.addEventListener('click', async () => {
      state.settings.theme = state.settings.theme === 'dark' ? 'light' : 'dark';
      applyTheme(state.settings.theme);
      await storageSet(STORAGE_KEY_SETTINGS, state.settings);
    });

    el.settingsBtn.addEventListener('click', openSettingsModal);
    el.weatherBar.addEventListener('click', openSettingsModal);
    el.openSetupFromBannerBtn.addEventListener('click', openSettingsModal);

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
    el.itemAllDayInput.addEventListener('change', updateAddModalFields);
    el.addItemForm.addEventListener('submit', handleAddFormSubmit);

    // Settings Modal
    el.closeSettingsBtn.addEventListener('click', () => el.settingsModal.classList.add('hidden'));
    el.settingsModal.addEventListener('click', (e) => {
      if (e.target === el.settingsModal) el.settingsModal.classList.add('hidden');
    });
    el.toggleTokenVisBtn.addEventListener('click', () => {
      const isPass = el.gasTokenInput.type === 'password';
      el.gasTokenInput.type = isPass ? 'text' : 'password';
      el.toggleTokenVisBtn.textContent = isPass ? '隱藏' : '顯示';
    });
    el.testConnBtn.addEventListener('click', handleTestConnection);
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

    // Calendar filter quick drawer toggle
    el.toggleCalFilterBtn.addEventListener('click', () => {
      const willOpen = el.calendarFilterDrawer.classList.contains('hidden');
      el.calendarFilterDrawer.classList.toggle('hidden', !willOpen);
      el.toggleCalFilterBtn.setAttribute('aria-expanded', String(willOpen));
      renderCalendarFilterUI();
    });

    // Holiday Manager controls
    el.showHolidaysToggle.addEventListener('change', async () => {
      state.settings.showHolidays = el.showHolidaysToggle.checked;
      await storageSet(STORAGE_KEY_SETTINGS, state.settings);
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
      el.settingsModal.classList.add('hidden');
      loadDemoData();
      renderAll();
      showToast('已切換回預覽示範資料');
    });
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

  // Boot
  document.addEventListener('DOMContentLoaded', init);
})();
