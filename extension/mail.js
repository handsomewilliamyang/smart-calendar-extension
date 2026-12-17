/* ==========================================================================
   Smart Calendar v3.0.0 — Apple / Arc Glass Gmail Inbox & Smart Clean
   完全走 Gmail 原生分類與篩選標籤，免額外 API Key 一鍵智慧整理
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY_MAIL_SETTINGS = 'smartcal_mail_settings_v1';
  const STORAGE_KEY_MAIL_CACHE = 'smartcal_mail_cache_v1';
  const MAX_DETAIL_CACHE = 8; // 限制記憶體內最多快取 8 封完整內文，保持極低 RAM
  const MAX_LIST_ITEMS = 50;

  const DEFAULT_MAIL_SETTINGS = {
    gmailEnabled: true,
    desktopMailNotif: true,
    darkReader: false,
    trashAfterDays: 14
  };

  // Checker Plus / Material 圓形頭像柔和色盤
  const AVATAR_COLORS = [
    '#0f9d58', '#00897b', '#37474f', '#1a73e8', '#5c6bc0',
    '#7b1fa2', '#c2185b', '#d93025', '#e65100', '#0288d1',
    '#455a64', '#2e7d32', '#6a1b9a', '#00838f', '#546e7a'
  ];

  const FOLDER_CACHE_TTL_MS = 45 * 1000;
  let mailSyncSeq = 0;

  const mailState = {
    view: 'calendar', // 'calendar' | 'mail'
    settings: { ...DEFAULT_MAIL_SETTINGS },
    messages: [],
    folderCache: new Map(), // folderKey -> { messages, hasMore, ts }
    selectedIds: new Set(), // 多選批次操作中的 message ID
    focusedIndex: -1, // 鍵盤 J/K 導覽聚焦索引
    hasMore: false,
    isLoadingMore: false,
    unreadCount: 0,
    accountEmail: '',
    gmailUserLabels: [], // [{ name, unreadCount }]
    activeFolder: 'inbox', // inbox | unread | primary | updates | promotions | social | starred | important | sent | label:<name>
    searchQuery: '',
    selectedId: null, // 非 null 時顯示整頁完整信件視圖
    detailCache: new Map(), // id -> full detail (LRU max 8)
    bodyMode: 'html', // 'html' | 'text'
    replyMode: 'reply', // 'reply' | 'replyAll' | 'forward'
    replyAttachments: [], // [{ name, contentType, size, base64 }]
    composeAttachments: [],
    isDemoMail: true,
    isSyncing: false,
    lastSyncAt: null,
    syncError: ''
  };

  const mEl = {
    appShell: document.getElementById('app'),
    viewTabCalendar: document.getElementById('viewTabCalendar'),
    viewTabMail: document.getElementById('viewTabMail'),
    calendarHeaderNav: document.getElementById('calendarHeaderNav'),
    mailHeaderTitle: document.getElementById('mailHeaderTitle'),
    mailSyncMeta: document.getElementById('mailSyncMeta'),
    mailNavUnreadBadge: document.getElementById('mailNavUnreadBadge'),
    mailWorkspace: document.getElementById('mailWorkspace'),

    folderBtns: Array.from(document.querySelectorAll('.mail-cat-chip[data-mail-folder]')),
    moreFolderSelect: document.getElementById('mailMoreFolderSelect'),
    userLabelsOptGroup: document.getElementById('mailUserLabelsOptGroup'),
    accountLabel: document.getElementById('mailAccountLabel'),

    smartCleanBtn: document.getElementById('mailSmartCleanBtn'),
    markAllReadBtn: document.getElementById('mailMarkAllReadBtn'),
    fabComposeBtn: document.getElementById('mailFabComposeBtn'),
    toggleSearchBtn: document.getElementById('mailToggleSearchBtn'),
    syncBtn: document.getElementById('mailSyncBtn'),
    openSidePanelBtn: document.getElementById('mailOpenSidePanelBtn'),

    searchBar: document.getElementById('mailSearchBar'),
    searchInput: document.getElementById('mailSearchInput'),
    remoteSearchBtn: document.getElementById('mailRemoteSearchBtn'),
    clearSearchBtn: document.getElementById('mailClearSearchBtn'),
    statusBanner: document.getElementById('mailStatusBanner'),
    statusBannerText: document.getElementById('mailStatusBannerText'),
    openSettingsBannerBtn: document.getElementById('openMailSettingsBannerBtn'),

    // Multi-Select Batch Bar
    batchBar: document.getElementById('mailBatchBar'),
    batchCount: document.getElementById('mailBatchCount'),
    batchSelectAllBtn: document.getElementById('mailBatchSelectAllBtn'),
    batchReadBtn: document.getElementById('mailBatchReadBtn'),
    batchArchiveBtn: document.getElementById('mailBatchArchiveBtn'),
    batchTrashBtn: document.getElementById('mailBatchTrashBtn'),
    batchCancelBtn: document.getElementById('mailBatchCancelBtn'),

    folderBar: document.querySelector('.mail-folder-bar'),
    listView: document.getElementById('mailListView'),
    listContainer: document.getElementById('mailListContainer'),
    readerView: document.getElementById('mailReaderView'),
    readerBackBtn: document.getElementById('mailReaderBackBtn'),

    actReadBtn: document.getElementById('mailActReadBtn'),
    actStarBtn: document.getElementById('mailActStarBtn'),
    actArchiveBtn: document.getElementById('mailActArchiveBtn'),
    actSpamBtn: document.getElementById('mailActSpamBtn'),
    actTrashBtn: document.getElementById('mailActTrashBtn'),
    actMoreBtn: document.getElementById('mailActMoreBtn'),
    readerMoreMenu: document.getElementById('mailReaderMoreMenu'),
    labelMenuWrap: document.getElementById('mailLabelMenuWrap'),
    labelSelect: document.getElementById('mailLabelSelect'),
    actReplyBtn: document.getElementById('mailActReplyBtn'),
    actForwardBtn: document.getElementById('mailActForwardBtn'),
    actSnoozeBtn: document.getElementById('mailActSnoozeBtn'),
    snoozeMenu: document.getElementById('mailSnoozeMenu'),
    snoozeOpts: Array.from(document.querySelectorAll('.mail-snooze-opt[data-snooze]')),
    actToEventBtn: document.getElementById('mailActToEventBtn'),
    actToTaskBtn: document.getElementById('mailActToTaskBtn'),
    actOpenWebBtn: document.getElementById('mailActOpenWebBtn'),

    detailSubject: document.getElementById('mailDetailSubject'),
    detailBadges: document.getElementById('mailDetailBadges'),
    detailAvatar: document.getElementById('mailDetailAvatar'),
    detailFromName: document.getElementById('mailDetailFromName'),
    detailFromEmail: document.getElementById('mailDetailFromEmail'),
    unsubscribeBtn: document.getElementById('mailUnsubscribeBtn'),
    detailTo: document.getElementById('mailDetailTo'),
    detailDate: document.getElementById('mailDetailDate'),
    detailAttachments: document.getElementById('mailDetailAttachments'),
    threadHistory: document.getElementById('mailThreadHistory'),

    bodyLoadingHint: document.getElementById('mailBodyLoadingHint'),
    bodySkeleton: document.getElementById('mailBodySkeleton'),
    modeHtmlBtn: document.getElementById('mailModeHtmlBtn'),
    modeTextBtn: document.getElementById('mailModeTextBtn'),
    modeDarkBtn: document.getElementById('mailModeDarkBtn'),
    htmlFrame: document.getElementById('mailHtmlFrame'),
    plainBody: document.getElementById('mailPlainBody'),

    replyBox: document.getElementById('mailReplyBox'),
    replyTargetLabel: document.getElementById('mailReplyTargetLabel'),
    replyModeBtns: Array.from(document.querySelectorAll('.mail-reply-mode-btn[data-reply-mode]')),
    replyToInput: document.getElementById('mailReplyToInput'),
    replyCcInput: document.getElementById('mailReplyCcInput'),
    replyTextarea: document.getElementById('mailReplyTextarea'),
    replyAttachInput: document.getElementById('mailReplyAttachInput'),
    replyAttachList: document.getElementById('mailReplyAttachList'),
    replyCancelBtn: document.getElementById('mailReplyCancelBtn'),
    replySendBtn: document.getElementById('mailReplySendBtn'),

    // Smart Clean Modal
    cleanModal: document.getElementById('mailCleanModal'),
    closeCleanModalBtn: document.getElementById('closeCleanModalBtn'),
    cancelCleanBtn: document.getElementById('cancelCleanBtn'),
    runCleanConfirmBtn: document.getElementById('runCleanConfirmBtn'),
    cleanScanHint: document.getElementById('mailCleanScanHint'),
    cleanOptPolicies: document.getElementById('cleanOptPolicies'),
    cleanOptCcOld: document.getElementById('cleanOptCcOld'),
    cleanOptCcRecent: document.getElementById('cleanOptCcRecent'),
    cleanOptTrash14d: document.getElementById('cleanOptTrash14d'),
    cleanTrashDaysSelect: document.getElementById('cleanTrashDaysSelect'),
    cleanOptPromotions: document.getElementById('cleanOptPromotions'),
    cleanOptSocial: document.getElementById('cleanOptSocial'),
    cleanOptOtp: document.getElementById('cleanOptOtp'),
    cleanOptReadUpdates: document.getElementById('cleanOptReadUpdates'),
    cleanOptBills: document.getElementById('cleanOptBills'),
    cleanCountPolicies: document.getElementById('cleanCountPolicies'),
    cleanCountCcOld: document.getElementById('cleanCountCcOld'),
    cleanCountCcRecent: document.getElementById('cleanCountCcRecent'),
    cleanCountTrash14d: document.getElementById('cleanCountTrash14d'),
    cleanCountPromotions: document.getElementById('cleanCountPromotions'),
    cleanCountSocial: document.getElementById('cleanCountSocial'),
    cleanCountOtp: document.getElementById('cleanCountOtp'),
    cleanCountReadUpdates: document.getElementById('cleanCountReadUpdates'),
    cleanSamplesPolicies: document.getElementById('cleanSamplesPolicies'),
    cleanSamplesCcOld: document.getElementById('cleanSamplesCcOld'),
    cleanSamplesCcRecent: document.getElementById('cleanSamplesCcRecent'),
    cleanSamplesTrash14d: document.getElementById('cleanSamplesTrash14d'),
    cleanSamplesPromotions: document.getElementById('cleanSamplesPromotions'),
    cleanSamplesSocial: document.getElementById('cleanSamplesSocial'),
    cleanSamplesOtp: document.getElementById('cleanSamplesOtp'),
    cleanSamplesReadUpdates: document.getElementById('cleanSamplesReadUpdates'),

    // Compose Modal
    composeModal: document.getElementById('mailComposeModal'),
    closeComposeModalBtn: document.getElementById('closeComposeModalBtn'),
    cancelComposeBtn: document.getElementById('cancelComposeBtn'),
    composeForm: document.getElementById('mailComposeForm'),
    composeToInput: document.getElementById('composeToInput'),
    composeCcInput: document.getElementById('composeCcInput'),
    composeSubjectInput: document.getElementById('composeSubjectInput'),
    composeBodyInput: document.getElementById('composeBodyInput'),
    composeAttachInput: document.getElementById('composeAttachInput'),
    composeAttachList: document.getElementById('composeAttachList'),
    sendComposeBtn: document.getElementById('sendComposeBtn'),

    // Settings Tab
    gmailEnabledToggle: document.getElementById('mailGmailEnabledToggle'),
    testGmailMailBtn: document.getElementById('testGmailMailBtn'),
    gmailStatusText: document.getElementById('mailGmailStatusText'),
    mailNotifToggle: document.getElementById('mailNotifToggle')
  };

  function bridge() {
    return window.SmartCalBridge || null;
  }

  function toast(msg, opts = false) {
    const b = bridge();
    if (b && b.showToast) b.showToast(msg, opts);
  }

  async function mailStorageGet(key) {
    const b = bridge();
    if (b && b.storageGet) return b.storageGet(key);
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  async function mailStorageSet(key, val) {
    const b = bridge();
    if (b && b.storageSet) return b.storageSet(key, val);
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch {}
  }

  function isGmailReady() {
    const b = bridge();
    return Boolean(mailState.settings.gmailEnabled !== false && b && b.isGasConfigured());
  }

  /* ========================================================================
     1. 圓形頭像與日期工具
     ====================================================================== */

  function getAvatarInfo(nameOrEmail) {
    const clean = String(nameOrEmail || '?').replace(/^["'\s【\[(<]+/, '').trim();
    const char = clean ? clean.charAt(0).toUpperCase() : '?';
    let hash = 0;
    for (let i = 0; i < clean.length; i++) {
      hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
    }
    return { char, bg: AVATAR_COLORS[hash % AVATAR_COLORS.length] };
  }

  function formatCheckerDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    if (d.getFullYear() === now.getFullYear()) {
      return `${d.getMonth() + 1}月${d.getDate()}日`;
    }
    return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
  }

  function formatFullMailDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function formatGmailError(err) {
    const raw = (err && err.message) ? String(err.message) : String(err || '');
    if (/未知的 GET action|未知的 POST action|getMailList|getMailBadge|getAttachment|mailBatchAction|previewSmartClean|runSmartClean|toggleBillPaid/i.test(raw)) {
      return '請先將 Google Apps Script 的 Code.gs 升級至 v2.5.0 並點「管理部署作業 → 建立新版本 → 部署」';
    }
    return raw;
  }

  /* ========================================================================
     2. 示範預覽信件（僅於未設定 GAS 連線時顯示）
     ====================================================================== */

  function createDemoMessages() {
    const now = Date.now();
    const h = 3600 * 1000;
    const d = 24 * h;
    return [
      {
        id: 'demo-1',
        threadId: 'demo-1',
        fromName: 'ECService',
        fromEmail: 'service@msig-mingtai.com.tw',
        subject: '明台產物---汽(機)車保險網路投保確認信',
        snippet: '親愛的客戶您好：您於今日辦理明台汽(機)車保險，感謝您的支持與惠顧！本案已進行送件審核，本公司保有最終審核權，如無法承保，將由專人或簡訊／信件通知。',
        plainBody: '親愛的客戶您好：\n\n感謝您辦理明台產物汽(機)車保險網路投保！\n本案已進入送件審核流程，審核完成後將寄發正式電子保單至您的信箱。\n\n祝 順心\n明台產物保險 網路投保服務中心',
        date: new Date(now - 2 * h).toISOString(),
        unread: true,
        starred: false,
        important: true,
        labels: [],
        hasAttachments: false,
        webUrl: 'https://mail.google.com/'
      },
      {
        id: 'demo-2',
        threadId: 'demo-2',
        fromName: '安泰銀行',
        fromEmail: 'notify@entiebank.com.tw',
        subject: '安泰銀行信用卡消費通知',
        snippet: '你有一筆成功交易!! 安泰卡友您好：卡片末碼 7903 於保險類消費約 NT$8,141 元，ATM 無解除分期付款功能，請勿受騙。',
        plainBody: '安泰卡友您好：\n\n您的信用卡（末碼 7903）有一筆消費通知：\n消費金額：NT$8,141\n類別：保險類\n\n若非本人消費請立即聯繫客服專線。',
        date: new Date(now - 5 * h).toISOString(),
        unread: true,
        starred: false,
        important: true,
        labels: ['帳單通知'],
        hasAttachments: false,
        webUrl: 'https://mail.google.com/'
      },
      {
        id: 'demo-3',
        threadId: 'demo-3',
        fromName: "McDonald's Account",
        fromEmail: 'noreply@mcdonalds.com.tw',
        subject: '麥當勞App訂單成立通知',
        snippet: 'M 餐點領取完成後，電子發票將在48小時內寄到您註冊的E-mail。餐廳名稱：台北公園 訂單編號：97534 金額：130 TWD 付款方式：LINEPAY。',
        plainBody: '感謝使用麥當勞 App 訂餐！\n\n餐廳名稱：台北公園\n訂單編號：97534\n金額：130 TWD\n付款方式：LINEPAY\n\n電子發票將於 48 小時內寄送至您的信箱。',
        date: new Date(now - 2 * d).toISOString(),
        unread: false,
        starred: true,
        important: false,
        labels: [],
        hasAttachments: false,
        webUrl: 'https://mail.google.com/'
      },
      {
        id: 'demo-4',
        threadId: 'demo-4',
        fromName: '永豐銀行信用卡',
        fromEmail: 'ebill@sinopac.com',
        subject: '永豐銀行信用卡消費通知',
        snippet: '親愛的客戶您好，感謝您使用永豐銀行信用卡，本期消費明細與帳單資訊請詳見內文。',
        plainBody: '親愛的客戶您好：\n\n感謝您使用永豐銀行信用卡。此為示範信件，請至「⚙️ 設定 → 🔗 日曆」綁定你的 GAS 後端（並升級 Code.gs 至 v2.5.0）即可讀取你的真實 Gmail！',
        date: new Date(now - 5 * d).toISOString(),
        unread: false,
        starred: false,
        important: false,
        labels: [],
        hasAttachments: false,
        webUrl: 'https://mail.google.com/'
      }
    ];
  }

  /* ========================================================================
     3. 同步 Gmail 與輕量快取
     ====================================================================== */

  function updateDetailCache(id, detail) {
    if (mailState.detailCache.has(id)) mailState.detailCache.delete(id);
    mailState.detailCache.set(id, detail);
    while (mailState.detailCache.size > MAX_DETAIL_CACHE) {
      const oldest = mailState.detailCache.keys().next().value;
      mailState.detailCache.delete(oldest);
    }
  }

  async function saveMailCache() {
    const lightMessages = mailState.messages.slice(0, MAX_LIST_ITEMS).map((m) => ({
      id: m.id,
      threadId: m.threadId,
      fromName: m.fromName,
      fromEmail: m.fromEmail,
      to: m.to || '',
      subject: m.subject,
      snippet: (m.snippet || '').slice(0, 280),
      date: m.date,
      unread: Boolean(m.unread),
      starred: Boolean(m.starred),
      important: Boolean(m.important),
      labels: Array.isArray(m.labels) ? m.labels : [],
      hasAttachments: Boolean(m.hasAttachments),
      webUrl: m.webUrl || ''
    }));

    const importantUnread = lightMessages
      .filter((m) => m.unread && m.important)
      .slice(0, 8)
      .map((m) => ({
        key: `gmail:${m.id}`,
        provider: 'gmail',
        fromName: m.fromName,
        subject: m.subject,
        category: 'important',
        webUrl: m.webUrl,
        date: m.date
      }));

    await mailStorageSet(STORAGE_KEY_MAIL_CACHE, {
      unreadCounts: { all: mailState.unreadCount, gmail: mailState.unreadCount },
      accountEmail: mailState.accountEmail,
      gmailUserLabels: mailState.gmailUserLabels,
      messages: lightMessages,
      importantUnread,
      syncError: mailState.syncError,
      desktopMailNotif: mailState.settings.desktopMailNotif !== false,
      lastSyncAt: mailState.lastSyncAt,
      isDemoMail: mailState.isDemoMail
    });
  }

  async function syncGmail({ silent = false, q = null, force = false, append = false } = {}) {
    if (append && mailState.isLoadingMore) return;
    const reqSeq = append ? mailSyncSeq : ++mailSyncSeq;
    if (append) {
      mailState.isLoadingMore = true;
    } else {
      mailState.isSyncing = true;
      mailState.syncError = '';
    }
    const query = q !== null ? q : mailState.searchQuery.trim();
    const folder = mailState.activeFolder || 'inbox';

    if (!append) {
      if (mEl.syncBtn) mEl.syncBtn.classList.add('spinning');
      if (mEl.mailSyncMeta) mEl.mailSyncMeta.textContent = '同步中…';
      if (isGmailReady() && mailState.messages.length === 0) {
        renderMailSkeleton(5);
      }
    }

    try {
      if (!isGmailReady()) {
        mailState.isDemoMail = true;
        mailState.accountEmail = 'demo@gmail.com';
        mailState.gmailUserLabels = [{ name: '信用卡資訊', unreadCount: 1 }, { name: '帳單通知', unreadCount: 1 }];
        if (mailState.messages.length === 0) {
          mailState.messages = createDemoMessages();
        }
        mailState.hasMore = false;
        mailState.unreadCount = mailState.messages.filter((m) => m.unread).length;
        mailState.lastSyncAt = Date.now();
        renderHeaderAndAccountBar();
        renderUserLabelsBar();
        renderStatusBanner();
        renderMailList();
        await saveMailCache();
        return;
      }

      mailState.isDemoMail = false;
      const offset = append ? mailState.messages.length : 0;
      const needLabels = Boolean(!append && (force || mailState.gmailUserLabels.length === 0));
      const reqParams = {
        action: 'getMailList',
        limit: 20,
        offset,
        folder,
        q: query,
        includeLabels: needLabels ? '1' : '0'
      };
      if (force) reqParams.nocache = '1';

      const data = await bridge().gasGet(reqParams);
      const parsedList = (data.messages || []).map((m) => ({
        ...m,
        labels: Array.isArray(m.labels) ? m.labels : []
      }));
      const hasMore = Boolean(data.hasMore);

      if (data.email) mailState.accountEmail = data.email;
      if (Array.isArray(data.userLabels)) {
        mailState.gmailUserLabels = data.userLabels;
      }
      if (typeof data.unreadCount === 'number') {
        mailState.unreadCount = Number(data.unreadCount || 0);
      }

      if (reqSeq !== mailSyncSeq) {
        if (!append && !query) {
          mailState.folderCache.set(folder, { messages: parsedList, hasMore, ts: Date.now() });
        }
        return;
      }

      if (append) {
        const seen = new Set(mailState.messages.map((m) => m.id));
        const merged = mailState.messages.slice();
        parsedList.forEach((m) => {
          if (!seen.has(m.id)) {
            seen.add(m.id);
            merged.push(m);
          }
        });
        mailState.messages = merged;
      } else {
        mailState.messages = parsedList;
        mailState.selectedIds.clear();
        renderBatchBar();
      }
      mailState.hasMore = hasMore;
      mailState.lastSyncAt = Date.now();

      if (!query) {
        mailState.folderCache.set(folder, {
          messages: mailState.messages.slice(),
          hasMore: mailState.hasMore,
          ts: Date.now()
        });
      }

      renderHeaderAndAccountBar();
      if (Array.isArray(data.userLabels)) renderUserLabelsBar();
      renderStatusBanner();
      renderMailList();
      await saveMailCache();

      if (!silent) {
        toast(append ? `已載入更多，共 ${mailState.messages.length} 封信件` : `已同步 ${mailState.messages.length} 封 Gmail 信件`);
      }
    } catch (err) {
      if (reqSeq !== mailSyncSeq) return;
      if (append) {
        toast(`載入更多失敗：${formatGmailError(err)}`, true);
      } else {
        mailState.syncError = formatGmailError(err);
        renderHeaderAndAccountBar();
        renderStatusBanner();
        renderMailList();
        await saveMailCache();
        if (!silent) toast(`Gmail 同步失敗：${mailState.syncError}`, true);
      }
    } finally {
      if (append) {
        mailState.isLoadingMore = false;
        renderMailList();
      } else if (reqSeq === mailSyncSeq) {
        mailState.isSyncing = false;
        if (mEl.syncBtn) mEl.syncBtn.classList.remove('spinning');
        renderHeaderAndAccountBar();
      }
    }
  }

  /* ========================================================================
     4. 智慧整理彈窗（免 API Key，先掃描預覽數量，再依勾選刪除、歸檔或封存）
     ====================================================================== */

  function renderCleanCount(badgeEl, samplesEl, info) {
    if (!badgeEl) return;
    if (!info) {
      badgeEl.textContent = '--';
      badgeEl.classList.add('zero');
      if (samplesEl) samplesEl.textContent = '';
      return;
    }
    const c = Number(info.count || 0);
    badgeEl.textContent = info.capped ? '100+ 封' : `${c} 封`;
    badgeEl.classList.toggle('zero', c === 0);
    if (samplesEl) {
      samplesEl.textContent = Array.isArray(info.samples) && info.samples.length > 0
        ? `範例：${info.samples.join('、')}`
        : (c === 0 ? '目前非常乾淨，沒有符合條件的信件' : '');
    }
  }

  async function openSmartCleanModal() {
    if (!mEl.cleanModal) return;
    mEl.cleanModal.classList.remove('hidden');

    const trashDays = Number(mailState.settings.trashAfterDays) || 14;
    if (mEl.cleanTrashDaysSelect) {
      mEl.cleanTrashDaysSelect.value = String(trashDays);
    }

    mEl.cleanScanHint.textContent = `正在依 Gmail 原生條件掃描收件匣、保單與信用卡對帳單（刪除門檻：超過 ${trashDays} 天，僅預覽不改動信件）…`;
    mEl.cleanScanHint.className = 'helper-text';
    mEl.runCleanConfirmBtn.disabled = true;

    renderCleanCount(mEl.cleanCountPolicies, mEl.cleanSamplesPolicies, null);
    renderCleanCount(mEl.cleanCountCcOld, mEl.cleanSamplesCcOld, null);
    renderCleanCount(mEl.cleanCountCcRecent, mEl.cleanSamplesCcRecent, null);
    renderCleanCount(mEl.cleanCountTrash14d, mEl.cleanSamplesTrash14d, null);
    renderCleanCount(mEl.cleanCountPromotions, mEl.cleanSamplesPromotions, null);
    renderCleanCount(mEl.cleanCountSocial, mEl.cleanSamplesSocial, null);
    renderCleanCount(mEl.cleanCountOtp, mEl.cleanSamplesOtp, null);
    renderCleanCount(mEl.cleanCountReadUpdates, mEl.cleanSamplesReadUpdates, null);

    if (mailState.isDemoMail) {
      const demoTrashByDays = { 3: 28, 7: 22, 14: 18, 30: 11 };
      const demoPreview = {
        policies: { count: 2, samples: ['明台產物保險-電子保單寄送', '明台產物---汽車險網路投保審核完成通知'] },
        creditCardOld: { count: 4, samples: ['玉山銀行 10 月信用卡電子帳單', '國泰世華信用卡對帳單'] },
        creditCardRecent: { count: 2, samples: ['永豐銀行本期信用卡電子帳單', '台新銀行信用卡消費明細'] },
        olderThan14d: { count: demoTrashByDays[trashDays] || 18, samples: ['上月電子報週報', '會員積分到期提醒', '舊版系統更新通知'] },
        promotions: { count: 14, samples: ['雙12 年終特賣 5 折券', '蝦皮週年慶免運通知'] },
        social: { count: 6, samples: ['YouTube 新影片通知', 'LinkedIn 週報'] },
        otp: { count: 5, samples: ['Google 登入驗證碼', '網銀一次性動態密碼'] },
        readUpdates: { count: 9, samples: ['電子發票開立通知', '包裹已送達門市'] }
      };
      renderCleanCount(mEl.cleanCountPolicies, mEl.cleanSamplesPolicies, demoPreview.policies);
      renderCleanCount(mEl.cleanCountCcOld, mEl.cleanSamplesCcOld, demoPreview.creditCardOld);
      renderCleanCount(mEl.cleanCountCcRecent, mEl.cleanSamplesCcRecent, demoPreview.creditCardRecent);
      renderCleanCount(mEl.cleanCountTrash14d, mEl.cleanSamplesTrash14d, demoPreview.olderThan14d);
      renderCleanCount(mEl.cleanCountPromotions, mEl.cleanSamplesPromotions, demoPreview.promotions);
      renderCleanCount(mEl.cleanCountSocial, mEl.cleanSamplesSocial, demoPreview.social);
      renderCleanCount(mEl.cleanCountOtp, mEl.cleanSamplesOtp, demoPreview.otp);
      renderCleanCount(mEl.cleanCountReadUpdates, mEl.cleanSamplesReadUpdates, demoPreview.readUpdates);
      mEl.cleanScanHint.textContent = '✨ 示範預覽完成：勾選想處理的項目或切換天數後點下方按鈕體驗。';
      mEl.runCleanConfirmBtn.disabled = false;
      return;
    }

    try {
      const res = await bridge().gasGet({ action: 'previewSmartClean', trashDays });
      const p = res.preview || {};

      const renderOrUpgradeHint = (badgeEl, samplesEl, info) => {
        if (info) {
          renderCleanCount(badgeEl, samplesEl, info);
        } else {
          renderCleanCount(badgeEl, samplesEl, null);
          if (badgeEl) badgeEl.textContent = '需升級 GAS';
          if (samplesEl) samplesEl.textContent = '請先更新 Google Apps Script 的 Code.gs 至 v2.5.0 並「建立新版本」部署';
        }
      };

      renderOrUpgradeHint(mEl.cleanCountPolicies, mEl.cleanSamplesPolicies, p.policies);
      renderOrUpgradeHint(mEl.cleanCountCcOld, mEl.cleanSamplesCcOld, p.creditCardOld);
      renderOrUpgradeHint(mEl.cleanCountCcRecent, mEl.cleanSamplesCcRecent, p.creditCardRecent);
      renderOrUpgradeHint(mEl.cleanCountTrash14d, mEl.cleanSamplesTrash14d, p.olderThan14d);
      renderCleanCount(mEl.cleanCountPromotions, mEl.cleanSamplesPromotions, p.promotions);
      renderCleanCount(mEl.cleanCountSocial, mEl.cleanSamplesSocial, p.social);
      renderCleanCount(mEl.cleanCountOtp, mEl.cleanSamplesOtp, p.otp);
      renderCleanCount(mEl.cleanCountReadUpdates, mEl.cleanSamplesReadUpdates, p.readUpdates);

      const effectiveDays = Number(p.trashDays || trashDays);
      const policyCount = Number(p.policies?.count || 0);
      const ccOldCount = Number(p.creditCardOld?.count || 0);
      const ccRecentCount = Number(p.creditCardRecent?.count || 0);
      const trashOldCount = Number(p.olderThan14d?.count || 0);
      const archiveTotal = (p.promotions?.count || 0) + (p.social?.count || 0) + (p.otp?.count || 0) + (p.readUpdates?.count || 0);

      const summaryParts = [];
      if (policyCount > 0) summaryParts.push(`${policyCount} 封保單可歸檔`);
      if (ccOldCount > 0) summaryParts.push(`${ccOldCount} 封逾月信用卡帳單可刪`);
      if (ccRecentCount > 0) summaryParts.push(`${ccRecentCount} 封本月信用卡帳單可歸檔`);
      if (trashOldCount > 0) summaryParts.push(`${p.olderThan14d.capped ? '100+' : trashOldCount} 封逾 ${effectiveDays} 天舊信可刪`);

      if (summaryParts.length > 0) {
        mEl.cleanScanHint.textContent = `🔍 掃描完成！找到 ${summaryParts.join('、')}，請確認勾選項目：`;
      } else if (archiveTotal > 0) {
        mEl.cleanScanHint.textContent = `🔍 掃描完成！共找到約 ${archiveTotal} 封可整理的分類雜信，請勾選要處理的項目：`;
      } else {
        mEl.cleanScanHint.textContent = '✨ 太棒了！你的收件匣、保單與信用卡資訊都非常乾淨。';
      }
      mEl.cleanScanHint.className = 'helper-text ok';
      mEl.runCleanConfirmBtn.disabled = false;
    } catch (err) {
      mEl.cleanScanHint.textContent = `❌ 掃描失敗：${formatGmailError(err)}`;
      mEl.cleanScanHint.className = 'helper-text err';
      mEl.runCleanConfirmBtn.disabled = true;
    }
  }

  async function executeSmartClean() {
    const trashDays = Number(mEl.cleanTrashDaysSelect ? mEl.cleanTrashDaysSelect.value : mailState.settings.trashAfterDays) || 14;
    mailState.settings.trashAfterDays = trashDays;
    await mailStorageSet(STORAGE_KEY_MAIL_SETTINGS, mailState.settings);

    const options = {
      organizePolicies: Boolean(mEl.cleanOptPolicies && mEl.cleanOptPolicies.checked),
      trashCreditCardOld: Boolean(mEl.cleanOptCcOld && mEl.cleanOptCcOld.checked),
      organizeCreditCardRecent: Boolean(mEl.cleanOptCcRecent && mEl.cleanOptCcRecent.checked),
      trashOlderThan14d: Boolean(mEl.cleanOptTrash14d && mEl.cleanOptTrash14d.checked),
      trashDays,
      cleanPromotions: Boolean(mEl.cleanOptPromotions && mEl.cleanOptPromotions.checked),
      cleanSocial: Boolean(mEl.cleanOptSocial && mEl.cleanOptSocial.checked),
      cleanOtp: Boolean(mEl.cleanOptOtp && mEl.cleanOptOtp.checked),
      cleanReadUpdates: Boolean(mEl.cleanOptReadUpdates && mEl.cleanOptReadUpdates.checked),
      syncBills: Boolean(mEl.cleanOptBills && mEl.cleanOptBills.checked)
    };

    if (mailState.isDemoMail) {
      mEl.cleanModal.classList.add('hidden');
      toast(`🧹 示範模式：已歸檔 2 封保單至「保單資訊」、整理信用卡帳單並刪除超過 ${trashDays} 天舊信！`);
      return;
    }

    mEl.runCleanConfirmBtn.disabled = true;
    mEl.runCleanConfirmBtn.textContent = '🧹 處理中…';
    try {
      const res = await bridge().gasPost({ action: 'runSmartClean', options });
      mEl.cleanModal.classList.add('hidden');
      const policies = Number(res.organizedPolicies || 0);
      const ccOld = Number(res.trashedCreditCardOld || 0);
      const ccRecent = Number(res.organizedCreditCardRecent || 0);
      const trashedOld = Number(res.trashedOlderThan14d || 0);
      const archived = Number(res.totalArchived || 0);
      const bills = Number(res.billsAdded || 0);
      const parts = [];
      if (policies > 0) parts.push(`歸檔 ${policies} 封保單至「保單資訊」`);
      if (ccOld > 0) parts.push(`刪除 ${ccOld} 封逾月信用卡帳單`);
      if (ccRecent > 0) parts.push(`歸檔 ${ccRecent} 封信用卡帳單至「信用卡資訊」`);
      if (trashedOld > 0) parts.push(`刪除 ${trashedOld} 封逾 ${trashDays} 天舊信`);
      if (archived > 0) parts.push(`封存 ${archived} 封雜信`);
      if (bills > 0) parts.push(`新增 ${bills} 筆帳單到日曆`);
      if (parts.length === 0) {
        toast('✨ 沒有符合條件需要處理的信件，收件匣很乾淨！');
      } else {
        toast(`🧹 整理完成！${parts.join('、')}`, { duration: 5200 });
      }
      mailState.folderCache.clear();
      await syncGmail({ silent: true, force: true });
      if (bills > 0 && bridge().refreshCalendar) bridge().refreshCalendar();
    } catch (err) {
      toast(`整理失敗：${formatGmailError(err)}`, true);
    } finally {
      mEl.runCleanConfirmBtn.disabled = false;
      mEl.runCleanConfirmBtn.textContent = '🧹 立即執行已勾選項目';
    }
  }

  /* ========================================================================
     5. 整頁完整信件閱讀器
     ====================================================================== */

  function getSelectedSummary() {
    if (!mailState.selectedId) return null;
    return mailState.messages.find((m) => m.id === mailState.selectedId) || null;
  }

  function stripHtmlToText(html) {
    return String(html || '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|tr|li|h[1-6])>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function buildSandboxedHtmlDoc(rawHtml) {
    const source = String(rawHtml || '');
    const darkCss = mailState.settings.darkReader
      ? `
        html { background: #ffffff; filter: invert(0.91) hue-rotate(180deg); }
        img, picture, video, svg, [style*="background-image"] { filter: invert(1) hue-rotate(180deg); }
      `
      : '';
    const baseStyle = `
      :where(html, body) { background: #ffffff; color: #1c1917; }
      body { font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif; font-size: 14px; line-height: 1.65; margin: 16px; word-break: break-word; overflow-wrap: anywhere; }
      img { max-width: 100%; height: auto; }
      table { max-width: 100% !important; }
      a { color: #1a73e8; }
    `;

    try {
      const doc = new DOMParser().parseFromString(source, 'text/html');

      // 1. 移除腳本與會干擾或阻擋閱讀的嵌入／CSP 標籤（絕不破壞 URL 參數或文字引號）
      doc.querySelectorAll('script, iframe, object, embed, base').forEach((node) => node.remove());
      doc.querySelectorAll('meta[http-equiv]').forEach((meta) => {
        const equiv = String(meta.getAttribute('http-equiv') || '').trim().toLowerCase();
        if (equiv === 'refresh' || equiv === 'content-security-policy') {
          meta.remove();
        }
      });

      // 2. 僅在真實 DOM 屬性層移除 on* 事件與 javascript:/vbscript: 連結
      doc.querySelectorAll('*').forEach((el) => {
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          const val = String(attr.value || '').trim();
          if (name.startsWith('on')) {
            el.removeAttribute(attr.name);
          } else if (
            (name === 'href' || name === 'src' || name === 'action' || name === 'xlink:href') &&
            /^(?:javascript|vbscript):/i.test(val)
          ) {
            el.removeAttribute(attr.name);
          }
        }
      });

      // 3. 若原信使用舊式 <body bgcolor="...">，轉成背景色避免深底白字信件變成白底白字
      if (doc.body && doc.body.hasAttribute('bgcolor') && !doc.body.style.backgroundColor) {
        const bg = String(doc.body.getAttribute('bgcolor') || '').trim();
        if (bg) doc.body.style.backgroundColor = bg;
      }

      const head = doc.head || doc.createElement('head');
      if (!doc.head && doc.documentElement) {
        doc.documentElement.insertBefore(head, doc.body);
      }

      const charsetMeta = doc.createElement('meta');
      charsetMeta.setAttribute('charset', 'utf-8');
      const baseEl = doc.createElement('base');
      baseEl.setAttribute('target', '_blank');
      const defaultStyleEl = doc.createElement('style');
      defaultStyleEl.textContent = baseStyle;

      // 預設樣式置於最前，讓原信件自己的排版樣式優先
      head.insertBefore(defaultStyleEl, head.firstChild);
      head.insertBefore(baseEl, head.firstChild);
      head.insertBefore(charsetMeta, head.firstChild);

      if (darkCss) {
        const darkStyleEl = doc.createElement('style');
        darkStyleEl.textContent = darkCss;
        head.appendChild(darkStyleEl);
      }

      return '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
    } catch (_) {
      const clean = source
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/(<[^>]+?)\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '$1');
      return `<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"><style>${baseStyle}${darkCss}</style></head><body>${clean}</body></html>`;
    }
  }

  function closeReaderMenus() {
    if (mEl.snoozeMenu) mEl.snoozeMenu.classList.add('hidden');
    if (mEl.readerMoreMenu) mEl.readerMoreMenu.classList.add('hidden');
    if (mEl.actMoreBtn) mEl.actMoreBtn.setAttribute('aria-expanded', 'false');
  }

  function closeReaderToList() {
    mailState.selectedId = null;
    if (mEl.htmlFrame) mEl.htmlFrame.srcdoc = '';
    if (mEl.bodySkeleton) mEl.bodySkeleton.classList.add('hidden');
    if (mEl.threadHistory) {
      mEl.threadHistory.classList.add('hidden');
      mEl.threadHistory.innerHTML = '';
    }
    closeReaderMenus();
    mailState.replyAttachments = [];
    renderPendingAttachments(mailState.replyAttachments, mEl.replyAttachList);
    if (mEl.readerView) mEl.readerView.classList.add('hidden');
    if (mEl.listView) mEl.listView.classList.remove('hidden');
    if (mEl.folderBar) mEl.folderBar.classList.remove('hidden');
    if (mEl.replyBox) mEl.replyBox.classList.add('hidden');
    renderBatchBar();
  }

  async function downloadAttachment(messageId, att, btnEl) {
    if (mailState.isDemoMail) {
      toast(`📎 示範模式：模擬下載附件「${att.name}」`);
      return;
    }
    const origText = btnEl ? btnEl.textContent : '';
    if (btnEl) {
      btnEl.disabled = true;
      btnEl.textContent = `⏳ 下載中… ${att.name}`;
    }
    try {
      const res = await bridge().gasGet({
        action: 'getAttachment',
        messageId,
        index: Number(att.index || 0)
      });
      const file = res.attachment;
      if (!file || !file.base64) throw new Error('伺服器未回傳附件資料');
      const bin = atob(file.base64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: file.contentType || 'application/octet-stream' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name || att.name || 'attachment';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 15000);
      toast(`✅ 已下載附件「${a.download}」`);
    } catch (err) {
      toast(`附件下載失敗：${formatGmailError(err)}`, true);
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = origText;
      }
    }
  }

  function createAttachmentButton(messageId, att, idx) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mail-att-chip';
    const kb = att.size ? ` (${Math.max(1, Math.round(att.size / 1024))} KB)` : '';
    btn.textContent = `⬇️ ${att.name}${kb}`;
    btn.title = `點擊下載附件：${att.name}`;
    btn.addEventListener('click', () => {
      downloadAttachment(messageId, { ...att, index: att.index !== undefined ? att.index : idx }, btn);
    });
    return btn;
  }

  function renderThreadHistory(detail) {
    if (!mEl.threadHistory) return;
    const all = (detail && Array.isArray(detail.threadMessages)) ? detail.threadMessages : [];
    const earlier = all.filter((m) => !m.isCurrent && m.id !== detail.id);
    if (earlier.length === 0) {
      mEl.threadHistory.classList.add('hidden');
      mEl.threadHistory.innerHTML = '';
      return;
    }

    mEl.threadHistory.classList.remove('hidden');
    const details = document.createElement('details');
    details.className = 'mail-thread-history-details';

    const summary = document.createElement('summary');
    summary.className = 'mail-thread-history-summary';
    summary.textContent = `💬 先前共 ${earlier.length} 封往來紀錄（點擊展開閱讀）`;
    details.appendChild(summary);

    const list = document.createElement('div');
    list.className = 'mail-thread-history-list';

    earlier.forEach((em) => {
      const item = document.createElement('div');
      item.className = 'mail-thread-msg-card';

      const head = document.createElement('div');
      head.className = 'mail-thread-msg-head';

      const sender = document.createElement('span');
      sender.className = 'mail-thread-msg-sender';
      sender.textContent = em.fromName || em.fromEmail || '(未知寄件者)';

      const dt = document.createElement('span');
      dt.className = 'mail-thread-msg-date';
      dt.textContent = formatFullMailDate(em.date);

      head.appendChild(sender);
      head.appendChild(dt);
      item.appendChild(head);

      const bodyPre = document.createElement('pre');
      bodyPre.className = 'mail-thread-msg-body';
      bodyPre.textContent = (em.plainBody || stripHtmlToText(em.htmlBody) || '(無內文)').trim();
      item.appendChild(bodyPre);

      if (Array.isArray(em.attachments) && em.attachments.length > 0) {
        const attsWrap = document.createElement('div');
        attsWrap.className = 'mail-thread-msg-atts';
        em.attachments.forEach((a, idx) => {
          attsWrap.appendChild(createAttachmentButton(em.id, a, idx));
        });
        item.appendChild(attsWrap);
      }

      list.appendChild(item);
    });

    details.appendChild(list);
    mEl.threadHistory.replaceChildren(details);
  }

  async function openFullEmail(msg) {
    mailState.selectedId = msg.id;
    const filtered = getFilteredMessages();
    const foundIdx = filtered.findIndex((item) => item.id === msg.id);
    if (foundIdx >= 0) mailState.focusedIndex = foundIdx;

    closeReaderMenus();
    if (mEl.listView) mEl.listView.classList.add('hidden');
    if (mEl.folderBar) mEl.folderBar.classList.add('hidden');
    if (mEl.batchBar) mEl.batchBar.classList.add('hidden');
    if (mEl.searchBar) mEl.searchBar.classList.add('hidden');
    if (mEl.readerView) mEl.readerView.classList.remove('hidden');
    if (mEl.replyBox) mEl.replyBox.classList.add('hidden');

    renderReaderHeader(msg, null);
    renderThreadHistory(null);
    populateLabelDropdown(msg);

    let detail = mailState.detailCache.get(msg.id);
    if (!detail) {
      if (mailState.isDemoMail) {
        detail = { ...msg, replyTo: msg.fromEmail, htmlBody: '', plainBody: msg.plainBody || msg.snippet, threadMessages: [] };
        updateDetailCache(msg.id, detail);
      } else {
        if (mEl.bodyLoadingHint) mEl.bodyLoadingHint.textContent = '載入完整信件中…';
        if (mEl.bodySkeleton) mEl.bodySkeleton.classList.remove('hidden');
        if (mEl.htmlFrame) {
          mEl.htmlFrame.classList.add('hidden');
          mEl.htmlFrame.srcdoc = '';
        }
        if (mEl.plainBody) mEl.plainBody.classList.add('hidden');
        try {
          const res = await bridge().gasGet({ action: 'getMailDetail', messageId: msg.id });
          detail = res.message;
          if (detail) {
            if (Array.isArray(detail.labels)) msg.labels = detail.labels;
            updateDetailCache(msg.id, detail);
          }
        } catch (err) {
          if (mEl.bodySkeleton) mEl.bodySkeleton.classList.add('hidden');
          if (mEl.bodyLoadingHint) mEl.bodyLoadingHint.textContent = `載入內文失敗：${err.message}`;
          renderBodyContent({ plainBody: msg.snippet || '', htmlBody: '' });
          return;
        }
      }
    }

    if (mailState.selectedId !== msg.id) return;
    if (mEl.bodySkeleton) mEl.bodySkeleton.classList.add('hidden');
    if (mEl.bodyLoadingHint) mEl.bodyLoadingHint.textContent = '';
    renderReaderHeader(msg, detail);
    renderThreadHistory(detail);
    populateLabelDropdown(msg);
    renderBodyContent(detail);

    if (msg.unread) {
      performMessageAction(msg, 'markRead', { silent: true });
    }
  }

  function populateLabelDropdown(msg) {
    if (!mEl.labelSelect) return;
    if (mailState.gmailUserLabels.length === 0) {
      if (mEl.labelMenuWrap) mEl.labelMenuWrap.classList.add('hidden');
      mEl.labelSelect.classList.add('hidden');
      return;
    }
    if (mEl.labelMenuWrap) mEl.labelMenuWrap.classList.remove('hidden');
    mEl.labelSelect.classList.remove('hidden');
    mEl.labelSelect.innerHTML = '<option value="">🏷️ 套用／移除 Gmail 標籤…</option>';
    const currentSet = new Set(msg.labels || []);
    mailState.gmailUserLabels.forEach((lb) => {
      const opt = document.createElement('option');
      opt.value = lb.name;
      opt.textContent = `${currentSet.has(lb.name) ? '✓ 移除 ' : '+ 套用 '}${lb.name}`;
      mEl.labelSelect.appendChild(opt);
    });
  }

  function renderReaderHeader(msg, detail) {
    const src = detail || msg;
    const av = getAvatarInfo(src.fromName || src.fromEmail);
    if (mEl.detailAvatar) {
      mEl.detailAvatar.textContent = av.char;
      mEl.detailAvatar.style.background = av.bg;
    }
    if (mEl.detailSubject) mEl.detailSubject.textContent = src.subject || '(無主旨)';
    if (mEl.detailFromName) mEl.detailFromName.textContent = src.fromName || '(未知寄件者)';
    if (mEl.detailFromEmail) mEl.detailFromEmail.textContent = src.fromEmail ? `<${src.fromEmail}>` : '';
    if (mEl.unsubscribeBtn) {
      const unsubUrl = detail && typeof detail.unsubscribeUrl === 'string' && /^https?:\/\//i.test(detail.unsubscribeUrl)
        ? detail.unsubscribeUrl
        : '';
      if (unsubUrl) {
        mEl.unsubscribeBtn.href = unsubUrl;
        mEl.unsubscribeBtn.classList.remove('hidden');
      } else {
        mEl.unsubscribeBtn.href = '#';
        mEl.unsubscribeBtn.classList.add('hidden');
      }
    }
    if (mEl.detailTo) mEl.detailTo.textContent = src.to ? `收件人：${src.to}` : '';
    if (mEl.detailDate) mEl.detailDate.textContent = formatFullMailDate(src.date);
    if (mEl.actOpenWebBtn) mEl.actOpenWebBtn.href = src.webUrl || 'https://mail.google.com/';
    if (mEl.actReadBtn) {
      const readLabel = msg.unread ? '標為已讀 (U)' : '標為未讀 (U)';
      mEl.actReadBtn.title = readLabel;
      mEl.actReadBtn.setAttribute('aria-label', readLabel);
      mEl.actReadBtn.classList.toggle('is-active', Boolean(msg.unread));
    }
    if (mEl.actStarBtn) {
      const starLabel = msg.starred ? '取消星號 (S)' : '加上星號 (S)';
      mEl.actStarBtn.title = starLabel;
      mEl.actStarBtn.setAttribute('aria-label', starLabel);
      mEl.actStarBtn.classList.toggle('is-starred', Boolean(msg.starred));
    }

    if (mEl.detailBadges) {
      const frag = document.createDocumentFragment();
      (src.labels || msg.labels || []).forEach((lb) => {
        const chip = document.createElement('span');
        chip.className = 'mail-gmail-label-chip';
        chip.textContent = lb;
        frag.appendChild(chip);
      });
      mEl.detailBadges.replaceChildren(frag);
    }

    if (mEl.detailAttachments) {
      const atts = (detail && Array.isArray(detail.attachments)) ? detail.attachments : [];
      if (atts.length > 0) {
        mEl.detailAttachments.classList.remove('hidden');
        const frag = document.createDocumentFragment();
        atts.forEach((a, idx) => {
          frag.appendChild(createAttachmentButton(src.id || msg.id, a, idx));
        });
        mEl.detailAttachments.replaceChildren(frag);
      } else {
        mEl.detailAttachments.classList.add('hidden');
        mEl.detailAttachments.innerHTML = '';
      }
    }
  }

  function renderBodyContent(detail) {
    const rawHtml = (detail && detail.htmlBody) ? String(detail.htmlBody).trim() : '';
    const rawPlain = (detail && detail.plainBody) ? String(detail.plainBody).trim() : '';
    const htmlHasVisible = Boolean(
      rawHtml && (stripHtmlToText(rawHtml).length > 0 || /<(?:img|svg|picture|video|canvas|table)\b/i.test(rawHtml))
    );
    const hasHtml = htmlHasVisible || Boolean(rawHtml && !rawPlain);
    const useHtml = mailState.bodyMode === 'html' && hasHtml;
    if (mEl.modeHtmlBtn) mEl.modeHtmlBtn.classList.toggle('active', useHtml);
    if (mEl.modeTextBtn) mEl.modeTextBtn.classList.toggle('active', !useHtml);
    if (mEl.modeDarkBtn) mEl.modeDarkBtn.classList.toggle('active', Boolean(mailState.settings.darkReader));

    if (useHtml) {
      mEl.htmlFrame.classList.remove('hidden');
      mEl.plainBody.classList.add('hidden');
      mEl.htmlFrame.srcdoc = buildSandboxedHtmlDoc(rawHtml);
    } else {
      mEl.htmlFrame.classList.add('hidden');
      mEl.htmlFrame.srcdoc = '';
      mEl.plainBody.classList.remove('hidden');
      mEl.plainBody.textContent = (detail && (detail.plainBody || stripHtmlToText(detail.htmlBody))) || '(無內文)';
    }
  }

  /**
   * 從信件主旨與內文智慧擷取日期、時間與會議連結／地點，自動填入「新增行程」表單
   */
  function extractEventPrefillFromEmail(msg, detail) {
    const bodyText = String((detail && (detail.plainBody || stripHtmlToText(detail.htmlBody))) || msg.snippet || '').slice(0, 4000);
    const fullText = `${msg.subject || ''}\n${bodyText}`;
    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const toKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

    let date = '';
    // 1. YYYY/MM/DD or YYYY-MM-DD or YYYY年M月D日
    const fullDateMatch = fullText.match(/(20\d{2})\s*[-/年]\s*(\d{1,2})\s*[-/月]\s*(\d{1,2})\s*日?/);
    if (fullDateMatch) {
      const y = Number(fullDateMatch[1]);
      const mo = Number(fullDateMatch[2]);
      const da = Number(fullDateMatch[3]);
      if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
        date = `${y}-${pad2(mo)}-${pad2(da)}`;
      }
    }
    // 2. M月D日 or M/D
    if (!date) {
      const mdMatch = fullText.match(/(?:^|[^\d])(\d{1,2})\s*月\s*(\d{1,2})\s*日/) ||
        fullText.match(/(?:日期|時間|截止|開會|會議|date|on)[:：\s]*(\d{1,2})\s*[\/\-]\s*(\d{1,2})(?!\d)/i);
      if (mdMatch) {
        const mo = Number(mdMatch[1]);
        const da = Number(mdMatch[2]);
        if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) {
          let y = now.getFullYear();
          if (now.getMonth() >= 10 && mo <= 2) y += 1;
          date = `${y}-${pad2(mo)}-${pad2(da)}`;
        }
      }
    }
    // 3. 明天 / 後天
    if (!date) {
      if (/明天|明日/.test(fullText)) {
        date = toKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
      } else if (/後天/.test(fullText)) {
        date = toKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2));
      }
    }

    // 時間擷取：HH:mm - HH:mm / 上午下午晚上 X點(半/XX分) / 單一 HH:mm
    let startTime = '';
    let endTime = '';
    const rangeMatch = fullText.match(/(?:^|[^\d])(\d{1,2}):(\d{2})\s*(?:[-~～至到–—])\s*(\d{1,2}):(\d{2})/);
    if (rangeMatch) {
      const h1 = Number(rangeMatch[1]);
      const m1 = Number(rangeMatch[2]);
      const h2 = Number(rangeMatch[3]);
      const m2 = Number(rangeMatch[4]);
      if (h1 <= 23 && m1 <= 59 && h2 <= 23 && m2 <= 59) {
        startTime = `${pad2(h1)}:${pad2(m1)}`;
        endTime = `${pad2(h2)}:${pad2(m2)}`;
      }
    }
    if (!startTime) {
      const zhTime = fullText.match(/(上午|早上|中午|下午|晚上|晚間|AM|PM)?\s*(\d{1,2})\s*(?:[:：](\d{2})|點(?:(\d{1,2})分|半)?)/i);
      if (zhTime) {
        let hh = Number(zhTime[2]);
        let mm = zhTime[3] ? Number(zhTime[3]) : (zhTime[4] ? Number(zhTime[4]) : (/半/.test(zhTime[0]) ? 30 : 0));
        const mer = (zhTime[1] || '').toUpperCase();
        if (/(下午|晚上|晚間|PM)/.test(mer) && hh < 12) hh += 12;
        if (/(上午|早上|AM)/.test(mer) && hh === 12) hh = 0;
        if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59 && (zhTime[1] || zhTime[3] || /點/.test(zhTime[0]))) {
          startTime = `${pad2(hh)}:${pad2(mm)}`;
        }
      }
    }

    // 會議連結或地點擷取
    let location = '';
    const meetRx = /https:\/\/(?:meet\.google\.com\/[a-z0-9-]+|(?:[a-z0-9-]+\.)?zoom\.us\/(?:j|my|wc|s)\/[^\s<>)"']+|teams\.(?:microsoft|live)\.com\/[^\s<>)"']+|(?:[a-z0-9-]+\.)?webex\.com\/[^\s<>)"']+|line\.me\/R\/meeting\/[^\s<>)"']+)/i;
    const meetMatch = fullText.match(meetRx);
    if (meetMatch) {
      location = meetMatch[0].replace(/[.,;:!?)\]}>]+$/, '');
    } else {
      const locMatch = fullText.match(/(?:地點|會議室|地址|Location|Venue)[:：\s]+([^\n\r]{2,60})/i);
      if (locMatch) location = locMatch[1].trim();
    }

    const isBillCue = /繳費|帳單|應繳|信用卡/.test(msg.subject || '');
    return {
      type: isBillCue ? 'bill' : 'event',
      title: msg.subject || '(無主旨)',
      date,
      startTime: isBillCue ? '' : startTime,
      endTime: isBillCue ? '' : endTime,
      allDay: !startTime,
      location,
      notes: `📧 寄件者：${msg.fromName} <${msg.fromEmail}>\n🔗 原信：${msg.webUrl || ''}\n\n${bodyText.slice(0, 380)}`
    };
  }

  /* ========================================================================
     6. Gmail 操作（已讀、星號、封存、刪除＋5秒復原、批次多選、回覆與寫信）
     ====================================================================== */

  function renderBatchBar() {
    if (!mEl.batchBar) return;
    const count = mailState.selectedIds.size;
    const show = count > 0 && !mailState.selectedId;
    mEl.batchBar.classList.toggle('hidden', !show);
    if (mEl.listView) mEl.listView.classList.toggle('has-selection', count > 0);
    if (mEl.batchCount) mEl.batchCount.textContent = `已選 ${count} 封`;
    if (mEl.batchSelectAllBtn) {
      const visible = getFilteredMessages();
      const allSelected = visible.length > 0 && visible.every((m) => mailState.selectedIds.has(m.id));
      mEl.batchSelectAllBtn.textContent = allSelected ? '取消全選' : '全選';
    }
  }

  async function undoMoveMessages(entries) {
    if (!Array.isArray(entries) || entries.length === 0) return;

    // 立即還原畫面上的信件順序與未讀計數
    const sorted = entries.slice().sort((a, b) => a.index - b.index);
    const existingIds = new Set(mailState.messages.map((m) => m.id));
    sorted.forEach(({ msg, index }) => {
      if (!existingIds.has(msg.id)) {
        const pos = Math.min(Math.max(0, index), mailState.messages.length);
        mailState.messages.splice(pos, 0, msg);
        existingIds.add(msg.id);
        if (msg.unread) mailState.unreadCount++;
      }
    });
    renderHeaderAndAccountBar();
    renderMailList();

    if (mailState.isDemoMail) {
      await saveMailCache();
      toast('↩️ 已復原信件（示範）');
      return;
    }

    try {
      if (entries.length === 1) {
        const m = entries[0].msg;
        await bridge().gasPost({ action: 'mailAction', op: 'moveToInbox', messageId: m.id, threadId: m.threadId });
      } else {
        const threadIds = Array.from(new Set(entries.map((e) => e.msg.threadId || e.msg.id).filter(Boolean)));
        await bridge().gasPost({ action: 'mailBatchAction', op: 'moveToInbox', threadIds });
      }
      mailState.folderCache.clear();
      await saveMailCache();
      toast(`↩️ 已復原 ${entries.length} 封信件回收件匣`);
    } catch (err) {
      toast(`復原失敗：${formatGmailError(err)}`, true);
      await syncGmail({ silent: true, force: true });
    }
  }

  async function executeBatchAction(op) {
    const selectedMsgs = mailState.messages
      .map((msg, index) => ({ msg, index }))
      .filter(({ msg }) => mailState.selectedIds.has(msg.id));
    if (selectedMsgs.length === 0) return;

    const count = selectedMsgs.length;
    const threadIds = Array.from(new Set(selectedMsgs.map(({ msg }) => msg.threadId || msg.id).filter(Boolean)));

    if (op === 'markRead') {
      selectedMsgs.forEach(({ msg }) => {
        if (msg.unread) {
          msg.unread = false;
          if (mailState.unreadCount > 0) mailState.unreadCount--;
        }
      });
    } else if (op === 'archive' || op === 'trash') {
      const idSet = new Set(selectedMsgs.map(({ msg }) => msg.id));
      selectedMsgs.forEach(({ msg }) => {
        if (msg.unread && mailState.unreadCount > 0) mailState.unreadCount--;
        mailState.detailCache.delete(msg.id);
      });
      mailState.messages = mailState.messages.filter((m) => !idSet.has(m.id));
    }

    mailState.selectedIds.clear();
    renderBatchBar();
    renderHeaderAndAccountBar();
    renderMailList();

    if (mailState.isDemoMail) {
      await saveMailCache();
      if (op === 'trash' || op === 'archive') {
        toast(op === 'trash' ? `🗑️ 已刪除 ${count} 封（示範）` : `📦 已封存 ${count} 封（示範）`, {
          duration: 5500,
          actionLabel: '復原',
          onAction: () => undoMoveMessages(selectedMsgs)
        });
      } else {
        toast(`✅ 已將 ${count} 封信標為已讀（示範）`);
      }
      return;
    }

    try {
      await bridge().gasPost({ action: 'mailBatchAction', op, threadIds });
      mailState.folderCache.clear();
      mailState.folderCache.set(mailState.activeFolder || 'inbox', {
        messages: mailState.messages.slice(),
        hasMore: mailState.hasMore,
        ts: Date.now()
      });
      await saveMailCache();

      if (op === 'trash' || op === 'archive') {
        toast(op === 'trash' ? `🗑️ 已將 ${count} 封信移至垃圾桶` : `📦 已封存 ${count} 封信`, {
          duration: 5500,
          actionLabel: '復原',
          onAction: () => undoMoveMessages(selectedMsgs)
        });
      } else {
        toast(`✅ 已將 ${count} 封信標為已讀`);
      }
    } catch (err) {
      toast(`批次操作失敗：${formatGmailError(err)}`, true);
      await syncGmail({ silent: true, force: true });
    }
  }

  async function performMessageAction(msg, op, { silent = false, labelName = '' } = {}) {
    const prevUnread = msg.unread;
    const prevStar = msg.starred;
    const origIndex = mailState.messages.findIndex((m) => m.id === msg.id);

    if (op === 'markRead') {
      if (msg.unread) {
        msg.unread = false;
        if (mailState.unreadCount > 0) mailState.unreadCount--;
      }
    } else if (op === 'markUnread') {
      if (!msg.unread) {
        msg.unread = true;
        mailState.unreadCount++;
      }
    } else if (op === 'star') {
      msg.starred = true;
    } else if (op === 'unstar') {
      msg.starred = false;
    } else if (op === 'archive' || op === 'trash' || op === 'markSpam') {
      if (msg.unread && mailState.unreadCount > 0) mailState.unreadCount--;
      mailState.messages = mailState.messages.filter((m) => m.id !== msg.id);
      mailState.selectedIds.delete(msg.id);
      mailState.detailCache.delete(msg.id);
      if (mailState.selectedId === msg.id) closeReaderToList();
    } else if (op === 'applyLabel' && labelName) {
      msg.labels = Array.from(new Set([...(msg.labels || []), labelName]));
    } else if (op === 'removeLabel' && labelName) {
      msg.labels = (msg.labels || []).filter((l) => l !== labelName);
    }

    renderBatchBar();
    renderHeaderAndAccountBar();
    renderMailList();
    if (mailState.selectedId === msg.id) {
      renderReaderHeader(msg, mailState.detailCache.get(msg.id));
      populateLabelDropdown(msg);
    }

    const isRemovableOp = op === 'trash' || op === 'archive' || op === 'markSpam';
    const removeLabels = {
      trash: '🗑️ 已移至垃圾桶',
      archive: '📦 已封存',
      markSpam: '🚫 已檢舉為垃圾郵件'
    };

    if (mailState.isDemoMail) {
      await saveMailCache();
      if (!silent) {
        if (isRemovableOp) {
          toast(`${removeLabels[op]}（示範）`, {
            duration: 5500,
            actionLabel: '復原',
            onAction: () => undoMoveMessages([{ msg, index: origIndex < 0 ? 0 : origIndex }])
          });
        } else {
          const names = { markRead: '已標記為已讀', markUnread: '已標記為未讀', star: '已加星號', unstar: '已取消星號', applyLabel: `已套用標籤「${labelName}」`, removeLabel: `已移除標籤「${labelName}」` };
          toast(names[op] || '已完成');
        }
      }
      return;
    }

    try {
      await bridge().gasPost({ action: 'mailAction', op, messageId: msg.id, threadId: msg.threadId, labelName });
      // 同步更新或清除其他分類快取，避免切分類時看到已刪除／已封存／狀態過期的信件
      mailState.folderCache.clear();
      mailState.folderCache.set(mailState.activeFolder || 'inbox', {
        messages: mailState.messages.slice(),
        hasMore: mailState.hasMore,
        ts: Date.now()
      });
      await saveMailCache();
      if (!silent) {
        if (isRemovableOp) {
          toast(removeLabels[op], {
            duration: 5500,
            actionLabel: '復原',
            onAction: () => undoMoveMessages([{ msg, index: origIndex < 0 ? 0 : origIndex }])
          });
        } else {
          const names = { markRead: '已標記為已讀', markUnread: '已標記為未讀', star: '已加星號', unstar: '已取消星號', applyLabel: `已套用標籤「${labelName}」`, removeLabel: `已移除標籤「${labelName}」` };
          toast(names[op] || '操作成功');
        }
      }
    } catch (err) {
      msg.unread = prevUnread;
      msg.starred = prevStar;
      if (isRemovableOp && !mailState.messages.some((m) => m.id === msg.id)) {
        const pos = origIndex < 0 ? 0 : Math.min(origIndex, mailState.messages.length);
        mailState.messages.splice(pos, 0, msg);
        if (prevUnread) mailState.unreadCount++;
      }
      renderHeaderAndAccountBar();
      renderMailList();
      toast(`操作失敗：${err.message}`, true);
    }
  }

  async function handleSnoozeEmail(preset) {
    const msg = getSelectedSummary();
    if (!msg) return;
    if (mEl.snoozeMenu) mEl.snoozeMenu.classList.add('hidden');

    const now = new Date();
    const pad2 = (n) => String(n).padStart(2, '0');
    const toKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

    let mode = 'event';
    let targetDate = '';
    let startTime = '09:00';
    let endTime = '09:30';
    let label = '';

    if (preset === 'tonight') {
      if (now.getHours() < 19) {
        targetDate = toKey(now);
        startTime = '19:00';
        endTime = '19:30';
        label = '今晚 19:00';
      } else {
        targetDate = toKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
        startTime = '09:00';
        endTime = '09:30';
        label = '明天 09:00';
      }
    } else if (preset === 'tomorrow') {
      targetDate = toKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
      startTime = '09:00';
      endTime = '09:30';
      label = '明天 09:00';
    } else if (preset === 'nextMonday') {
      const dow = now.getDay(); // 0=Sun..6=Sat
      const addDays = ((8 - dow) % 7) || 7;
      targetDate = toKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + addDays));
      startTime = '09:00';
      endTime = '09:30';
      label = `下週一（${targetDate.slice(5)}）09:00`;
    } else if (preset === 'tomorrowTask') {
      mode = 'task';
      targetDate = toKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
      label = '明天 Google Tasks 待辦';
    } else {
      return;
    }

    const detail = mailState.detailCache.get(msg.id) || msg;
    const origIndex = mailState.messages.findIndex((m) => m.id === msg.id);
    const notes = [
      `📧 寄件者：${msg.fromName} <${msg.fromEmail}>`,
      msg.webUrl ? `🔗 原信連結：${msg.webUrl}` : '',
      '',
      String(detail.plainBody || msg.snippet || '').slice(0, 320)
    ].filter(Boolean).join('\n');

    toast(`⏰ 正在排程「${label}」並封存信件…`);
    try {
      await bridge().createSnoozeReminder({
        mode,
        title: `📬 稍後處理：${msg.subject || '(無主旨)'}`,
        date: targetDate,
        startTime,
        endTime,
        notes
      });
      await performMessageAction(msg, 'archive', { silent: true });
      toast(`⏰ 已封存並排程於「${label}」提醒處理`, {
        duration: 5500,
        actionLabel: '復原信件',
        onAction: () => undoMoveMessages([{ msg, index: origIndex < 0 ? 0 : origIndex }])
      });
    } catch (err) {
      toast(`稍後處理失敗：${formatGmailError(err)}`, true);
    }
  }

  async function handleMarkAllRead() {
    if (mailState.unreadCount === 0 && !mailState.messages.some((m) => m.unread)) {
      toast('目前沒有未讀信件');
      return;
    }
    if (mailState.isDemoMail) {
      mailState.messages.forEach((m) => { m.unread = false; });
      mailState.unreadCount = 0;
      renderHeaderAndAccountBar();
      renderMailList();
      await saveMailCache();
      toast('已將全部示範信件標為已讀');
      return;
    }
    try {
      await bridge().gasPost({ action: 'mailAction', op: 'markAllRead' });
      mailState.messages.forEach((m) => { m.unread = false; });
      mailState.unreadCount = 0;
      mailState.folderCache.clear();
      renderHeaderAndAccountBar();
      renderMailList();
      await saveMailCache();
      toast('✅ 已將收件匣未讀信件全部標為已讀');
    } catch (err) {
      toast(`操作失敗：${formatGmailError(err)}`, true);
    }
  }

  /* ========================================================================
     6B. 夾帶附件讀取、回覆／全部回覆／轉寄
     ====================================================================== */

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result || '');
        const comma = str.indexOf(',');
        resolve(comma >= 0 ? str.slice(comma + 1) : str);
      };
      reader.onerror = () => reject(new Error(`無法讀取檔案 ${file.name}`));
      reader.readAsDataURL(file);
    });
  }

  function renderPendingAttachments(listArr, containerEl) {
    if (!containerEl) return;
    const frag = document.createDocumentFragment();
    listArr.forEach((att, idx) => {
      const chip = document.createElement('span');
      chip.className = 'mail-attach-pending-chip';
      const kb = Math.max(1, Math.round((att.size || 0) / 1024));
      const label = document.createElement('span');
      label.textContent = `📎 ${att.name} (${kb} KB)`;
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.textContent = '×';
      rmBtn.title = '移除此附件';
      rmBtn.addEventListener('click', () => {
        listArr.splice(idx, 1);
        renderPendingAttachments(listArr, containerEl);
      });
      chip.appendChild(label);
      chip.appendChild(rmBtn);
      frag.appendChild(chip);
    });
    containerEl.replaceChildren(frag);
  }

  async function addPendingAttachments(fileList, targetArr, containerEl) {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;
    const maxFiles = 3;
    const maxTotalBytes = 6 * 1024 * 1024;
    let currentBytes = targetArr.reduce((sum, f) => sum + (f.size || 0), 0);

    for (const file of files) {
      if (targetArr.length >= maxFiles) {
        toast(`最多可夾帶 ${maxFiles} 個附件`, true);
        break;
      }
      if (currentBytes + file.size > maxTotalBytes) {
        toast(`「${file.name}」超過 6 MB 總大小上限，已略過`, true);
        continue;
      }
      try {
        const base64 = await readFileAsBase64(file);
        targetArr.push({
          name: file.name,
          contentType: file.type || 'application/octet-stream',
          size: file.size,
          base64
        });
        currentBytes += file.size;
      } catch (err) {
        toast(err.message, true);
      }
    }
    renderPendingAttachments(targetArr, containerEl);
  }

  function setReplyMode(mode) {
    const valid = ['reply', 'replyAll', 'forward'].includes(mode) ? mode : 'reply';
    mailState.replyMode = valid;
    const msg = getSelectedSummary();
    const detail = msg ? (mailState.detailCache.get(msg.id) || msg) : null;

    if (mEl.replyModeBtns) {
      mEl.replyModeBtns.forEach((btn) => {
        btn.classList.toggle('active', btn.dataset.replyMode === valid);
      });
    }
    if (mEl.replyToInput) {
      mEl.replyToInput.classList.toggle('hidden', valid !== 'forward');
    }
    if (mEl.replyTargetLabel && detail) {
      if (valid === 'forward') {
        mEl.replyTargetLabel.textContent = `轉寄主旨：Fwd: ${detail.subject || '(無主旨)'}`;
      } else if (valid === 'replyAll') {
        const extra = detail.cc ? ` + Cc: ${detail.cc}` : '';
        mEl.replyTargetLabel.textContent = `全部回覆給：${detail.fromName}${extra}`;
      } else {
        mEl.replyTargetLabel.textContent = `回覆給：${detail.fromName} <${detail.replyTo || detail.fromEmail}>`;
      }
    }
    if (mEl.replySendBtn) {
      mEl.replySendBtn.textContent = valid === 'forward'
        ? '立即轉寄'
        : (valid === 'replyAll' ? '傳送全部回覆' : '傳送回覆');
    }
  }

  function openReplyBox(mode = 'reply') {
    const msg = getSelectedSummary();
    if (!msg) return;
    if (mEl.replyBox) mEl.replyBox.classList.remove('hidden');
    setReplyMode(mode);
    if (mode === 'forward' && mEl.replyToInput) {
      mEl.replyToInput.focus();
    } else if (mEl.replyTextarea) {
      mEl.replyTextarea.focus();
    }
  }

  async function handleSendReply() {
    const msg = getSelectedSummary();
    if (!msg) return;
    const mode = mailState.replyMode || 'reply';
    const text = (mEl.replyTextarea ? mEl.replyTextarea.value : '').trim();
    const to = (mEl.replyToInput ? mEl.replyToInput.value : '').trim();
    const cc = (mEl.replyCcInput ? mEl.replyCcInput.value : '').trim();

    if (mode === 'forward') {
      if (!to) {
        toast('請輸入轉寄收件人的 Email', true);
        if (mEl.replyToInput) mEl.replyToInput.focus();
        return;
      }
    } else if (!text) {
      toast('請輸入回覆內容', true);
      return;
    }

    const prevBtnText = mEl.replySendBtn.textContent;
    mEl.replySendBtn.disabled = true;
    mEl.replySendBtn.textContent = '傳送中…';
    try {
      const attachments = mailState.replyAttachments.map(({ name, contentType, base64 }) => ({ name, contentType, base64 }));
      if (mailState.isDemoMail) {
        const modeName = mode === 'forward' ? '轉寄' : (mode === 'replyAll' ? '全部回覆' : '回覆');
        toast(`✉️ 示範模式：已模擬${modeName}${attachments.length ? `（含 ${attachments.length} 個附件）` : ''}`);
      } else {
        const payload = {
          action: 'sendMail',
          mode,
          cc,
          body: text,
          attachments
        };
        if (mode === 'forward') {
          payload.forwardMessageId = msg.id;
          payload.to = to;
        } else {
          payload.replyToMessageId = msg.id;
        }
        await bridge().gasPost(payload);
        const modeName = mode === 'forward' ? '轉寄' : (mode === 'replyAll' ? '全部回覆' : '回覆');
        toast(`✅ 已透過 Gmail 傳送${modeName}${attachments.length ? `（含 ${attachments.length} 個附件）` : ''}`);
      }
      if (mEl.replyTextarea) mEl.replyTextarea.value = '';
      if (mEl.replyToInput) mEl.replyToInput.value = '';
      if (mEl.replyCcInput) mEl.replyCcInput.value = '';
      mailState.replyAttachments = [];
      renderPendingAttachments(mailState.replyAttachments, mEl.replyAttachList);
      mEl.replyBox.classList.add('hidden');
    } catch (err) {
      toast(`傳送失敗：${formatGmailError(err)}`, true);
    } finally {
      mEl.replySendBtn.disabled = false;
      mEl.replySendBtn.textContent = prevBtnText;
    }
  }

  function openComposeModal() {
    mailState.composeAttachments = [];
    renderPendingAttachments(mailState.composeAttachments, mEl.composeAttachList);
    if (mEl.composeModal) mEl.composeModal.classList.remove('hidden');
    if (mEl.composeToInput) mEl.composeToInput.focus();
  }

  /* ========================================================================
     7. 介面渲染（Checker Plus 帳號條、原生標籤列、滿寬圓角卡片）
     ====================================================================== */

  function renderHeaderAndAccountBar() {
    const unread = mailState.unreadCount || 0;
    if (mEl.mailNavUnreadBadge) {
      mEl.mailNavUnreadBadge.textContent = unread > 99 ? '99+' : String(unread);
      mEl.mailNavUnreadBadge.classList.toggle('hidden', unread <= 0);
    }
    if (mEl.accountLabel) {
      const label = mailState.accountEmail || 'Gmail';
      mEl.accountLabel.textContent = unread > 0 ? `${label} (${unread})` : label;
    }
    if (mEl.mailSyncMeta) {
      if (mailState.isSyncing) mEl.mailSyncMeta.textContent = '同步中…';
      else if (mailState.isDemoMail) mEl.mailSyncMeta.textContent = '示範';
      else if (mailState.lastSyncAt) {
        const t = new Date(mailState.lastSyncAt);
        mEl.mailSyncMeta.textContent = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
      }
    }
  }

  function renderUserLabelsBar() {
    if (!mEl.userLabelsOptGroup) return;
    const frag = document.createDocumentFragment();
    const labels = mailState.gmailUserLabels || [];
    if (labels.length === 0) {
      const emptyOpt = document.createElement('option');
      emptyOpt.disabled = true;
      emptyOpt.textContent = '（尚未建立自訂標籤）';
      frag.appendChild(emptyOpt);
    } else {
      labels.forEach((lb) => {
        const opt = document.createElement('option');
        opt.value = `label:${lb.name}`;
        opt.textContent = lb.unreadCount > 0 ? `🏷️ ${lb.name} (${lb.unreadCount})` : `🏷️ ${lb.name}`;
        frag.appendChild(opt);
      });
    }
    mEl.userLabelsOptGroup.replaceChildren(frag);
    syncMoreFolderSelectUI();
  }

  function syncMoreFolderSelectUI() {
    if (!mEl.moreFolderSelect) return;
    const primaryTabs = new Set(['inbox', 'unread', 'primary', 'starred', 'promotions']);
    if (primaryTabs.has(mailState.activeFolder)) {
      mEl.moreFolderSelect.value = '';
      mEl.moreFolderSelect.classList.remove('active-more');
    } else {
      mEl.moreFolderSelect.value = mailState.activeFolder;
      mEl.moreFolderSelect.classList.add('active-more');
    }
  }

  function selectMailFolder(folderKey) {
    mailState.activeFolder = folderKey;
    mailState.selectedIds.clear();
    renderBatchBar();
    if (mailState.selectedId) closeReaderToList();
    mEl.folderBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mailFolder === folderKey);
    });
    syncMoreFolderSelectUI();
    if (mailState.isDemoMail) {
      mailState.hasMore = false;
      renderMailList();
      return;
    }

    // 1. 優先秒開該分類的記憶體快取（45 秒內免重打 GAS；超過 45 秒先顯示快取再背景更新）
    const cached = mailState.folderCache.get(folderKey);
    if (cached && Array.isArray(cached.messages)) {
      mailState.messages = cached.messages;
      mailState.hasMore = Boolean(cached.hasMore);
      renderMailList();
      if (Date.now() - cached.ts < FOLDER_CACHE_TTL_MS && !mailState.searchQuery.trim()) {
        return;
      }
      syncGmail({ silent: true });
      return;
    }

    // 2. 尚未快取「未讀／星號」時，先從收件匣快取即時過濾預覽，同時背景抓取完整清單
    mailState.hasMore = false;
    const inboxCached = mailState.folderCache.get('inbox');
    if (inboxCached && Array.isArray(inboxCached.messages)) {
      if (folderKey === 'unread') {
        mailState.messages = inboxCached.messages.filter((m) => m.unread);
        renderMailList();
      } else if (folderKey === 'starred') {
        mailState.messages = inboxCached.messages.filter((m) => m.starred);
        renderMailList();
      }
    }

    syncGmail({ silent: true });
  }

  function renderStatusBanner() {
    if (!mEl.statusBanner || !mEl.statusBannerText) return;
    if (mailState.isDemoMail) {
      mEl.statusBanner.classList.remove('hidden');
      mEl.statusBannerText.innerHTML = '目前為<strong>Gmail 預覽示範</strong>，綁定 Google Apps Script 後即可收發真實信件';
    } else if (mailState.syncError) {
      mEl.statusBanner.classList.remove('hidden');
      mEl.statusBannerText.textContent = `⚠️ ${mailState.syncError}`;
    } else {
      mEl.statusBanner.classList.add('hidden');
    }
  }

  function getFilteredMessages() {
    const q = mailState.searchQuery.trim().toLowerCase();
    return mailState.messages.filter((m) => {
      if (mailState.isDemoMail) {
        if (mailState.activeFolder === 'unread' && !m.unread) return false;
        if (mailState.activeFolder === 'starred' && !m.starred) return false;
        if (mailState.activeFolder === 'important' && !m.important) return false;
        if (mailState.activeFolder.startsWith('label:')) {
          const lb = mailState.activeFolder.slice(6);
          if (!(m.labels || []).includes(lb)) return false;
        }
      }
      if (q) {
        const hay = `${m.fromName} ${m.fromEmail} ${m.subject} ${m.snippet}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderMailSkeleton(count = 5) {
    if (!mEl.listContainer) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < count; i++) {
      const card = document.createElement('div');
      card.className = 'mail-skeleton-card';
      card.setAttribute('aria-hidden', 'true');
      card.innerHTML =
        '<div class="skel-avatar"></div>' +
        '<div class="skel-body">' +
          '<div class="skel-line w-40 h-lg"></div>' +
          '<div class="skel-line w-75"></div>' +
          '<div class="skel-line w-95"></div>' +
        '</div>';
      frag.appendChild(card);
    }
    mEl.listContainer.replaceChildren(frag);
  }

  function renderMailList() {
    if (!mEl.listContainer) return;
    const filtered = getFilteredMessages();
    if (mailState.focusedIndex >= filtered.length) {
      mailState.focusedIndex = filtered.length - 1;
    }
    const frag = document.createDocumentFragment();

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'mail-empty-box';

      const icon = document.createElement('div');
      icon.className = 'mail-empty-icon';
      icon.textContent = mailState.syncError ? '⚠️' : '📭';

      const title = document.createElement('div');
      title.className = 'mail-empty-title';
      title.textContent = mailState.syncError ? 'Gmail 尚未完成連線' : '這個分類目前沒有信件';

      const sub = document.createElement('div');
      sub.className = 'mail-empty-sub';
      sub.textContent = mailState.syncError || '試試切換上方的 Gmail 分類／標籤，或點右上角 ↻ 重新同步';

      empty.appendChild(icon);
      empty.appendChild(title);
      empty.appendChild(sub);

      if (mailState.syncError) {
        const cfgBtn = document.createElement('button');
        cfgBtn.type = 'button';
        cfgBtn.className = 'mail-action-chip accent';
        cfgBtn.style.marginTop = '8px';
        cfgBtn.textContent = '⚙️ 開啟郵件設定與升級說明';
        cfgBtn.addEventListener('click', () => bridge().openSettings('mail'));
        empty.appendChild(cfgBtn);
      }
      frag.appendChild(empty);
      mEl.listContainer.replaceChildren(frag);
      return;
    }

    filtered.forEach((m, idx) => {
      const isSelected = mailState.selectedIds.has(m.id);
      const isKbFocus = idx === mailState.focusedIndex;
      const card = document.createElement('div');
      card.className = `mail-card${m.unread ? '' : ' is-read'}${isSelected ? ' is-selected' : ''}${isKbFocus ? ' is-kb-focus' : ''}`;
      card.dataset.mailIdx = String(idx);
      card.setAttribute('role', 'button');
      card.tabIndex = 0;

      const avInfo = getAvatarInfo(m.fromName || m.fromEmail);
      const avatarWrap = document.createElement('div');
      avatarWrap.className = 'mail-avatar-wrap';
      avatarWrap.title = isSelected ? '取消勾選' : '勾選以批次操作';
      avatarWrap.addEventListener('click', (e) => {
        e.stopPropagation();
        if (mailState.selectedIds.has(m.id)) {
          mailState.selectedIds.delete(m.id);
        } else {
          mailState.selectedIds.add(m.id);
        }
        renderBatchBar();
        renderMailList();
      });

      const avatar = document.createElement('div');
      avatar.className = 'mail-avatar';
      avatar.style.background = avInfo.bg;
      avatar.textContent = avInfo.char;
      avatar.setAttribute('aria-hidden', 'true');

      const checkOverlay = document.createElement('div');
      checkOverlay.className = 'mail-card-check';
      checkOverlay.textContent = isSelected ? '✓' : '';
      checkOverlay.setAttribute('aria-hidden', 'true');

      avatarWrap.appendChild(avatar);
      avatarWrap.appendChild(checkOverlay);

      const body = document.createElement('div');
      body.className = 'mail-card-body';

      const top = document.createElement('div');
      top.className = 'mail-card-top';

      const senderRow = document.createElement('div');
      senderRow.className = 'mail-card-sender-row';

      const sender = document.createElement('span');
      sender.className = 'mail-card-sender';
      sender.textContent = m.fromName || m.fromEmail || '(未知寄件者)';
      senderRow.appendChild(sender);

      if (Number(m.messageCount) > 1) {
        const cntPill = document.createElement('span');
        cntPill.className = 'mail-thread-count-pill';
        cntPill.title = `此討論串共有 ${m.messageCount} 封往來信件`;
        cntPill.textContent = String(m.messageCount);
        senderRow.appendChild(cntPill);
      }

      (m.labels || []).slice(0, 2).forEach((lb) => {
        const lbChip = document.createElement('span');
        lbChip.className = 'mail-gmail-label-chip';
        lbChip.textContent = lb;
        senderRow.appendChild(lbChip);
      });

      const dateSpan = document.createElement('span');
      dateSpan.className = 'mail-card-date';
      dateSpan.textContent = formatCheckerDate(m.date);

      top.appendChild(senderRow);
      top.appendChild(dateSpan);

      const subjRow = document.createElement('div');
      subjRow.className = 'mail-card-subject-row';
      const subj = document.createElement('div');
      subj.className = 'mail-card-subject';
      subj.textContent = m.subject || '(無主旨)';
      subjRow.appendChild(subj);
      if (m.hasAttachments) {
        const att = document.createElement('span');
        att.className = 'mail-gmail-label-chip';
        att.textContent = '📎';
        subjRow.appendChild(att);
      }

      const bottom = document.createElement('div');
      bottom.className = 'mail-card-bottom';

      const snippet = document.createElement('div');
      snippet.className = 'mail-card-snippet';
      snippet.textContent = m.snippet || '(無預覽文字)';

      const side = document.createElement('div');
      side.className = 'mail-card-side-actions';

      const hoverBar = document.createElement('div');
      hoverBar.className = 'mail-card-hover-bar';

      const readQuick = document.createElement('button');
      readQuick.type = 'button';
      readQuick.className = 'mail-hover-act-btn';
      readQuick.title = m.unread ? '標為已讀 (U)' : '標為未讀 (U)';
      readQuick.setAttribute('aria-label', readQuick.title);
      readQuick.innerHTML = m.unread
        ? '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.2 10.5l3.6 3.6 8-8.2"/></svg>'
        : '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.8" y="4.5" width="14.4" height="11" rx="2"/><path d="M3.8 6l6.2 4.6L16.2 6"/></svg>';
      readQuick.addEventListener('click', (e) => {
        e.stopPropagation();
        performMessageAction(m, m.unread ? 'markRead' : 'markUnread');
      });

      const archQuick = document.createElement('button');
      archQuick.type = 'button';
      archQuick.className = 'mail-hover-act-btn';
      archQuick.title = '封存 (E)';
      archQuick.setAttribute('aria-label', '封存');
      archQuick.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="2.8" y="3.5" width="14.4" height="3.6" rx="1"/><path d="M4.2 7.1v8.2a1.4 1.4 0 0 0 1.4 1.4h8.8a1.4 1.4 0 0 0 1.4-1.4V7.1"/><path d="M8.2 10.6h3.6"/></svg>';
      archQuick.addEventListener('click', (e) => {
        e.stopPropagation();
        performMessageAction(m, 'archive');
      });

      const delQuick = document.createElement('button');
      delQuick.type = 'button';
      delQuick.className = 'mail-hover-act-btn danger';
      delQuick.title = '刪除 (#)';
      delQuick.setAttribute('aria-label', '刪除');
      delQuick.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 5.5h13"/><path d="M7.5 5.5V4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.5"/><path d="M5.2 5.5l.8 10.3a1.4 1.4 0 0 0 1.4 1.2h5.2a1.4 1.4 0 0 0 1.4-1.2l.8-10.3"/></svg>';
      delQuick.addEventListener('click', (e) => {
        e.stopPropagation();
        performMessageAction(m, 'trash');
      });

      hoverBar.appendChild(readQuick);
      hoverBar.appendChild(archQuick);
      hoverBar.appendChild(delQuick);

      const starBtn = document.createElement('button');
      starBtn.type = 'button';
      starBtn.className = `mail-star-btn${m.starred ? ' starred' : ''}`;
      starBtn.title = m.starred ? '取消星號' : '加上星號';
      starBtn.textContent = m.starred ? '★' : '☆';
      starBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        performMessageAction(m, m.starred ? 'unstar' : 'star');
      });

      side.appendChild(hoverBar);
      side.appendChild(starBtn);

      bottom.appendChild(snippet);
      bottom.appendChild(side);

      body.appendChild(top);
      body.appendChild(subjRow);
      body.appendChild(bottom);

      card.appendChild(avatarWrap);
      card.appendChild(body);

      card.addEventListener('click', () => openFullEmail(m));
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openFullEmail(m);
        }
      });

      frag.appendChild(card);
    });

    if (mailState.hasMore && !mailState.isDemoMail) {
      const moreWrap = document.createElement('div');
      moreWrap.className = 'mail-load-more-wrap';
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'mail-load-more-btn';
      moreBtn.disabled = mailState.isLoadingMore;
      moreBtn.textContent = mailState.isLoadingMore ? '載入更多信件中…' : '載入更多信件（+20 封）';
      moreBtn.addEventListener('click', () => {
        syncGmail({ silent: true, append: true });
      });
      moreWrap.appendChild(moreBtn);
      frag.appendChild(moreWrap);
    }

    mEl.listContainer.replaceChildren(frag);
  }

  function setAppView(view) {
    const target = view === 'mail' ? 'mail' : 'calendar';
    mailState.view = target;
    if (mEl.appShell) mEl.appShell.dataset.view = target;
    if (mEl.viewTabCalendar) {
      mEl.viewTabCalendar.classList.toggle('active', target === 'calendar');
      mEl.viewTabCalendar.setAttribute('aria-selected', String(target === 'calendar'));
    }
    if (mEl.viewTabMail) {
      mEl.viewTabMail.classList.toggle('active', target === 'mail');
      mEl.viewTabMail.setAttribute('aria-selected', String(target === 'mail'));
    }
    if (mEl.calendarHeaderNav) mEl.calendarHeaderNav.classList.toggle('hidden', target === 'mail');
    if (mEl.mailHeaderTitle) mEl.mailHeaderTitle.classList.toggle('hidden', target !== 'mail');
    if (mEl.mailWorkspace) mEl.mailWorkspace.classList.toggle('hidden', target !== 'mail');

    if (target === 'mail') {
      renderHeaderAndAccountBar();
      renderUserLabelsBar();
      renderMailList();
      renderStatusBanner();
      if (
        !mailState.lastSyncAt ||
        mailState.messages.length === 0 ||
        Boolean(mailState.syncError) ||
        Date.now() - mailState.lastSyncAt > 3 * 60 * 1000
      ) {
        syncGmail({ silent: true });
      }
    } else {
      if (mEl.htmlFrame) mEl.htmlFrame.srcdoc = '';
    }
  }

  /* ========================================================================
     8. 設定頁與事件綁定
     ====================================================================== */

  function populateMailSettingsUI() {
    const s = mailState.settings;
    if (mEl.gmailEnabledToggle) mEl.gmailEnabledToggle.checked = s.gmailEnabled !== false;
    if (mEl.mailNotifToggle) mEl.mailNotifToggle.checked = s.desktopMailNotif !== false;
    if (mEl.gmailStatusText) {
      const b = bridge();
      if (b && b.isGasConfigured()) {
        mEl.gmailStatusText.textContent = '✅ 已偵測到 Google Apps Script 連線（請確認 Code.gs 已升級至 v2.5.0 並點上方「🧪 測試 Gmail 收信」）';
        mEl.gmailStatusText.className = 'helper-text ok';
      } else {
        mEl.gmailStatusText.textContent = 'ℹ️ 請先至「🔗 日曆」分頁填寫 GAS Web App 網址與 API Token，即可自動啟用 Gmail。';
        mEl.gmailStatusText.className = 'helper-text';
      }
    }
  }

  async function saveMailSettingsFromUI() {
    if (mEl.gmailEnabledToggle) mailState.settings.gmailEnabled = mEl.gmailEnabledToggle.checked;
    if (mEl.mailNotifToggle) mailState.settings.desktopMailNotif = mEl.mailNotifToggle.checked;
    await mailStorageSet(STORAGE_KEY_MAIL_SETTINGS, mailState.settings);
    if (mailState.view === 'mail') syncGmail({ silent: true });
  }

  function bindMailEvents() {
    if (mEl.viewTabCalendar) mEl.viewTabCalendar.addEventListener('click', () => setAppView('calendar'));
    if (mEl.viewTabMail) mEl.viewTabMail.addEventListener('click', () => setAppView('mail'));

    mEl.folderBtns.forEach((btn) => {
      btn.addEventListener('click', () => selectMailFolder(btn.dataset.mailFolder || 'inbox'));
    });

    if (mEl.moreFolderSelect) {
      mEl.moreFolderSelect.addEventListener('change', () => {
        const val = mEl.moreFolderSelect.value;
        if (!val) return;
        if (val === '__open_filters__') {
          window.open('https://mail.google.com/mail/u/0/#settings/filters', '_blank', 'noopener,noreferrer');
          syncMoreFolderSelectUI();
          return;
        }
        selectMailFolder(val);
      });
    }

    if (mEl.toggleSearchBtn && mEl.searchBar) {
      mEl.toggleSearchBtn.addEventListener('click', () => {
        const willOpen = mEl.searchBar.classList.contains('hidden');
        mEl.searchBar.classList.toggle('hidden', !willOpen);
        if (willOpen && mEl.searchInput) mEl.searchInput.focus();
      });
    }

    if (mEl.searchInput) {
      mEl.searchInput.addEventListener('input', () => {
        mailState.searchQuery = mEl.searchInput.value;
        if (mEl.clearSearchBtn) mEl.clearSearchBtn.classList.toggle('hidden', !mailState.searchQuery.trim());
        renderMailList();
      });
      mEl.searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          syncGmail({ q: mEl.searchInput.value.trim() });
        }
      });
    }
    if (mEl.remoteSearchBtn) {
      mEl.remoteSearchBtn.addEventListener('click', () => syncGmail({ q: (mEl.searchInput ? mEl.searchInput.value : '').trim() }));
    }
    if (mEl.clearSearchBtn) {
      mEl.clearSearchBtn.addEventListener('click', () => {
        if (mEl.searchInput) mEl.searchInput.value = '';
        mailState.searchQuery = '';
        mEl.clearSearchBtn.classList.add('hidden');
        syncGmail({ silent: true, q: '' });
      });
    }

    if (mEl.smartCleanBtn) mEl.smartCleanBtn.addEventListener('click', openSmartCleanModal);
    if (mEl.markAllReadBtn) mEl.markAllReadBtn.addEventListener('click', handleMarkAllRead);
    if (mEl.syncBtn) mEl.syncBtn.addEventListener('click', () => syncGmail({ force: true }));
    if (mEl.fabComposeBtn) mEl.fabComposeBtn.addEventListener('click', openComposeModal);
    if (mEl.openSettingsBannerBtn) mEl.openSettingsBannerBtn.addEventListener('click', () => bridge().openSettings('mail'));

    // 批次多選操作列
    if (mEl.batchSelectAllBtn) {
      mEl.batchSelectAllBtn.addEventListener('click', () => {
        const visible = getFilteredMessages();
        const allSelected = visible.length > 0 && visible.every((m) => mailState.selectedIds.has(m.id));
        if (allSelected) {
          mailState.selectedIds.clear();
        } else {
          visible.forEach((m) => mailState.selectedIds.add(m.id));
        }
        renderBatchBar();
        renderMailList();
      });
    }
    if (mEl.batchReadBtn) mEl.batchReadBtn.addEventListener('click', () => executeBatchAction('markRead'));
    if (mEl.batchArchiveBtn) mEl.batchArchiveBtn.addEventListener('click', () => executeBatchAction('archive'));
    if (mEl.batchTrashBtn) mEl.batchTrashBtn.addEventListener('click', () => executeBatchAction('trash'));
    if (mEl.batchCancelBtn) {
      mEl.batchCancelBtn.addEventListener('click', () => {
        mailState.selectedIds.clear();
        renderBatchBar();
        renderMailList();
      });
    }

    const urlParams = new URLSearchParams(window.location.search);
    if (mEl.openSidePanelBtn && urlParams.get('shellMode') === 'popup' && !window.AndroidBridge) {
      mEl.openSidePanelBtn.classList.remove('hidden');
      mEl.openSidePanelBtn.addEventListener('click', () => {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'SMARTCAL_OPEN_SIDEPANEL' }, '*');
        }
      });
    }

    if (mEl.readerBackBtn) mEl.readerBackBtn.addEventListener('click', closeReaderToList);

    // 閱讀器操作
    if (mEl.actReadBtn) {
      mEl.actReadBtn.addEventListener('click', () => {
        const msg = getSelectedSummary();
        if (msg) performMessageAction(msg, msg.unread ? 'markRead' : 'markUnread');
      });
    }
    if (mEl.actStarBtn) {
      mEl.actStarBtn.addEventListener('click', () => {
        const msg = getSelectedSummary();
        if (msg) performMessageAction(msg, msg.starred ? 'unstar' : 'star');
      });
    }
    if (mEl.actArchiveBtn) {
      mEl.actArchiveBtn.addEventListener('click', () => {
        const msg = getSelectedSummary();
        if (msg) performMessageAction(msg, 'archive');
      });
    }
    if (mEl.actSpamBtn) {
      mEl.actSpamBtn.addEventListener('click', () => {
        closeReaderMenus();
        const msg = getSelectedSummary();
        if (msg) performMessageAction(msg, 'markSpam');
      });
    }
    if (mEl.actTrashBtn) {
      mEl.actTrashBtn.addEventListener('click', () => {
        closeReaderMenus();
        const msg = getSelectedSummary();
        if (msg) performMessageAction(msg, 'trash');
      });
    }
    if (mEl.labelSelect) {
      mEl.labelSelect.addEventListener('click', (e) => e.stopPropagation());
      mEl.labelSelect.addEventListener('change', () => {
        const labelName = mEl.labelSelect.value;
        mEl.labelSelect.value = '';
        closeReaderMenus();
        const msg = getSelectedSummary();
        if (!msg || !labelName) return;
        const hasLabel = (msg.labels || []).includes(labelName);
        performMessageAction(msg, hasLabel ? 'removeLabel' : 'applyLabel', { labelName });
      });
    }
    if (mEl.actReplyBtn) {
      mEl.actReplyBtn.addEventListener('click', () => {
        closeReaderMenus();
        openReplyBox('reply');
      });
    }
    if (mEl.actForwardBtn) {
      mEl.actForwardBtn.addEventListener('click', () => {
        closeReaderMenus();
        openReplyBox('forward');
      });
    }
    if (mEl.actOpenWebBtn) {
      mEl.actOpenWebBtn.addEventListener('click', () => closeReaderMenus());
    }

    // 稍後處理（Snooze）與更多動作（⋯）互斥浮出選單
    if (mEl.actSnoozeBtn && mEl.snoozeMenu) {
      mEl.actSnoozeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = mEl.snoozeMenu.classList.contains('hidden');
        closeReaderMenus();
        if (willOpen) mEl.snoozeMenu.classList.remove('hidden');
      });
    }
    if (mEl.actMoreBtn && mEl.readerMoreMenu) {
      mEl.actMoreBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const willOpen = mEl.readerMoreMenu.classList.contains('hidden');
        closeReaderMenus();
        if (willOpen) {
          mEl.readerMoreMenu.classList.remove('hidden');
          mEl.actMoreBtn.setAttribute('aria-expanded', 'true');
        }
      });
    }
    document.addEventListener('click', (e) => {
      const inSnooze = mEl.snoozeMenu && (mEl.snoozeMenu.contains(e.target) || (mEl.actSnoozeBtn && mEl.actSnoozeBtn.contains(e.target)));
      const inMore = mEl.readerMoreMenu && (mEl.readerMoreMenu.contains(e.target) || (mEl.actMoreBtn && mEl.actMoreBtn.contains(e.target)));
      if (!inSnooze && !inMore) {
        closeReaderMenus();
      }
    });
    mEl.snoozeOpts.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeReaderMenus();
        handleSnoozeEmail(btn.dataset.snooze);
      });
    });

    if (mEl.actToEventBtn) {
      mEl.actToEventBtn.addEventListener('click', () => {
        closeReaderMenus();
        const msg = getSelectedSummary();
        if (!msg) return;
        const detail = mailState.detailCache.get(msg.id) || msg;
        const prefill = extractEventPrefillFromEmail(msg, detail);
        bridge().openAddModalWithPrefill(prefill);
        const cues = [];
        if (prefill.date) cues.push(prefill.date);
        if (prefill.startTime) cues.push(prefill.startTime);
        if (prefill.location) cues.push('地點／會議連結');
        if (cues.length > 0) {
          toast(`✨ 已自動帶入：${cues.join(' · ')}`);
        }
      });
    }

    if (mEl.actToTaskBtn) {
      mEl.actToTaskBtn.addEventListener('click', () => {
        closeReaderMenus();
        const msg = getSelectedSummary();
        if (!msg) return;
        const detail = mailState.detailCache.get(msg.id) || msg;
        const prefill = extractEventPrefillFromEmail(msg, detail);
        bridge().openAddModalWithPrefill({
          type: 'task',
          title: `處理信件：${msg.subject}`,
          date: prefill.date || '',
          notes: prefill.notes
        });
      });
    }

    if (mEl.modeHtmlBtn) {
      mEl.modeHtmlBtn.addEventListener('click', () => {
        mailState.bodyMode = 'html';
        const msg = getSelectedSummary();
        if (msg) renderBodyContent(mailState.detailCache.get(msg.id) || msg);
      });
    }
    if (mEl.modeTextBtn) {
      mEl.modeTextBtn.addEventListener('click', () => {
        mailState.bodyMode = 'text';
        const msg = getSelectedSummary();
        if (msg) renderBodyContent(mailState.detailCache.get(msg.id) || msg);
      });
    }
    if (mEl.modeDarkBtn) {
      mEl.modeDarkBtn.addEventListener('click', async () => {
        mailState.settings.darkReader = !mailState.settings.darkReader;
        await mailStorageSet(STORAGE_KEY_MAIL_SETTINGS, mailState.settings);
        const msg = getSelectedSummary();
        if (msg) renderBodyContent(mailState.detailCache.get(msg.id) || msg);
        toast(mailState.settings.darkReader ? '🌙 已開啟深色護眼內文模式' : '☀️ 已切回原色內文模式');
      });
    }

    // 回覆 / 全部回覆 / 轉寄模式切換與附件挑選
    mEl.replyModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => setReplyMode(btn.dataset.replyMode));
    });
    if (mEl.replyAttachInput) {
      mEl.replyAttachInput.addEventListener('change', async (e) => {
        await addPendingAttachments(e.target.files, mailState.replyAttachments, mEl.replyAttachList);
        e.target.value = '';
      });
    }
    if (mEl.replyCancelBtn) {
      mEl.replyCancelBtn.addEventListener('click', () => {
        mEl.replyBox.classList.add('hidden');
        mailState.replyAttachments = [];
        renderPendingAttachments(mailState.replyAttachments, mEl.replyAttachList);
      });
    }
    if (mEl.replySendBtn) mEl.replySendBtn.addEventListener('click', handleSendReply);

    // 智慧整理彈窗
    const closeClean = () => mEl.cleanModal && mEl.cleanModal.classList.add('hidden');
    if (mEl.closeCleanModalBtn) mEl.closeCleanModalBtn.addEventListener('click', closeClean);
    if (mEl.cancelCleanBtn) mEl.cancelCleanBtn.addEventListener('click', closeClean);
    if (mEl.cleanModal) {
      mEl.cleanModal.addEventListener('click', (e) => {
        if (e.target === mEl.cleanModal) closeClean();
      });
    }
    if (mEl.runCleanConfirmBtn) mEl.runCleanConfirmBtn.addEventListener('click', executeSmartClean);
    if (mEl.cleanTrashDaysSelect) {
      mEl.cleanTrashDaysSelect.addEventListener('click', (e) => e.stopPropagation());
      mEl.cleanTrashDaysSelect.addEventListener('change', async (e) => {
        e.stopPropagation();
        const days = Number(mEl.cleanTrashDaysSelect.value) || 14;
        mailState.settings.trashAfterDays = days;
        await mailStorageSet(STORAGE_KEY_MAIL_SETTINGS, mailState.settings);
        openSmartCleanModal();
      });
    }

    // 撰寫新信彈窗
    const closeCompose = () => {
      if (mEl.composeModal) mEl.composeModal.classList.add('hidden');
    };
    if (mEl.closeComposeModalBtn) mEl.closeComposeModalBtn.addEventListener('click', closeCompose);
    if (mEl.cancelComposeBtn) mEl.cancelComposeBtn.addEventListener('click', closeCompose);
    if (mEl.composeModal) {
      mEl.composeModal.addEventListener('click', (e) => {
        if (e.target === mEl.composeModal) closeCompose();
      });
    }
    if (mEl.composeAttachInput) {
      mEl.composeAttachInput.addEventListener('change', async (e) => {
        await addPendingAttachments(e.target.files, mailState.composeAttachments, mEl.composeAttachList);
        e.target.value = '';
      });
    }
    if (mEl.composeForm) {
      mEl.composeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const to = mEl.composeToInput.value.trim();
        const cc = mEl.composeCcInput.value.trim();
        const subject = mEl.composeSubjectInput.value.trim();
        const body = mEl.composeBodyInput.value.trim();
        if (!to || !body) return;

        const attachments = mailState.composeAttachments.map(({ name, contentType, base64 }) => ({
          name,
          contentType,
          base64
        }));

        mEl.sendComposeBtn.disabled = true;
        mEl.sendComposeBtn.textContent = '寄出中…';
        try {
          if (mailState.isDemoMail) {
            toast('✉️ 示範模式：已模擬透過 Gmail 寄出信件');
          } else {
            await bridge().gasPost({
              action: 'sendMail',
              mode: 'compose',
              to,
              cc,
              subject,
              body,
              attachments
            });
            const attachHint = attachments.length ? `（含 ${attachments.length} 個附件）` : '';
            toast(`✅ 已透過 Gmail 寄出信件${attachHint}`);
          }
          mEl.composeForm.reset();
          mailState.composeAttachments = [];
          renderPendingAttachments(mailState.composeAttachments, mEl.composeAttachList);
          closeCompose();
        } catch (err) {
          toast(`寄信失敗：${formatGmailError(err)}`, true);
        } finally {
          mEl.sendComposeBtn.disabled = false;
          mEl.sendComposeBtn.textContent = '寄出信件';
        }
      });
    }

    // 設定頁：測試 Gmail 收信
    if (mEl.testGmailMailBtn) {
      mEl.testGmailMailBtn.addEventListener('click', async () => {
        const b = bridge();
        if (!b || !b.isGasConfigured()) {
          mEl.gmailStatusText.textContent = '❌ 請先至「🔗 日曆」分頁填寫並儲存 GAS Web App 網址與 API Token';
          mEl.gmailStatusText.className = 'helper-text err';
          return;
        }
        mEl.gmailStatusText.textContent = '測試 Gmail 收信中…';
        mEl.gmailStatusText.className = 'helper-text';
        try {
          const res = await b.gasGet({ action: 'getMailList', limit: 3, folder: 'inbox' });
          const lbCount = Array.isArray(res.userLabels) ? res.userLabels.length : 0;
          mEl.gmailStatusText.textContent = `✅ Gmail 連線正常（${res.email || '已授權'} · Code.gs v${res.apiVersion || '2.5.0'} · 未讀 ${res.unreadCount || 0} 封 · ${lbCount} 個 Gmail 標籤）`;
          mEl.gmailStatusText.className = 'helper-text ok';
        } catch (err) {
          mEl.gmailStatusText.textContent = `❌ ${formatGmailError(err)}`;
          mEl.gmailStatusText.className = 'helper-text err';
        }
      });
    }

    // 快捷鍵：Alt+1/2 切換模式、Esc 關閉彈窗/選單、郵件模式 J/K/Enter/E/R/S/U/#/C//
    document.addEventListener('keydown', (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') { e.preventDefault(); setAppView('calendar'); return; }
        if (e.key === '2') { e.preventDefault(); setAppView('mail'); return; }
      }
      if (e.key === 'Escape') {
        const snoozeOpen = mEl.snoozeMenu && !mEl.snoozeMenu.classList.contains('hidden');
        const moreOpen = mEl.readerMoreMenu && !mEl.readerMoreMenu.classList.contains('hidden');
        if (snoozeOpen || moreOpen) {
          closeReaderMenus();
          return;
        }
        if (mEl.cleanModal && !mEl.cleanModal.classList.contains('hidden')) {
          closeClean();
          return;
        }
        if (
          mailState.view === 'mail' &&
          mailState.selectedId &&
          (!mEl.composeModal || mEl.composeModal.classList.contains('hidden')) &&
          document.getElementById('settingsModal')?.classList.contains('hidden') &&
          document.getElementById('addModal')?.classList.contains('hidden')
        ) {
          closeReaderToList();
        }
        return;
      }

      // 僅在郵件模式、無彈窗開啟、非輸入欄位時啟用 Gmail 鍵盤快捷鍵
      if (mailState.view !== 'mail' || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target && e.target.tagName) ? e.target.tagName.toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable)) {
        return;
      }
      const anyModalOpen = [
        mEl.cleanModal,
        mEl.composeModal,
        document.getElementById('settingsModal'),
        document.getElementById('addModal'),
        document.getElementById('searchModal')
      ].some((modal) => modal && !modal.classList.contains('hidden'));
      if (anyModalOpen) return;

      const filtered = getFilteredMessages();
      const keyLower = e.key.toLowerCase();

      if (keyLower === 'c') {
        e.preventDefault();
        openComposeModal();
        return;
      }
      if (e.key === '/' && !mailState.selectedId) {
        e.preventDefault();
        if (mEl.searchBar) mEl.searchBar.classList.remove('hidden');
        if (mEl.searchInput) mEl.searchInput.focus();
        return;
      }

      // J / K（或 ↓ / ↑）切換聚焦或直接換讀上／下一封信
      if (keyLower === 'j' || keyLower === 'k' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (filtered.length === 0) return;
        e.preventDefault();
        const delta = (keyLower === 'j' || e.key === 'ArrowDown') ? 1 : -1;
        if (mailState.selectedId) {
          const curIdx = filtered.findIndex((m) => m.id === mailState.selectedId);
          const nextIdx = Math.max(0, Math.min(filtered.length - 1, (curIdx >= 0 ? curIdx : 0) + delta));
          if (filtered[nextIdx] && filtered[nextIdx].id !== mailState.selectedId) {
            openFullEmail(filtered[nextIdx]);
          }
        } else {
          const base = mailState.focusedIndex < 0 ? (delta > 0 ? -1 : filtered.length) : mailState.focusedIndex;
          mailState.focusedIndex = Math.max(0, Math.min(filtered.length - 1, base + delta));
          renderMailList();
          const focusedCard = mEl.listContainer && mEl.listContainer.querySelector(`.mail-card[data-mail-idx="${mailState.focusedIndex}"]`);
          if (focusedCard) focusedCard.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
        return;
      }

      if (e.key === 'Enter' && !mailState.selectedId && mailState.focusedIndex >= 0 && filtered[mailState.focusedIndex]) {
        e.preventDefault();
        openFullEmail(filtered[mailState.focusedIndex]);
        return;
      }

      const activeMsg = mailState.selectedId
        ? getSelectedSummary()
        : (mailState.focusedIndex >= 0 ? filtered[mailState.focusedIndex] : null);
      if (!activeMsg) return;

      if (keyLower === 'e') {
        e.preventDefault();
        performMessageAction(activeMsg, 'archive');
      } else if (e.key === '#' || e.key === 'Delete') {
        e.preventDefault();
        performMessageAction(activeMsg, 'trash');
      } else if (keyLower === 's') {
        e.preventDefault();
        performMessageAction(activeMsg, activeMsg.starred ? 'unstar' : 'star');
      } else if (keyLower === 'u') {
        e.preventDefault();
        performMessageAction(activeMsg, activeMsg.unread ? 'markRead' : 'markUnread');
      } else if (keyLower === 'r' && mailState.selectedId) {
        e.preventDefault();
        openReplyBox('reply');
      }
    });
  }

  async function initMailModule() {
    const [savedSettings, cachedMail] = await Promise.all([
      mailStorageGet(STORAGE_KEY_MAIL_SETTINGS),
      mailStorageGet(STORAGE_KEY_MAIL_CACHE)
    ]);

    if (savedSettings && typeof savedSettings === 'object') {
      mailState.settings = { ...DEFAULT_MAIL_SETTINGS, ...savedSettings };
    }
    if (cachedMail && typeof cachedMail === 'object') {
      if (Array.isArray(cachedMail.messages) && cachedMail.messages.length > 0) {
        mailState.messages = cachedMail.messages;
        mailState.folderCache.set('inbox', {
          messages: cachedMail.messages,
          ts: Number(cachedMail.lastSyncAt || 0)
        });
      }
      if (cachedMail.unreadCounts) {
        mailState.unreadCount = Number(cachedMail.unreadCounts.gmail ?? cachedMail.unreadCounts.all ?? 0);
      }
      if (cachedMail.accountEmail) mailState.accountEmail = cachedMail.accountEmail;
      if (Array.isArray(cachedMail.gmailUserLabels)) mailState.gmailUserLabels = cachedMail.gmailUserLabels;
      if (typeof cachedMail.syncError === 'string') mailState.syncError = cachedMail.syncError;
      mailState.lastSyncAt = cachedMail.lastSyncAt || null;
      mailState.isDemoMail = Boolean(cachedMail.isDemoMail);
    }

    bindMailEvents();
    renderHeaderAndAccountBar();
    renderUserLabelsBar();

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('view') === 'mail') {
      setAppView('mail');
    } else if (isGmailReady()) {
      // 開啟月曆後於背景靜默預熱收件匣（超過 2 分鐘未同步才抓），點「📬 郵件」即可秒開最新信件
      const stale = !mailState.lastSyncAt || Date.now() - mailState.lastSyncAt > 2 * 60 * 1000;
      if (stale) {
        setTimeout(() => {
          if (mailState.view === 'calendar' && !mailState.isSyncing && isGmailReady()) {
            syncGmail({ silent: true });
          }
        }, 1200);
      }
    }
  }

  let initPromise = null;
  function bootMailModule() {
    if (!initPromise) {
      initPromise = initMailModule().catch((err) => console.error('Mail module init error:', err));
    }
    return initPromise;
  }

  window.SmartCalMail = {
    onSettingsOpen: populateMailSettingsUI,
    onSettingsTabVisible: populateMailSettingsUI,
    onSettingsSave: saveMailSettingsFromUI,
    setView: setAppView,
    syncNow: () => syncGmail({ force: true }),
    ready: () => bootMailModule()
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      setTimeout(bootMailModule, 40);
    });
  } else {
    bootMailModule();
  }
})();
