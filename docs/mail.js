/* ==========================================================================
   Smart Calendar v2.1.0 — Unified Mail Inbox (Gmail / Outlook / Yahoo)
   Auto-Organizer Rules Engine + Gemini AI Summary & Drafting
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY_MAIL_SETTINGS = 'smartcal_mail_settings_v1';
  const STORAGE_KEY_MAIL_CACHE = 'smartcal_mail_cache_v1';
  const MAX_DETAIL_CACHE = 8; // 限制記憶體內最多快取 8 封完整內文，保持超低 RAM 佔用
  const MAX_LIST_ITEMS = 60;

  const DEFAULT_MAIL_SETTINGS = {
    gmailEnabled: true,
    outlookClientId: '',
    outlookAuth: null, // { accessToken, refreshToken, expiresAt, email }
    yahooProxyUrl: 'http://127.0.0.1:3847',
    yahooProxyToken: '',
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    autoApplyLabels: true,
    autoArchiveOtp: true,
    autoArchivePromo: true,
    autoSyncBills: true,
    desktopMailNotif: true,
    customRules: [] // [{ id, keyword, category, action: 'label'|'star'|'read'|'archive' }]
  };

  const CATEGORY_META = {
    bill: { label: '💳 帳單', short: '帳單' },
    order: { label: '📦 物流', short: '物流' },
    work: { label: '💼 工作', short: '工作' },
    otp: { label: '🔐 驗證碼', short: '驗證碼' },
    promo: { label: '📢 促銷', short: '促銷' },
    social: { label: '🔔 社群', short: '社群' },
    general: { label: '📥 一般', short: '一般' }
  };

  const PROVIDER_LABEL = {
    gmail: 'Gmail',
    outlook: 'Outlook',
    yahoo: 'Yahoo'
  };

  const mailState = {
    view: 'calendar', // 'calendar' | 'mail'
    settings: { ...DEFAULT_MAIL_SETTINGS },
    messages: [],
    unreadCounts: { all: 0, gmail: 0, outlook: 0, yahoo: 0 },
    providerFilter: 'all', // all | gmail | outlook | yahoo
    categoryFilter: 'all', // all | unread | starred | high | bill | order | work | otp | promo
    searchQuery: '',
    selectedKey: null, // `${provider}:${id}`
    detailCache: new Map(), // key -> full detail (LRU max 8)
    aiCache: new Map(), // key -> AI analysis
    bodyMode: 'html', // 'html' | 'text'
    isDemoMail: true,
    isSyncing: false,
    isOrganizing: false,
    lastSyncAt: null,
    syncErrors: []
  };

  // DOM 參考
  const mEl = {
    appShell: document.getElementById('app'),
    viewTabCalendar: document.getElementById('viewTabCalendar'),
    viewTabMail: document.getElementById('viewTabMail'),
    calendarHeaderNav: document.getElementById('calendarHeaderNav'),
    mailHeaderTitle: document.getElementById('mailHeaderTitle'),
    mailSyncMeta: document.getElementById('mailSyncMeta'),
    mailNavUnreadBadge: document.getElementById('mailNavUnreadBadge'),
    mailWorkspace: document.getElementById('mailWorkspace'),

    providerBtns: Array.from(document.querySelectorAll('.mail-provider-btn')),
    catBtns: Array.from(document.querySelectorAll('.mail-cat-chip')),
    countAll: document.getElementById('mailCountAll'),
    countGmail: document.getElementById('mailCountGmail'),
    countOutlook: document.getElementById('mailCountOutlook'),
    countYahoo: document.getElementById('mailCountYahoo'),

    organizeBtn: document.getElementById('mailOrganizeBtn'),
    composeBtn: document.getElementById('mailComposeBtn'),
    syncBtn: document.getElementById('mailSyncBtn'),
    openSidePanelBtn: document.getElementById('mailOpenSidePanelBtn'),

    searchInput: document.getElementById('mailSearchInput'),
    remoteSearchBtn: document.getElementById('mailRemoteSearchBtn'),
    statusBanner: document.getElementById('mailStatusBanner'),
    statusBannerText: document.getElementById('mailStatusBannerText'),
    openSettingsBannerBtn: document.getElementById('openMailSettingsBannerBtn'),

    splitBody: document.getElementById('mailSplitBody'),
    listContainer: document.getElementById('mailListContainer'),
    readerEmpty: document.getElementById('mailReaderEmpty'),
    readerContent: document.getElementById('mailReaderContent'),
    readerBackBtn: document.getElementById('mailReaderBackBtn'),

    actReadBtn: document.getElementById('mailActReadBtn'),
    actStarBtn: document.getElementById('mailActStarBtn'),
    actArchiveBtn: document.getElementById('mailActArchiveBtn'),
    actTrashBtn: document.getElementById('mailActTrashBtn'),
    actAiBtn: document.getElementById('mailActAiBtn'),
    actReplyBtn: document.getElementById('mailActReplyBtn'),
    actToEventBtn: document.getElementById('mailActToEventBtn'),
    actToTaskBtn: document.getElementById('mailActToTaskBtn'),
    actToBillBtn: document.getElementById('mailActToBillBtn'),
    actOpenWebBtn: document.getElementById('mailActOpenWebBtn'),

    detailProviderBadge: document.getElementById('mailDetailProviderBadge'),
    detailCatBadge: document.getElementById('mailDetailCatBadge'),
    detailPriorityBadge: document.getElementById('mailDetailPriorityBadge'),
    detailSubject: document.getElementById('mailDetailSubject'),
    detailFromName: document.getElementById('mailDetailFromName'),
    detailFromEmail: document.getElementById('mailDetailFromEmail'),
    detailDate: document.getElementById('mailDetailDate'),
    detailAttachments: document.getElementById('mailDetailAttachments'),

    aiCard: document.getElementById('mailAiCard'),
    aiPriorityLabel: document.getElementById('mailAiPriorityLabel'),
    aiSummaryText: document.getElementById('mailAiSummaryText'),
    aiSuggestions: document.getElementById('mailAiSuggestions'),
    aiQuickReplies: document.getElementById('mailAiQuickReplies'),

    bodyLoadingHint: document.getElementById('mailBodyLoadingHint'),
    modeHtmlBtn: document.getElementById('mailModeHtmlBtn'),
    modeTextBtn: document.getElementById('mailModeTextBtn'),
    htmlFrame: document.getElementById('mailHtmlFrame'),
    plainBody: document.getElementById('mailPlainBody'),

    replyBox: document.getElementById('mailReplyBox'),
    replyTargetLabel: document.getElementById('mailReplyTargetLabel'),
    replyToneSelect: document.getElementById('mailReplyToneSelect'),
    aiDraftBtn: document.getElementById('mailAiDraftBtn'),
    replyTextarea: document.getElementById('mailReplyTextarea'),
    replyCancelBtn: document.getElementById('mailReplyCancelBtn'),
    replySendBtn: document.getElementById('mailReplySendBtn'),

    // Compose Modal
    composeModal: document.getElementById('mailComposeModal'),
    closeComposeModalBtn: document.getElementById('closeComposeModalBtn'),
    cancelComposeBtn: document.getElementById('cancelComposeBtn'),
    composeForm: document.getElementById('mailComposeForm'),
    composeProviderSelect: document.getElementById('composeProviderSelect'),
    composeToInput: document.getElementById('composeToInput'),
    composeCcInput: document.getElementById('composeCcInput'),
    composeSubjectInput: document.getElementById('composeSubjectInput'),
    composeBodyInput: document.getElementById('composeBodyInput'),
    sendComposeBtn: document.getElementById('sendComposeBtn'),

    // Settings Tab
    gmailEnabledToggle: document.getElementById('mailGmailEnabledToggle'),
    testGmailMailBtn: document.getElementById('testGmailMailBtn'),
    gmailStatusText: document.getElementById('mailGmailStatusText'),
    outlookClientIdInput: document.getElementById('outlookClientIdInput'),
    outlookLoginBtn: document.getElementById('outlookLoginBtn'),
    outlookLogoutBtn: document.getElementById('outlookLogoutBtn'),
    copyOutlookRedirectBtn: document.getElementById('copyOutlookRedirectBtn'),
    outlookStatusText: document.getElementById('outlookStatusText'),
    yahooProxyUrlInput: document.getElementById('yahooProxyUrlInput'),
    yahooProxyTokenInput: document.getElementById('yahooProxyTokenInput'),
    toggleYahooTokenVisBtn: document.getElementById('toggleYahooTokenVisBtn'),
    testYahooProxyBtn: document.getElementById('testYahooProxyBtn'),
    yahooStatusText: document.getElementById('yahooStatusText'),
    geminiApiKeyInput: document.getElementById('geminiApiKeyInput'),
    toggleGeminiKeyVisBtn: document.getElementById('toggleGeminiKeyVisBtn'),
    geminiModelSelect: document.getElementById('geminiModelSelect'),
    autoLabelToggle: document.getElementById('mailAutoLabelToggle'),
    autoArchiveOtpToggle: document.getElementById('mailAutoArchiveOtpToggle'),
    autoArchivePromoToggle: document.getElementById('mailAutoArchivePromoToggle'),
    autoBillSyncToggle: document.getElementById('mailAutoBillSyncToggle'),
    mailNotifToggle: document.getElementById('mailNotifToggle'),
    ruleKeywordInput: document.getElementById('mailRuleKeywordInput'),
    ruleCategorySelect: document.getElementById('mailRuleCategorySelect'),
    ruleActionSelect: document.getElementById('mailRuleActionSelect'),
    ruleAddBtn: document.getElementById('mailRuleAddBtn'),
    customRulesList: document.getElementById('mailCustomRulesList')
  };

  function bridge() {
    return window.SmartCalBridge || null;
  }

  function toast(msg, isError = false) {
    const b = bridge();
    if (b && b.showToast) b.showToast(msg, isError);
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

  /* ========================================================================
     1. 跨父視窗 OAuth / SidePanel 橋接工具（支援離線版與自動更新外殼）
     ====================================================================== */

  function requestParentAction(type, payload = {}) {
    return new Promise((resolve, reject) => {
      if (!window.parent || window.parent === window) {
        reject(new Error('找不到擴充功能外殼環境'));
        return;
      }
      const reqId = `mail_req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const timer = setTimeout(() => {
        window.removeEventListener('message', onMsg);
        reject(new Error('外殼回應逾時，請確認已更新至最新版擴充功能'));
      }, 65000);

      function onMsg(event) {
        const msg = event.data;
        if (!msg || msg.reqId !== reqId) return;
        clearTimeout(timer);
        window.removeEventListener('message', onMsg);
        if (msg.ok) resolve(msg.value);
        else reject(new Error(msg.error || '外殼操作失敗'));
      }

      window.addEventListener('message', onMsg);
      window.parent.postMessage({ type, reqId, ...payload }, '*');
    });
  }

  async function getOutlookRedirectUri() {
    if (typeof chrome !== 'undefined' && chrome.identity && chrome.identity.getRedirectURL) {
      return chrome.identity.getRedirectURL('outlook');
    }
    try {
      const uri = await requestParentAction('SMARTCAL_GET_REDIRECT_URI', { path: 'outlook' });
      if (uri) return uri;
    } catch {}
    return `${window.location.origin}${window.location.pathname}`;
  }

  async function launchWebAuthFlow(authUrl) {
    if (typeof chrome !== 'undefined' && chrome.identity && chrome.identity.launchWebAuthFlow) {
      return new Promise((resolve, reject) => {
        chrome.identity.launchWebAuthFlow({ url: authUrl, interactive: true }, (redirectedTo) => {
          if (chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
          } else if (!redirectedTo) {
            reject(new Error('使用者取消了登入'));
          } else {
            resolve(redirectedTo);
          }
        });
      });
    }
    return requestParentAction('SMARTCAL_LAUNCH_AUTH', { url: authUrl });
  }

  /* ========================================================================
     2. 本地規則引擎（分類 + 帳單偵測，與 GAS / Yahoo 代理完全同步）
     ====================================================================== */

  function classifyMessage(msg, customRules) {
    const subj = String(msg.subject || '');
    const sender = `${msg.fromName || ''} <${msg.fromEmail || ''}>`;
    const body = String(msg.snippet || '');
    const combined = `${subj}\n${sender}\n${body}`;
    const lower = combined.toLowerCase();

    if (Array.isArray(customRules)) {
      for (const r of customRules) {
        if (!r || !r.keyword) continue;
        const kw = String(r.keyword).trim().toLowerCase();
        if (!kw) continue;
        if (lower.includes(kw)) {
          return {
            category: r.category || 'general',
            priority: r.category === 'work' || r.category === 'bill' ? 'high' : 'normal',
            matchedRule: r
          };
        }
      }
    }

    if (/驗證碼|動態密碼|一次性密碼|verification code|security code|one-time password|\botp\b|登入通知|sign-?in alert|2fa|two-factor/i.test(combined)) {
      return { category: 'otp', priority: 'low', matchedRule: null };
    }
    if (/繳費截止|繳款截止|繳費期限|應繳總金額|本期應繳|信用卡帳單|電子帳單|電費帳單|水費帳單|電信帳單|帳單通知|自動扣款|payment due|billing statement|invoice/i.test(combined)) {
      return { category: 'bill', priority: 'high', matchedRule: null };
    }
    if (/已出貨|到店通知|取貨通知|包裹|宅配|黑貓|物流|訂單確認|訂單成立|蝦皮|shopee|momo購物|pchome|博客來|amazon|uber\s*eats|foodpanda|shipped|delivery|tracking/i.test(combined)) {
      return { category: 'order', priority: 'normal', matchedRule: null };
    }
    if (/急件|緊急|urgent|action required|會議邀請|邀請函|calendar|google meet|zoom|teams|github|pull request|issue|jira|slack|notion|面試|錄取|合約|報價單|請款/i.test(combined)) {
      return { category: 'work', priority: 'high', matchedRule: null };
    }
    if (/取消訂閱|退訂|unsubscribe|電子報|newsletter|限時優惠|折扣碼|特賣|促銷|滿額贈|領券|週年慶|雙11|雙12|promo|deal|sale|off\b|marketing|edm/i.test(combined)) {
      return { category: 'promo', priority: 'low', matchedRule: null };
    }
    if (/facebook|instagram|youtube|twitter|x\.com|linkedin|threads|discord|reddit|line|通知|mentioned you|commented|訂閱頻道/i.test(combined)) {
      return { category: 'social', priority: 'low', matchedRule: null };
    }
    return { category: 'general', priority: 'normal', matchedRule: null };
  }

  /* ========================================================================
     3. Outlook (Microsoft Graph API + PKCE OAuth 2.0)
     ====================================================================== */

  function base64UrlEncode(buf) {
    const bytes = new Uint8Array(buf);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function generatePkcePair() {
    const rand = new Uint8Array(32);
    crypto.getRandomValues(rand);
    const verifier = base64UrlEncode(rand);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
    const challenge = base64UrlEncode(digest);
    return { verifier, challenge };
  }

  async function loginOutlook() {
    const clientId = (mEl.outlookClientIdInput ? mEl.outlookClientIdInput.value.trim() : '') || mailState.settings.outlookClientId;
    if (!clientId) {
      throw new Error('請先填入 Azure 應用程式識別碼 (Client ID)');
    }
    const redirectUri = await getOutlookRedirectUri();
    const { verifier, challenge } = await generatePkcePair();
    const stateStr = Math.random().toString(36).slice(2, 12);
    const scopes = 'openid profile email offline_access User.Read Mail.ReadWrite Mail.Send';

    const authUrl = new URL('https://login.microsoftonline.com/common/oauth2/v2.0/authorize');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_mode', 'query');
    authUrl.searchParams.set('scope', scopes);
    authUrl.searchParams.set('state', stateStr);
    authUrl.searchParams.set('code_challenge', challenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    authUrl.searchParams.set('prompt', 'select_account');

    const redirected = await launchWebAuthFlow(authUrl.toString());
    const parsed = new URL(redirected);
    const errDesc = parsed.searchParams.get('error_description') || parsed.searchParams.get('error');
    if (errDesc) throw new Error(errDesc);
    const code = parsed.searchParams.get('code');
    if (!code) throw new Error('未取得 Microsoft 授權碼');

    const tokenResp = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
        scope: scopes
      })
    });
    const tokenData = await tokenResp.json();
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || tokenData.error || '換取 Outlook Token 失敗');
    }

    // 取得登入者信箱
    let userEmail = 'Outlook 帳號';
    try {
      const meResp = await fetch('https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName,displayName', {
        headers: { Authorization: `Bearer ${tokenData.access_token}` }
      });
      if (meResp.ok) {
        const me = await meResp.json();
        userEmail = me.mail || me.userPrincipalName || me.displayName || userEmail;
      }
    } catch {}

    mailState.settings.outlookClientId = clientId;
    mailState.settings.outlookAuth = {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token || '',
      expiresAt: Date.now() + (Number(tokenData.expires_in || 3600) - 120) * 1000,
      email: userEmail
    };
    await mailStorageSet(STORAGE_KEY_MAIL_SETTINGS, mailState.settings);
    return userEmail;
  }

  async function ensureOutlookToken() {
    const auth = mailState.settings.outlookAuth;
    if (!auth || !auth.accessToken) throw new Error('尚未登入 Outlook');
    if (Date.now() < Number(auth.expiresAt || 0)) {
      return auth.accessToken;
    }
    if (!auth.refreshToken || !mailState.settings.outlookClientId) {
      throw new Error('Outlook 登入已過期，請重新登入');
    }

    const resp = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: mailState.settings.outlookClientId,
        grant_type: 'refresh_token',
        refresh_token: auth.refreshToken,
        scope: 'openid profile email offline_access User.Read Mail.ReadWrite Mail.Send'
      })
    });
    const data = await resp.json();
    if (!resp.ok || !data.access_token) {
      throw new Error('Outlook Token 續期失敗，請至設定重新登入');
    }
    mailState.settings.outlookAuth = {
      ...auth,
      accessToken: data.access_token,
      refreshToken: data.refresh_token || auth.refreshToken,
      expiresAt: Date.now() + (Number(data.expires_in || 3600) - 120) * 1000
    };
    await mailStorageSet(STORAGE_KEY_MAIL_SETTINGS, mailState.settings);
    return data.access_token;
  }

  async function graphFetch(path, options = {}) {
    const token = await ensureOutlookToken();
    const url = path.startsWith('http') ? path : `https://graph.microsoft.com/v1.0${path}`;
    const headers = {
      Authorization: `Bearer ${token}`,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {})
    };
    const resp = await fetch(url, { ...options, headers });
    if (resp.status === 202 || resp.status === 204) return {};
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error((data.error && data.error.message) || `Graph API HTTP ${resp.status}`);
    }
    return data;
  }

  async function fetchOutlookList(limit = 25, q = '') {
    const select = 'id,conversationId,subject,from,toRecipients,receivedDateTime,isRead,flag,hasAttachments,bodyPreview,categories,webLink';
    let url = `/me/mailFolders/inbox/messages?$top=${limit}&$select=${select}&$orderby=receivedDateTime%20desc`;
    if (q) {
      url = `/me/messages?$top=${limit}&$select=${select}&$search="${encodeURIComponent(q)}"`;
    }
    const headers = q ? { ConsistencyLevel: 'eventual' } : {};
    const [listData, folderInfo] = await Promise.all([
      graphFetch(url, { headers }),
      graphFetch('/me/mailFolders/inbox?$select=unreadItemCount').catch(() => ({ unreadItemCount: 0 }))
    ]);

    const items = (listData.value || []).map((m) => {
      const fromObj = (m.from && m.from.emailAddress) || {};
      const item = {
        id: m.id,
        threadId: m.conversationId || m.id,
        provider: 'outlook',
        fromName: fromObj.name || fromObj.address || '(未知寄件者)',
        fromEmail: fromObj.address || '',
        to: (m.toRecipients || []).map((r) => r.emailAddress && r.emailAddress.address).filter(Boolean).join(', '),
        subject: m.subject || '(無主旨)',
        snippet: (m.bodyPreview || '').replace(/\s+/g, ' ').trim().slice(0, 180),
        date: m.receivedDateTime || new Date().toISOString(),
        unread: !m.isRead,
        starred: Boolean(m.flag && m.flag.flagStatus === 'flagged'),
        labels: Array.isArray(m.categories) ? m.categories : [],
        hasAttachments: Boolean(m.hasAttachments),
        webUrl: m.webLink || 'https://outlook.live.com/mail/'
      };
      const cls = classifyMessage(item, mailState.settings.customRules);
      item.category = cls.category;
      item.priority = cls.priority;
      return item;
    });

    return {
      unreadCount: Number(folderInfo.unreadItemCount || items.filter((i) => i.unread).length),
      messages: items
    };
  }

  async function fetchOutlookDetail(id) {
    const [m, attData] = await Promise.all([
      graphFetch(`/me/messages/${encodeURIComponent(id)}?$select=id,conversationId,subject,from,replyTo,toRecipients,ccRecipients,receivedDateTime,isRead,flag,body,webLink`),
      graphFetch(`/me/messages/${encodeURIComponent(id)}/attachments?$select=name,contentType,size`).catch(() => ({ value: [] }))
    ]);
    const fromObj = (m.from && m.from.emailAddress) || {};
    const replyToObj = Array.isArray(m.replyTo) && m.replyTo[0] && m.replyTo[0].emailAddress;
    const isHtml = m.body && String(m.body.contentType || '').toLowerCase() === 'html';
    const rawBody = (m.body && m.body.content) || '';
    const plain = isHtml ? stripHtmlToText(rawBody) : rawBody;

    return {
      id: m.id,
      threadId: m.conversationId || m.id,
      provider: 'outlook',
      fromName: fromObj.name || fromObj.address || '(未知寄件者)',
      fromEmail: fromObj.address || '',
      replyTo: (replyToObj && replyToObj.address) || fromObj.address || '',
      to: (m.toRecipients || []).map((r) => r.emailAddress && r.emailAddress.address).filter(Boolean).join(', '),
      cc: (m.ccRecipients || []).map((r) => r.emailAddress && r.emailAddress.address).filter(Boolean).join(', '),
      subject: m.subject || '(無主旨)',
      date: m.receivedDateTime || new Date().toISOString(),
      unread: !m.isRead,
      starred: Boolean(m.flag && m.flag.flagStatus === 'flagged'),
      htmlBody: isHtml ? rawBody : '',
      plainBody: plain,
      attachments: (attData.value || []).map((a) => ({
        name: a.name || 'attachment',
        contentType: a.contentType || '',
        size: Number(a.size || 0)
      })),
      webUrl: m.webLink || 'https://outlook.live.com/mail/'
    };
  }

  async function executeOutlookAction(id, op) {
    const enc = encodeURIComponent(id);
    if (op === 'markRead') {
      await graphFetch(`/me/messages/${enc}`, { method: 'PATCH', body: JSON.stringify({ isRead: true }) });
    } else if (op === 'markUnread') {
      await graphFetch(`/me/messages/${enc}`, { method: 'PATCH', body: JSON.stringify({ isRead: false }) });
    } else if (op === 'star') {
      await graphFetch(`/me/messages/${enc}`, { method: 'PATCH', body: JSON.stringify({ flag: { flagStatus: 'flagged' } }) });
    } else if (op === 'unstar') {
      await graphFetch(`/me/messages/${enc}`, { method: 'PATCH', body: JSON.stringify({ flag: { flagStatus: 'notFlagged' } }) });
    } else if (op === 'archive') {
      await graphFetch(`/me/messages/${enc}/move`, { method: 'POST', body: JSON.stringify({ destinationId: 'archive' }) });
    } else if (op === 'trash') {
      await graphFetch(`/me/messages/${enc}/move`, { method: 'POST', body: JSON.stringify({ destinationId: 'deleteditems' }) });
    }
  }

  async function sendOutlookMail({ to, cc, subject, body, replyToMessageId }) {
    if (replyToMessageId) {
      await graphFetch(`/me/messages/${encodeURIComponent(replyToMessageId)}/reply`, {
        method: 'POST',
        body: JSON.stringify({ comment: body })
      });
      return;
    }
    const parseRecip = (str) =>
      String(str || '')
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .map((address) => ({ emailAddress: { address } }));

    await graphFetch('/me/sendMail', {
      method: 'POST',
      body: JSON.stringify({
        message: {
          subject: subject || '(無主旨)',
          body: { contentType: 'Text', content: body },
          toRecipients: parseRecip(to),
          ccRecipients: parseRecip(cc)
        },
        saveToSentItems: true
      })
    });
  }

  async function organizeOutlookInbox() {
    const { messages } = await fetchOutlookList(45, '');
    const nowMs = Date.now();
    const stats = { processed: 0, archivedOtp: 0, archivedPromo: 0, customActioned: 0, billCandidates: [] };

    for (const msg of messages) {
      stats.processed++;
      const ageDays = (nowMs - new Date(msg.date).getTime()) / (1000 * 60 * 60 * 24);
      const cls = classifyMessage(msg, mailState.settings.customRules);

      if (cls.category === 'bill' && ageDays <= 30) {
        stats.billCandidates.push(msg);
      }

      if (cls.matchedRule) {
        if (cls.matchedRule.action === 'read' || cls.matchedRule.action === 'archive') {
          await executeOutlookAction(msg.id, 'markRead').catch(() => {});
        }
        if (cls.matchedRule.action === 'star') {
          await executeOutlookAction(msg.id, 'star').catch(() => {});
        }
        if (cls.matchedRule.action === 'archive') {
          await executeOutlookAction(msg.id, 'archive').catch(() => {});
        }
        stats.customActioned++;
        continue;
      }

      if (mailState.settings.autoArchiveOtp && cls.category === 'otp' && ageDays >= 3) {
        await executeOutlookAction(msg.id, 'markRead').catch(() => {});
        await executeOutlookAction(msg.id, 'archive').catch(() => {});
        stats.archivedOtp++;
      } else if (mailState.settings.autoArchivePromo && cls.category === 'promo' && ageDays >= 7 && !msg.starred) {
        await executeOutlookAction(msg.id, 'markRead').catch(() => {});
        await executeOutlookAction(msg.id, 'archive').catch(() => {});
        stats.archivedPromo++;
      }
    }
    return stats;
  }

  /* ========================================================================
     4. Yahoo Mail (Lightweight IMAP/SMTP Proxy)
     ====================================================================== */

  function isYahooConfigured() {
    return Boolean(mailState.settings.yahooProxyUrl && mailState.settings.yahooProxyUrl.trim() && mailState.settings.yahooProxyToken && mailState.settings.yahooProxyToken.trim());
  }

  async function yahooFetch(path, options = {}, overrideUrl, overrideToken) {
    const baseUrl = String(overrideUrl || mailState.settings.yahooProxyUrl || '').trim().replace(/\/+$/, '');
    const token = String(overrideToken || mailState.settings.yahooProxyToken || '').trim();
    if (!baseUrl || !token) throw new Error('尚未設定 Yahoo 代理網址與 Token');

    const resp = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        'X-Proxy-Token': token,
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {})
      }
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data.ok === false) {
      throw new Error(data.error || `Yahoo 代理 HTTP ${resp.status}`);
    }
    return data;
  }

  async function fetchYahooList(limit = 25, q = '') {
    const qs = new URLSearchParams({ limit: String(limit), folder: 'INBOX' });
    if (q) qs.set('q', q);
    const data = await yahooFetch(`/messages?${qs.toString()}`);
    const items = (data.messages || []).map((m) => {
      const cls = classifyMessage(m, mailState.settings.customRules);
      return {
        ...m,
        provider: 'yahoo',
        category: cls.category,
        priority: cls.priority
      };
    });
    return {
      unreadCount: Number(data.unreadCount || items.filter((i) => i.unread).length),
      messages: items
    };
  }

  async function fetchYahooDetail(id) {
    const data = await yahooFetch(`/messages/${encodeURIComponent(id)}?folder=INBOX`);
    return data.message;
  }

  async function executeYahooAction(id, op) {
    await yahooFetch(`/messages/${encodeURIComponent(id)}/action`, {
      method: 'POST',
      body: JSON.stringify({ op, folder: 'INBOX' })
    });
  }

  async function sendYahooMail({ to, cc, subject, body, inReplyTo }) {
    await yahooFetch('/send', {
      method: 'POST',
      body: JSON.stringify({ to, cc, subject, body, inReplyTo })
    });
  }

  /* ========================================================================
     5. Gmail (透過現有 GAS Web App v2.1.0)
     ====================================================================== */

  function isGmailEnabled() {
    const b = bridge();
    return Boolean(mailState.settings.gmailEnabled && b && b.isGasConfigured());
  }

  function isOutlookConnected() {
    return Boolean(mailState.settings.outlookAuth && mailState.settings.outlookAuth.accessToken);
  }

  function hasAnyRealMailbox() {
    return isGmailEnabled() || isOutlookConnected() || isYahooConfigured();
  }

  async function fetchGmailList(limit = 25, q = '') {
    const b = bridge();
    const data = await b.gasGet({ action: 'getMailList', limit, folder: 'inbox', q });
    const items = (data.messages || []).map((m) => {
      const cls = classifyMessage(m, mailState.settings.customRules);
      return {
        ...m,
        provider: 'gmail',
        category: cls.category,
        priority: cls.priority
      };
    });
    return {
      unreadCount: Number(data.unreadCount || items.filter((i) => i.unread).length),
      messages: items
    };
  }

  /* ========================================================================
     6. Gemini AI 智慧摘要、行程擷取與擬稿（支援 GAS 或直連 Gemini API）
     ====================================================================== */

  async function callGeminiDirectJson(prompt) {
    const apiKey = String(mailState.settings.geminiApiKey || '').trim();
    if (!apiKey) {
      throw new Error('請先至「⚙️ 設定 → 📬 郵件與 AI」填入免費的 Gemini API Key');
    }
    const model = mailState.settings.geminiModel || 'gemini-2.5-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json'
        }
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error((data.error && data.error.message) || `Gemini HTTP ${resp.status}`);
    }
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini 未回傳有效結果');
    return JSON.parse(text);
  }

  async function runAiAnalyze(detail) {
    const b = bridge();
    const apiKey = String(mailState.settings.geminiApiKey || '').trim();
    const bodyText = (detail.plainBody || stripHtmlToText(detail.htmlBody || '') || detail.snippet || '').slice(0, 7000);

    // 若未填 Key 但在示範模式，提供即時規則模擬解析體驗
    if (!apiKey && mailState.isDemoMail) {
      return buildDemoAiAnalysis(detail);
    }

    if (b && b.isGasConfigured()) {
      try {
        const res = await b.gasPost({
          action: 'aiAnalyzeMail',
          apiKey,
          model: mailState.settings.geminiModel,
          subject: detail.subject,
          from: `${detail.fromName} <${detail.fromEmail}>`,
          date: detail.date,
          body: bodyText
        });
        if (res && res.analysis) return res.analysis;
      } catch (err) {
        // 若 GAS 尚未更新 v2.1.0 則自動退回前端直連 Gemini API
        if (!apiKey) throw err;
      }
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const prompt = [
      '你是一位專業的個人信件與日程秘書。請以繁體中文分析以下電子郵件，只輸出合法 JSON 物件：',
      `今天日期：${todayStr}`,
      '{"summary":"一句話重點摘要(35字內)","priority":"high|normal|low","category":"bill|order|otp|work|promo|social|general","actionNeeded":true,"suggestedEvent":null或{"title":"","date":"YYYY-MM-DD","startTime":"HH:MM","endTime":"HH:MM","location":""},"suggestedTask":null或{"title":"","dueDate":"YYYY-MM-DD","notes":""},"quickReplies":["簡短回覆1","簡短回覆2"]}',
      `寄件者：${detail.fromName} <${detail.fromEmail}>`,
      `時間：${detail.date}`,
      `主旨：${detail.subject}`,
      `內文：\n${bodyText}`
    ].join('\n');
    return callGeminiDirectJson(prompt);
  }

  async function runAiDraftReply(detail, tone) {
    const b = bridge();
    const apiKey = String(mailState.settings.geminiApiKey || '').trim();
    const bodyText = (detail.plainBody || stripHtmlToText(detail.htmlBody || '') || detail.snippet || '').slice(0, 5000);

    if (!apiKey && mailState.isDemoMail) {
      return `您好 ${detail.fromName}：\n\n感謝您的來信！我已收到關於「${detail.subject}」的資訊，這邊確認沒問題，後續若有需要補充會再與您聯繫。\n\n祝 順心`;
    }

    if (b && b.isGasConfigured()) {
      try {
        const res = await b.gasPost({
          action: 'aiDraftReply',
          apiKey,
          model: mailState.settings.geminiModel,
          subject: detail.subject,
          from: `${detail.fromName} <${detail.fromEmail}>`,
          body: bodyText,
          tone
        });
        if (res && res.draft) return res.draft;
      } catch (err) {
        if (!apiKey) throw err;
      }
    }

    const prompt = [
      '請以繁體中文（若原信為英文則用英文）幫使用者擬一封電子郵件回覆草稿，只輸出 JSON：{"replyText":"完整回覆內容"}',
      `語氣：${tone}`,
      `原寄件者：${detail.fromName} <${detail.fromEmail}>`,
      `原主旨：${detail.subject}`,
      `原信內容：\n${bodyText}`
    ].join('\n');
    const res = await callGeminiDirectJson(prompt);
    return String(res.replyText || '').trim();
  }

  function buildDemoAiAnalysis(detail) {
    const today = new Date();
    const plus2 = new Date(today.getTime() + 2 * 86400000).toISOString().slice(0, 10);
    if (detail.category === 'bill') {
      return {
        summary: '國泰世華信用卡本期帳單 NT$12,480，請於截止日前完成繳款。',
        priority: 'high',
        category: 'bill',
        actionNeeded: true,
        suggestedEvent: null,
        suggestedTask: { title: '繳交國泰世華信用卡帳單 NT$12,480', dueDate: plus2, notes: detail.subject },
        quickReplies: []
      };
    }
    if (detail.category === 'work') {
      return {
        summary: '產品週會改至本週四 14:30 線上 Google Meet 進行，需先確認簡報進度。',
        priority: 'high',
        category: 'work',
        actionNeeded: true,
        suggestedEvent: {
          title: 'Q4 產品週會 (Google Meet)',
          date: plus2,
          startTime: '14:30',
          endTime: '15:30',
          location: 'https://meet.google.com/abc-defg-hij'
        },
        suggestedTask: { title: '準備 Q4 產品週會簡報', dueDate: plus2, notes: `寄件者：${detail.fromName}` },
        quickReplies: ['收到，週四 14:30 準時上線！', '了解，我會在會前將簡報更新完成。']
      };
    }
    return {
      summary: detail.snippet || '一般通知信件，建議快速瀏覽即可。',
      priority: detail.priority || 'normal',
      category: detail.category || 'general',
      actionNeeded: false,
      suggestedEvent: null,
      suggestedTask: null,
      quickReplies: ['感謝通知，已收到！']
    };
  }

  /* ========================================================================
     7. 示範預覽郵件資料（未設定信箱前可立即完整體驗所有功能）
     ====================================================================== */

  function createDemoMessages() {
    const now = Date.now();
    const h = 3600 * 1000;
    const d = 24 * h;
    const dueStr = new Date(now + 4 * d).toISOString().slice(0, 10).replace(/-/g, '/');

    return [
      {
        id: 'demo-gmail-1',
        threadId: 'demo-gmail-1',
        provider: 'gmail',
        fromName: '國泰世華銀行',
        fromEmail: 'ebill@cathaybk.com.tw',
        subject: '【電子帳單】國泰世華信用卡 12 月本期應繳總金額通知',
        snippet: `親愛的卡友您好，本期應繳總金額 NT$12,480，繳款截止日：${dueStr}，請於期限內繳納以免產生循環利息。`,
        plainBody: `親愛的卡友您好：\n\n感謝您使用國泰世華信用卡。\n\n本期應繳總金額：NT$12,480\n繳款截止日：${dueStr}\n最低應繳金額：NT$1,248\n\n提醒您可點擊右上角「💳 入帳單曆」或「✨ 自動整理」直接寫入 Smart Calendar 繳費提醒！`,
        date: new Date(now - 2 * h).toISOString(),
        unread: true,
        starred: true,
        hasAttachments: true,
        attachments: [{ name: 'Cathay_Statement_202612.pdf', size: 184320 }],
        category: 'bill',
        priority: 'high',
        webUrl: 'https://mail.google.com/'
      },
      {
        id: 'demo-outlook-1',
        threadId: 'demo-outlook-1',
        provider: 'outlook',
        fromName: '林品妍 (Product Lead)',
        fromEmail: 'pinyen.lin@company-demo.com',
        subject: 'Re: [急件] 週四 14:30 Q4 產品週會 & Google Meet 會議連結',
        snippet: 'Hi，這週四下午 14:30 我們改在線上開 Q4 產品檢討會，再麻煩幫忙先看過最新進度與行動項目。',
        plainBody: 'Hi，\n\n這週四下午 14:30–15:30 我們改在線上進行 Q4 產品檢討會：\n會議連結：https://meet.google.com/abc-defg-hij\n\n請協助在會前更新各自模組的進度簡報，謝謝！\n\nBest,\nPin-Yen',
        date: new Date(now - 5 * h).toISOString(),
        unread: true,
        starred: false,
        hasAttachments: false,
        category: 'work',
        priority: 'high',
        webUrl: 'https://outlook.live.com/mail/'
      },
      {
        id: 'demo-yahoo-1',
        threadId: 'demo-yahoo-1',
        provider: 'yahoo',
        fromName: '蝦皮購物 Shopee',
        fromEmail: 'noreply@shopee.tw',
        subject: '【到店通知】您的包裹已抵達 7-ELEVEN 門市，請於 7 日內取貨',
        snippet: '您訂購的「無線機械鍵盤」包裹已到達指定超商門市，取貨編號 #882910，攜帶證件即可領取。',
        plainBody: '親愛的買家您好：\n\n您於蝦皮購物訂購的商品「無線機械鍵盤」已送達 7-ELEVEN 門市！\n取貨編號：#882910\n請於 7 日內前往領取。',
        date: new Date(now - 14 * h).toISOString(),
        unread: true,
        starred: false,
        hasAttachments: false,
        category: 'order',
        priority: 'normal',
        webUrl: 'https://mail.yahoo.com/'
      },
      {
        id: 'demo-gmail-2',
        threadId: 'demo-gmail-2',
        provider: 'gmail',
        fromName: 'Google 帳號安全通知',
        fromEmail: 'no-reply@accounts.google.com',
        subject: '您的安全驗證碼 OTP：492817',
        snippet: '您的單次驗證碼為 492817，10 分鐘內有效。（此信超過 3 天，點「✨ 自動整理」會自動歸檔！）',
        plainBody: '您的單次驗證碼為 492817，10 分鐘內有效。若非您本人操作請忽略。',
        date: new Date(now - 5 * d).toISOString(),
        unread: false,
        starred: false,
        hasAttachments: false,
        category: 'otp',
        priority: 'low',
        webUrl: 'https://mail.google.com/'
      },
      {
        id: 'demo-yahoo-2',
        threadId: 'demo-yahoo-2',
        provider: 'yahoo',
        fromName: '雙12 年終特賣 EDM',
        fromEmail: 'promo@shop-newsletter.example',
        subject: '限時優惠！全館 5 折折扣碼最後倒數（電子報）',
        snippet: '點擊領券享滿額贈與免運優惠，不想收到可點底部取消訂閱。（超過 7 天，自動整理會幫您歸檔！）',
        plainBody: '雙 12 年終特賣限時優惠！輸入折扣碼 SAVE50 享滿千折百。若不想收到電子報請點此取消訂閱。',
        date: new Date(now - 10 * d).toISOString(),
        unread: true,
        starred: false,
        hasAttachments: false,
        category: 'promo',
        priority: 'low',
        webUrl: 'https://mail.yahoo.com/'
      }
    ];
  }

  /* ========================================================================
     8. 同步三家信箱 + 一鍵自動整理
     ====================================================================== */

  function msgKey(msg) {
    return `${msg.provider}:${msg.id}`;
  }

  function updateDetailCache(key, detail) {
    if (mailState.detailCache.has(key)) {
      mailState.detailCache.delete(key);
    }
    mailState.detailCache.set(key, detail);
    while (mailState.detailCache.size > MAX_DETAIL_CACHE) {
      const oldestKey = mailState.detailCache.keys().next().value;
      mailState.detailCache.delete(oldestKey);
    }
  }

  function recomputeUnreadCounts() {
    const counts = { all: 0, gmail: 0, outlook: 0, yahoo: 0 };
    for (const m of mailState.messages) {
      if (m.unread) {
        counts.all++;
        if (counts[m.provider] !== undefined) counts[m.provider]++;
      }
    }
    mailState.unreadCounts = counts;
    renderHeaderAndBadges();
  }

  async function saveMailCache() {
    // 只存精簡 Metadata（絕不把大段 HTML 寫進 storage，確保低記憶體與快速啟動）
    const lightMessages = mailState.messages.slice(0, MAX_LIST_ITEMS).map((m) => ({
      id: m.id,
      threadId: m.threadId,
      provider: m.provider,
      fromName: m.fromName,
      fromEmail: m.fromEmail,
      to: m.to || '',
      subject: m.subject,
      snippet: (m.snippet || '').slice(0, 180),
      date: m.date,
      unread: Boolean(m.unread),
      starred: Boolean(m.starred),
      hasAttachments: Boolean(m.hasAttachments),
      category: m.category || 'general',
      priority: m.priority || 'normal',
      webUrl: m.webUrl || ''
    }));
    const importantUnread = lightMessages
      .filter((m) => m.unread && (m.priority === 'high' || m.category === 'bill' || m.category === 'work'))
      .slice(0, 8)
      .map((m) => ({
        key: msgKey(m),
        provider: m.provider,
        fromName: m.fromName,
        subject: m.subject,
        category: m.category,
        webUrl: m.webUrl,
        date: m.date
      }));

    await mailStorageSet(STORAGE_KEY_MAIL_CACHE, {
      unreadCounts: mailState.unreadCounts,
      messages: lightMessages,
      importantUnread,
      syncErrors: mailState.syncErrors,
      desktopMailNotif: mailState.settings.desktopMailNotif !== false,
      lastSyncAt: mailState.lastSyncAt,
      isDemoMail: mailState.isDemoMail
    });
  }

  function formatGmailSyncError(err) {
    const raw = (err && err.message) ? String(err.message) : String(err || '');
    if (/未知的 GET action|getMailList/i.test(raw)) {
      return 'Gmail 需要先將 Google Apps Script 的 Code.gs 升級至 v2.1.0 並點「管理部署作業 → 建立新版本 → 部署」';
    }
    return `Gmail: ${raw}`;
  }

  async function syncAllMail({ silent = false, q = '' } = {}) {
    if (mailState.isSyncing) return;
    mailState.isSyncing = true;
    mailState.syncErrors = [];
    if (mEl.syncBtn) mEl.syncBtn.classList.add('spinning');
    if (mEl.mailSyncMeta) mEl.mailSyncMeta.textContent = '同步中…';

    try {
      if (!hasAnyRealMailbox()) {
        mailState.isDemoMail = true;
        if (mailState.messages.length === 0 || q === '') {
          mailState.messages = createDemoMessages().map((m) => {
            const cls = classifyMessage(m, mailState.settings.customRules);
            return { ...m, category: cls.category, priority: cls.priority };
          });
        }
        mailState.lastSyncAt = Date.now();
        recomputeUnreadCounts();
        renderMailList();
        renderStatusBanner();
        await saveMailCache();
        return;
      }

      mailState.isDemoMail = false;
      const jobs = [];
      const counts = { all: 0, gmail: 0, outlook: 0, yahoo: 0 };

      if (isGmailEnabled()) {
        jobs.push(
          fetchGmailList(25, q)
            .then((res) => {
              counts.gmail = res.unreadCount;
              return res.messages;
            })
            .catch((err) => {
              mailState.syncErrors.push(formatGmailSyncError(err));
              return [];
            })
        );
      }

      if (isOutlookConnected()) {
        jobs.push(
          fetchOutlookList(25, q)
            .then((res) => {
              counts.outlook = res.unreadCount;
              return res.messages;
            })
            .catch((err) => {
              mailState.syncErrors.push(`Outlook: ${err.message}`);
              return [];
            })
        );
      }

      if (isYahooConfigured()) {
        jobs.push(
          fetchYahooList(25, q)
            .then((res) => {
              counts.yahoo = res.unreadCount;
              return res.messages;
            })
            .catch((err) => {
              mailState.syncErrors.push(`Yahoo: ${err.message}`);
              return [];
            })
        );
      }

      const chunks = await Promise.all(jobs);
      const merged = chunks.flat().sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, MAX_LIST_ITEMS);
      counts.all = counts.gmail + counts.outlook + counts.yahoo;

      mailState.messages = merged;
      mailState.unreadCounts = counts;
      mailState.lastSyncAt = Date.now();

      renderHeaderAndBadges();
      renderStatusBanner();
      renderMailList();
      await saveMailCache();

      if (!silent) {
        if (mailState.syncErrors.length > 0) {
          toast(`部分信箱同步異常：${mailState.syncErrors[0]}`, true);
        } else {
          toast(`已同步 ${merged.length} 封信件`);
        }
      }
    } finally {
      mailState.isSyncing = false;
      if (mEl.syncBtn) mEl.syncBtn.classList.remove('spinning');
      renderHeaderAndBadges();
    }
  }

  async function handleAutoOrganizeAll() {
    if (mailState.isOrganizing) return;
    mailState.isOrganizing = true;
    if (mEl.organizeBtn) {
      mEl.organizeBtn.disabled = true;
      mEl.organizeBtn.textContent = '✨ 整理中…';
    }

    try {
      const customRules = Array.isArray(mailState.settings.customRules) ? mailState.settings.customRules : [];
      const summaryParts = [];
      let totalArchived = 0;
      let totalBillsAdded = 0;

      if (mailState.isDemoMail) {
        // 示範模式即時整理體驗
        const nowMs = Date.now();
        const kept = [];
        for (const m of mailState.messages) {
          const cls = classifyMessage(m, customRules);
          m.category = cls.category;
          m.priority = cls.priority;
          const ageDays = (nowMs - new Date(m.date).getTime()) / (1000 * 60 * 60 * 24);
          if (mailState.settings.autoArchiveOtp && cls.category === 'otp' && ageDays >= 3) {
            totalArchived++;
            continue;
          }
          if (mailState.settings.autoArchivePromo && cls.category === 'promo' && ageDays >= 7 && !m.starred) {
            totalArchived++;
            continue;
          }
          kept.push(m);
        }
        mailState.messages = kept;
        recomputeUnreadCounts();
        renderMailList();
        await saveMailCache();
        toast(`✨ 示範整理完成：已自動分類並歸檔 ${totalArchived} 封過期驗證碼／促銷信！`);
        return;
      }

      const b = bridge();
      const gasRulePayload = customRules.map((r) => ({
        keyword: r.keyword,
        category: r.category,
        markRead: r.action === 'read' || r.action === 'archive',
        star: r.action === 'star',
        archive: r.action === 'archive'
      }));

      // 1. Gmail 自動整理（GAS 後端）
      if (isGmailEnabled()) {
        try {
          const res = await b.gasPost({
            action: 'organizeMail',
            options: {
              applyLabels: mailState.settings.autoApplyLabels !== false,
              archiveOldOtpDays: mailState.settings.autoArchiveOtp ? 3 : 0,
              archiveOldPromoDays: mailState.settings.autoArchivePromo ? 7 : 0,
              scanBills: mailState.settings.autoSyncBills !== false,
              customRules: gasRulePayload
            }
          });
          const arch = (res.archivedOtp || 0) + (res.archivedPromo || 0);
          totalArchived += arch;
          totalBillsAdded += res.billsAdded || 0;
          summaryParts.push(`Gmail 整理 ${res.processed || 0} 封`);
        } catch (err) {
          summaryParts.push(`Gmail 失敗(${err.message})`);
        }
      }

      // 2. Outlook 自動整理（Graph API）
      if (isOutlookConnected()) {
        try {
          const oRes = await organizeOutlookInbox();
          totalArchived += (oRes.archivedOtp || 0) + (oRes.archivedPromo || 0);
          summaryParts.push(`Outlook 整理 ${oRes.processed} 封`);
          // 同步 Outlook 帳單進 Google Calendar
          if (mailState.settings.autoSyncBills && b && b.isGasConfigured() && oRes.billCandidates.length) {
            for (const cand of oRes.billCandidates.slice(0, 6)) {
              try {
                const full = await fetchOutlookDetail(cand.id);
                const imp = await b.gasPost({
                  action: 'importExternalBill',
                  provider: 'outlook',
                  messageId: cand.id,
                  subject: full.subject,
                  from: `${full.fromName} <${full.fromEmail}>`,
                  body: full.plainBody || cand.snippet,
                  date: full.date,
                  webUrl: full.webUrl
                });
                if (imp && imp.added) totalBillsAdded++;
              } catch {}
            }
          }
        } catch (err) {
          summaryParts.push(`Outlook 失敗(${err.message})`);
        }
      }

      // 3. Yahoo 自動整理（mail-proxy）
      if (isYahooConfigured()) {
        try {
          const yRes = await yahooFetch('/organize', {
            method: 'POST',
            body: JSON.stringify({
              options: {
                archiveOldOtpDays: mailState.settings.autoArchiveOtp ? 3 : 0,
                archiveOldPromoDays: mailState.settings.autoArchivePromo ? 7 : 0,
                customRules: gasRulePayload
              }
            })
          });
          totalArchived += (yRes.archivedOtp || 0) + (yRes.archivedPromo || 0);
          summaryParts.push(`Yahoo 整理 ${yRes.processed || 0} 封`);
          if (mailState.settings.autoSyncBills && b && b.isGasConfigured() && Array.isArray(yRes.billCandidates)) {
            for (const cand of yRes.billCandidates.slice(0, 6)) {
              try {
                const imp = await b.gasPost({
                  action: 'importExternalBill',
                  provider: 'yahoo',
                  messageId: cand.id,
                  subject: cand.subject,
                  from: cand.from,
                  body: cand.body,
                  date: cand.date,
                  webUrl: 'https://mail.yahoo.com/'
                });
                if (imp && imp.added) totalBillsAdded++;
              } catch {}
            }
          }
        } catch (err) {
          summaryParts.push(`Yahoo 失敗(${err.message})`);
        }
      }

      await syncAllMail({ silent: true });
      if (totalBillsAdded > 0 && b && b.refreshCalendar) {
        b.refreshCalendar();
      }
      const billTxt = totalBillsAdded > 0 ? `，新增 ${totalBillsAdded} 筆帳單入曆` : '';
      toast(`✨ 整理完成（${summaryParts.join(' / ')}）：歸檔 ${totalArchived} 封${billTxt}`);
    } finally {
      mailState.isOrganizing = false;
      if (mEl.organizeBtn) {
        mEl.organizeBtn.disabled = false;
        mEl.organizeBtn.textContent = '✨ 自動整理';
      }
    }
  }

  /* ========================================================================
     9. 單封信件載入（Lazy Load）、操作、回覆與轉日曆/待辦
     ====================================================================== */

  function getSelectedSummary() {
    if (!mailState.selectedKey) return null;
    return mailState.messages.find((m) => msgKey(m) === mailState.selectedKey) || null;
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
    const clean = String(rawHtml || '')
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/on\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
    return `<!DOCTYPE html><html><head><meta charset="utf-8"><base target="_blank"><style>
      body { font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", sans-serif; font-size: 13px; line-height: 1.55; color: #1c1917; margin: 12px; word-break: break-word; }
      img { max-width: 100%; height: auto; }
      table { max-width: 100% !important; }
      a { color: #2563eb; }
    </style></head><body>${clean}</body></html>`;
  }

  async function selectMessage(msg) {
    const key = msgKey(msg);
    mailState.selectedKey = key;
    if (mEl.splitBody) mEl.splitBody.classList.add('reader-open');
    if (mEl.readerEmpty) mEl.readerEmpty.classList.add('hidden');
    if (mEl.readerContent) mEl.readerContent.classList.remove('hidden');
    if (mEl.replyBox) mEl.replyBox.classList.add('hidden');

    renderMailList();
    renderReaderMeta(msg, null);

    // 若之前已做過 AI 解析直接顯示
    const cachedAi = mailState.aiCache.get(key);
    if (cachedAi) renderAiCard(cachedAi);
    else if (mEl.aiCard) mEl.aiCard.classList.add('hidden');

    // 先檢查 LRU 詳情快取
    let detail = mailState.detailCache.get(key);
    if (!detail) {
      if (mailState.isDemoMail) {
        detail = { ...msg, replyTo: msg.fromEmail, htmlBody: '', plainBody: msg.plainBody || msg.snippet };
        updateDetailCache(key, detail);
      } else {
        if (mEl.bodyLoadingHint) mEl.bodyLoadingHint.textContent = '載入信件內文中…';
        renderBodyContent({ plainBody: msg.snippet || '', htmlBody: '' });
        try {
          if (msg.provider === 'gmail') {
            const res = await bridge().gasGet({ action: 'getMailDetail', messageId: msg.id });
            detail = res.message;
          } else if (msg.provider === 'outlook') {
            detail = await fetchOutlookDetail(msg.id);
          } else if (msg.provider === 'yahoo') {
            detail = await fetchYahooDetail(msg.id);
          }
          if (detail) updateDetailCache(key, detail);
        } catch (err) {
          if (mEl.bodyLoadingHint) mEl.bodyLoadingHint.textContent = `載入內文失敗：${err.message}`;
          return;
        }
      }
    }

    // 確認使用者尚未切走
    if (mailState.selectedKey !== key) return;
    if (mEl.bodyLoadingHint) mEl.bodyLoadingHint.textContent = '';
    renderReaderMeta(msg, detail);
    renderBodyContent(detail);

    // 點開未讀信時自動標為已讀
    if (msg.unread) {
      performMessageAction(msg, 'markRead', { silent: true });
    }
  }

  function renderReaderMeta(msg, detail) {
    const src = detail || msg;
    if (mEl.detailProviderBadge) {
      mEl.detailProviderBadge.textContent = PROVIDER_LABEL[msg.provider] || msg.provider;
      mEl.detailProviderBadge.className = `mail-provider-tag provider-${msg.provider}`;
    }
    if (mEl.detailCatBadge) {
      const cm = CATEGORY_META[msg.category] || CATEGORY_META.general;
      mEl.detailCatBadge.textContent = cm.label;
    }
    if (mEl.detailPriorityBadge) {
      mEl.detailPriorityBadge.classList.toggle('hidden', msg.priority !== 'high');
    }
    if (mEl.detailSubject) mEl.detailSubject.textContent = src.subject || '(無主旨)';
    if (mEl.detailFromName) mEl.detailFromName.textContent = src.fromName || '(未知寄件者)';
    if (mEl.detailFromEmail) mEl.detailFromEmail.textContent = src.fromEmail ? `<${src.fromEmail}>` : '';
    if (mEl.detailDate) mEl.detailDate.textContent = formatFullMailDate(src.date);
    if (mEl.actOpenWebBtn) mEl.actOpenWebBtn.href = src.webUrl || '#';
    if (mEl.actReadBtn) mEl.actReadBtn.textContent = msg.unread ? '✓ 標已讀' : '● 標未讀';
    if (mEl.actStarBtn) mEl.actStarBtn.textContent = msg.starred ? '★ 已加星' : '☆ 星號';
    if (mEl.actToBillBtn) mEl.actToBillBtn.classList.toggle('hidden', msg.category !== 'bill');

    if (mEl.detailAttachments) {
      const atts = (detail && Array.isArray(detail.attachments)) ? detail.attachments : [];
      if (atts.length > 0) {
        mEl.detailAttachments.classList.remove('hidden');
        const frag = document.createDocumentFragment();
        atts.forEach((a) => {
          const chip = document.createElement('span');
          chip.className = 'mail-att-chip';
          const kb = a.size ? ` (${Math.max(1, Math.round(a.size / 1024))} KB)` : '';
          chip.textContent = `📎 ${a.name}${kb}`;
          frag.appendChild(chip);
        });
        mEl.detailAttachments.replaceChildren(frag);
      } else {
        mEl.detailAttachments.classList.add('hidden');
        mEl.detailAttachments.innerHTML = '';
      }
    }
  }

  function renderBodyContent(detail) {
    const hasHtml = Boolean(detail && detail.htmlBody && detail.htmlBody.trim());
    const useHtml = mailState.bodyMode === 'html' && hasHtml;
    if (mEl.modeHtmlBtn) mEl.modeHtmlBtn.classList.toggle('active', useHtml);
    if (mEl.modeTextBtn) mEl.modeTextBtn.classList.toggle('active', !useHtml);

    if (useHtml) {
      mEl.htmlFrame.classList.remove('hidden');
      mEl.plainBody.classList.add('hidden');
      mEl.htmlFrame.srcdoc = buildSandboxedHtmlDoc(detail.htmlBody);
    } else {
      mEl.htmlFrame.classList.add('hidden');
      mEl.htmlFrame.srcdoc = '';
      mEl.plainBody.classList.remove('hidden');
      mEl.plainBody.textContent = (detail && (detail.plainBody || stripHtmlToText(detail.htmlBody))) || '(無內文)';
    }
  }

  function renderAiCard(analysis) {
    if (!mEl.aiCard || !analysis) return;
    mEl.aiCard.classList.remove('hidden');
    const prioMap = { high: '🔥 高優先', normal: '一般', low: '低優先' };
    if (mEl.aiPriorityLabel) mEl.aiPriorityLabel.textContent = prioMap[analysis.priority] || '';
    if (mEl.aiSummaryText) mEl.aiSummaryText.textContent = analysis.summary || '';

    // 建議加入日曆 / Tasks 按鈕
    if (mEl.aiSuggestions) {
      const frag = document.createDocumentFragment();
      if (analysis.suggestedEvent && analysis.suggestedEvent.title) {
        const ev = analysis.suggestedEvent;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mail-ai-suggest-btn';
        btn.textContent = `📅 加入日曆：${ev.title}${ev.date ? ' (' + ev.date + ')' : ''}`;
        btn.addEventListener('click', () => {
          bridge().openAddModalWithPrefill({
            type: 'event',
            title: ev.title,
            date: ev.date,
            startTime: ev.startTime,
            endTime: ev.endTime,
            location: ev.location || '',
            notes: `由郵件自動擷取：${analysis.summary || ''}`
          });
        });
        frag.appendChild(btn);
      }
      if (analysis.suggestedTask && analysis.suggestedTask.title) {
        const tk = analysis.suggestedTask;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mail-ai-suggest-btn';
        btn.textContent = `✅ 加入待辦：${tk.title}`;
        btn.addEventListener('click', () => {
          bridge().openAddModalWithPrefill({
            type: 'task',
            title: tk.title,
            date: tk.dueDate || '',
            notes: tk.notes || analysis.summary || ''
          });
        });
        frag.appendChild(btn);
      }
      mEl.aiSuggestions.replaceChildren(frag);
    }

    // 快速回覆建議
    if (mEl.aiQuickReplies) {
      const frag = document.createDocumentFragment();
      (analysis.quickReplies || []).slice(0, 3).forEach((text) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mail-mini-btn';
        btn.textContent = `💬 ${text}`;
        btn.addEventListener('click', () => {
          openReplyBox(text);
        });
        frag.appendChild(btn);
      });
      mEl.aiQuickReplies.replaceChildren(frag);
    }
  }

  async function performMessageAction(msg, op, { silent = false } = {}) {
    const key = msgKey(msg);
    const prevUnread = msg.unread;
    const prevStar = msg.starred;

    // 樂觀更新 UI
    if (op === 'markRead') msg.unread = false;
    else if (op === 'markUnread') msg.unread = true;
    else if (op === 'star') msg.starred = true;
    else if (op === 'unstar') msg.starred = false;
    else if (op === 'archive' || op === 'trash') {
      mailState.messages = mailState.messages.filter((m) => msgKey(m) !== key);
      mailState.detailCache.delete(key);
      if (mailState.selectedKey === key) {
        mailState.selectedKey = null;
        if (mEl.htmlFrame) mEl.htmlFrame.srcdoc = '';
        if (mEl.readerContent) mEl.readerContent.classList.add('hidden');
        if (mEl.readerEmpty) mEl.readerEmpty.classList.remove('hidden');
        if (mEl.splitBody) mEl.splitBody.classList.remove('reader-open');
      }
    }

    recomputeUnreadCounts();
    renderMailList();
    if (mailState.selectedKey === key) {
      renderReaderMeta(msg, mailState.detailCache.get(key));
    }

    if (mailState.isDemoMail) {
      await saveMailCache();
      if (!silent) {
        const opName = { markRead: '已標記為已讀', markUnread: '已標記為未讀', star: '已加星號', unstar: '已取消星號', archive: '已歸檔（示範）', trash: '已刪除（示範）' };
        toast(opName[op] || '已完成');
      }
      return;
    }

    try {
      if (msg.provider === 'gmail') {
        await bridge().gasPost({ action: 'mailAction', op, messageId: msg.id, threadId: msg.threadId });
      } else if (msg.provider === 'outlook') {
        await executeOutlookAction(msg.id, op);
      } else if (msg.provider === 'yahoo') {
        await executeYahooAction(msg.id, op);
      }
      await saveMailCache();
      if (!silent) {
        const opName = { markRead: '已標記已讀', markUnread: '已標記未讀', star: '已加星號', unstar: '已取消星號', archive: '已歸檔', trash: '已移至垃圾桶' };
        toast(opName[op] || '操作成功');
      }
    } catch (err) {
      // 失敗還原
      msg.unread = prevUnread;
      msg.starred = prevStar;
      recomputeUnreadCounts();
      renderMailList();
      toast(`操作失敗：${err.message}`, true);
    }
  }

  function openReplyBox(prefillText = '') {
    const msg = getSelectedSummary();
    if (!msg) return;
    const detail = mailState.detailCache.get(msgKey(msg)) || msg;
    if (mEl.replyTargetLabel) {
      mEl.replyTargetLabel.textContent = `回覆給：${detail.fromName} <${detail.replyTo || detail.fromEmail}>（${PROVIDER_LABEL[msg.provider]}）`;
    }
    if (mEl.replyBox) mEl.replyBox.classList.remove('hidden');
    if (prefillText && mEl.replyTextarea) mEl.replyTextarea.value = prefillText;
    if (mEl.replyTextarea) mEl.replyTextarea.focus();
  }

  async function handleSendReply() {
    const msg = getSelectedSummary();
    if (!msg) return;
    const text = (mEl.replyTextarea ? mEl.replyTextarea.value : '').trim();
    if (!text) {
      toast('請輸入回覆內容', true);
      return;
    }
    const detail = mailState.detailCache.get(msgKey(msg)) || msg;
    mEl.replySendBtn.disabled = true;
    mEl.replySendBtn.textContent = '傳送中…';
    try {
      if (mailState.isDemoMail) {
        toast('✉️ 示範模式：已模擬傳送回覆！');
      } else if (msg.provider === 'gmail') {
        await bridge().gasPost({ action: 'sendMail', replyToMessageId: msg.id, body: text });
        toast('✅ 已透過 Gmail 傳送回覆');
      } else if (msg.provider === 'outlook') {
        await sendOutlookMail({ replyToMessageId: msg.id, body: text });
        toast('✅ 已透過 Outlook 傳送回覆');
      } else if (msg.provider === 'yahoo') {
        const subj = /^re:/i.test(detail.subject) ? detail.subject : `Re: ${detail.subject}`;
        await sendYahooMail({
          to: detail.replyTo || detail.fromEmail,
          subject: subj,
          body: text,
          inReplyTo: detail.messageIdHeader || undefined
        });
        toast('✅ 已透過 Yahoo 傳送回覆');
      }
      mEl.replyTextarea.value = '';
      mEl.replyBox.classList.add('hidden');
    } catch (err) {
      toast(`回覆失敗：${err.message}`, true);
    } finally {
      mEl.replySendBtn.disabled = false;
      mEl.replySendBtn.textContent = '傳送回覆';
    }
  }

  /* ========================================================================
     10. 渲染介面（列表、徽章、狀態條、設定分頁）
     ====================================================================== */

  function formatShortMailDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    return `${d.getMonth() + 1}/${d.getDate()}`;
  }

  function formatFullMailDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function renderHeaderAndBadges() {
    const totalUnread = mailState.unreadCounts.all || 0;
    if (mEl.mailNavUnreadBadge) {
      mEl.mailNavUnreadBadge.textContent = totalUnread > 99 ? '99+' : String(totalUnread);
      mEl.mailNavUnreadBadge.classList.toggle('hidden', totalUnread <= 0);
    }
    if (mEl.countAll) mEl.countAll.textContent = String(mailState.messages.length);
    if (mEl.countGmail) mEl.countGmail.textContent = String(mailState.messages.filter((m) => m.provider === 'gmail').length);
    if (mEl.countOutlook) mEl.countOutlook.textContent = String(mailState.messages.filter((m) => m.provider === 'outlook').length);
    if (mEl.countYahoo) mEl.countYahoo.textContent = String(mailState.messages.filter((m) => m.provider === 'yahoo').length);

    if (mEl.mailSyncMeta) {
      if (mailState.isSyncing) {
        mEl.mailSyncMeta.textContent = '同步中…';
      } else if (mailState.isDemoMail) {
        mEl.mailSyncMeta.textContent = '預覽示範模式';
      } else if (mailState.lastSyncAt) {
        const t = new Date(mailState.lastSyncAt);
        mEl.mailSyncMeta.textContent = `已同步 ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
      }
    }
  }

  function renderStatusBanner() {
    if (!mEl.statusBanner || !mEl.statusBannerText) return;
    if (mailState.isDemoMail) {
      mEl.statusBanner.classList.remove('hidden');
      mEl.statusBannerText.innerHTML = '目前為<strong>郵件預覽示範資料</strong>（可體驗自動整理、AI 摘要與轉日曆）';
    } else if (mailState.syncErrors.length > 0) {
      mEl.statusBanner.classList.remove('hidden');
      mEl.statusBannerText.textContent = `⚠️ ${mailState.syncErrors.join(' ｜ ')}`;
    } else {
      mEl.statusBanner.classList.add('hidden');
    }
  }

  function getFilteredMessages() {
    const q = mailState.searchQuery.trim().toLowerCase();
    return mailState.messages.filter((m) => {
      if (mailState.providerFilter !== 'all' && m.provider !== mailState.providerFilter) return false;
      if (mailState.categoryFilter === 'unread' && !m.unread) return false;
      if (mailState.categoryFilter === 'starred' && !m.starred) return false;
      if (mailState.categoryFilter === 'high' && m.priority !== 'high') return false;
      if (
        !['all', 'unread', 'starred', 'high'].includes(mailState.categoryFilter) &&
        m.category !== mailState.categoryFilter
      ) {
        return false;
      }
      if (q) {
        const hay = `${m.fromName} ${m.fromEmail} ${m.subject} ${m.snippet}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderMailList() {
    if (!mEl.listContainer) return;
    const filtered = getFilteredMessages();
    const frag = document.createDocumentFragment();

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'mail-reader-empty';
      empty.style.padding = '28px 14px';

      const icon = document.createElement('div');
      icon.className = 'mail-reader-empty-icon';
      icon.textContent = mailState.syncErrors.length > 0 ? '⚠️' : '✨';

      const title = document.createElement('div');
      title.className = 'mail-reader-empty-title';
      title.textContent = mailState.syncErrors.length > 0 ? '信箱尚未完成連線同步' : '目前沒有符合的信件';

      const sub = document.createElement('div');
      sub.className = 'mail-reader-empty-sub';
      sub.textContent = mailState.syncErrors.length > 0
        ? mailState.syncErrors.join('；')
        : '試試切換信箱來源、分類條件或點上方「↻ 同步」';

      empty.appendChild(icon);
      empty.appendChild(title);
      empty.appendChild(sub);

      if (mailState.syncErrors.length > 0 || mailState.messages.length === 0) {
        const cfgBtn = document.createElement('button');
        cfgBtn.type = 'button';
        cfgBtn.className = 'mail-action-chip accent';
        cfgBtn.style.marginTop = '6px';
        cfgBtn.textContent = '⚙️ 開啟郵件與 AI 設定';
        cfgBtn.addEventListener('click', () => bridge().openSettings('mail'));
        empty.appendChild(cfgBtn);
      }

      frag.appendChild(empty);
      mEl.listContainer.replaceChildren(frag);
      return;
    }

    filtered.forEach((m) => {
      const key = msgKey(m);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `mail-item-card${m.unread ? ' unread' : ''}${mailState.selectedKey === key ? ' active' : ''}`;

      const top = document.createElement('div');
      top.className = 'mail-item-top';

      const senderWrap = document.createElement('div');
      senderWrap.className = 'mail-item-sender-wrap';
      if (m.unread) {
        const dot = document.createElement('span');
        dot.className = 'mail-unread-dot';
        senderWrap.appendChild(dot);
      }
      const sender = document.createElement('span');
      sender.className = 'mail-item-sender';
      sender.textContent = m.fromName || m.fromEmail || '(未知寄件者)';
      senderWrap.appendChild(sender);

      const dateSpan = document.createElement('span');
      dateSpan.className = 'mail-item-date';
      dateSpan.textContent = formatShortMailDate(m.date);

      top.appendChild(senderWrap);
      top.appendChild(dateSpan);

      const subj = document.createElement('div');
      subj.className = 'mail-item-subject';
      subj.textContent = m.subject || '(無主旨)';

      const snip = document.createElement('div');
      snip.className = 'mail-item-snippet';
      snip.textContent = m.snippet || '';

      const tags = document.createElement('div');
      tags.className = 'mail-item-tags';

      const provTag = document.createElement('span');
      provTag.className = `mail-provider-tag provider-${m.provider}`;
      provTag.textContent = PROVIDER_LABEL[m.provider] || m.provider;
      tags.appendChild(provTag);

      if (m.category && m.category !== 'general') {
        const catTag = document.createElement('span');
        catTag.className = 'mail-cat-tag';
        catTag.textContent = (CATEGORY_META[m.category] && CATEGORY_META[m.category].label) || m.category;
        tags.appendChild(catTag);
      }
      if (m.starred) {
        const st = document.createElement('span');
        st.className = 'mail-star-indicator';
        st.textContent = '★';
        tags.appendChild(st);
      }
      if (m.hasAttachments) {
        const att = document.createElement('span');
        att.className = 'mail-cat-tag';
        att.textContent = '📎';
        tags.appendChild(att);
      }

      card.appendChild(top);
      card.appendChild(subj);
      card.appendChild(snip);
      card.appendChild(tags);
      card.addEventListener('click', () => selectMessage(m));
      frag.appendChild(card);
    });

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
      renderMailList();
      renderStatusBanner();
      if (
        !mailState.lastSyncAt ||
        mailState.messages.length === 0 ||
        mailState.syncErrors.length > 0 ||
        Date.now() - mailState.lastSyncAt > 3 * 60 * 1000
      ) {
        syncAllMail({ silent: true });
      }
    } else {
      // 切回日曆時主動釋放 iframe HTML 記憶體
      if (mEl.htmlFrame) mEl.htmlFrame.srcdoc = '';
    }
  }

  /* ========================================================================
     11. 設定頁同步與自訂規則管理
     ====================================================================== */

  function renderCustomRulesList() {
    if (!mEl.customRulesList) return;
    const rules = Array.isArray(mailState.settings.customRules) ? mailState.settings.customRules : [];
    const frag = document.createDocumentFragment();
    if (rules.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'helper-text';
      empty.style.padding = '6px';
      empty.textContent = '尚未新增自訂規則（內建已包含帳單、物流、驗證碼、工作與促銷規則）。';
      frag.appendChild(empty);
    } else {
      const actText = { label: '僅分類', star: '加星號', read: '標已讀', archive: '已讀並歸檔' };
      rules.forEach((r) => {
        const row = document.createElement('div');
        row.className = 'holiday-mgr-row';
        const info = document.createElement('div');
        info.className = 'holiday-mgr-info';
        const kw = document.createElement('span');
        kw.className = 'holiday-mgr-date';
        kw.textContent = r.keyword;
        const desc = document.createElement('span');
        desc.className = 'holiday-mgr-name';
        const catLb = (CATEGORY_META[r.category] && CATEGORY_META[r.category].label) || r.category;
        desc.textContent = `→ ${catLb} · ${actText[r.action] || '僅分類'}`;
        info.appendChild(kw);
        info.appendChild(desc);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'holiday-mgr-action delete';
        delBtn.textContent = '刪除';
        delBtn.addEventListener('click', () => {
          mailState.settings.customRules = mailState.settings.customRules.filter((x) => x.id !== r.id);
          renderCustomRulesList();
        });

        row.appendChild(info);
        row.appendChild(delBtn);
        frag.appendChild(row);
      });
    }
    mEl.customRulesList.replaceChildren(frag);
  }

  function populateMailSettingsUI() {
    const s = mailState.settings;
    if (mEl.gmailEnabledToggle) mEl.gmailEnabledToggle.checked = s.gmailEnabled !== false;
    if (mEl.gmailStatusText) {
      const b = bridge();
      if (b && b.isGasConfigured()) {
        mEl.gmailStatusText.textContent = '✅ 已偵測到 Google Apps Script 連線，可直接收發 Gmail（請確認 Code.gs 已更新至 v2.1.0）';
        mEl.gmailStatusText.className = 'helper-text ok';
      } else {
        mEl.gmailStatusText.textContent = 'ℹ️ 請先至「🔗 日曆」分頁填入 GAS Web App 網址與 Token，即可自動啟用 Gmail。';
        mEl.gmailStatusText.className = 'helper-text';
      }
    }
    if (mEl.outlookClientIdInput) mEl.outlookClientIdInput.value = s.outlookClientId || '';
    if (mEl.outlookStatusText) {
      if (isOutlookConnected()) {
        mEl.outlookStatusText.textContent = `✅ 已登入 Outlook：${s.outlookAuth.email || '已連線'}`;
        mEl.outlookStatusText.className = 'helper-text ok';
        if (mEl.outlookLogoutBtn) mEl.outlookLogoutBtn.classList.remove('hidden');
      } else {
        mEl.outlookStatusText.textContent = '尚未登入 Outlook 帳號';
        mEl.outlookStatusText.className = 'helper-text';
        if (mEl.outlookLogoutBtn) mEl.outlookLogoutBtn.classList.add('hidden');
      }
    }
    if (mEl.yahooProxyUrlInput) mEl.yahooProxyUrlInput.value = s.yahooProxyUrl || 'http://127.0.0.1:3847';
    if (mEl.yahooProxyTokenInput) mEl.yahooProxyTokenInput.value = s.yahooProxyToken || '';
    if (mEl.yahooStatusText) {
      mEl.yahooStatusText.textContent = isYahooConfigured() ? '已填入 Yahoo 代理設定，可點上方「測試 Yahoo 代理連線」驗證' : '尚未設定 Yahoo 代理（詳見專案內 mail-proxy/README.md）';
      mEl.yahooStatusText.className = 'helper-text';
    }
    if (mEl.geminiApiKeyInput) mEl.geminiApiKeyInput.value = s.geminiApiKey || '';
    if (mEl.geminiModelSelect) mEl.geminiModelSelect.value = s.geminiModel || 'gemini-2.5-flash';
    if (mEl.autoLabelToggle) mEl.autoLabelToggle.checked = s.autoApplyLabels !== false;
    if (mEl.autoArchiveOtpToggle) mEl.autoArchiveOtpToggle.checked = s.autoArchiveOtp !== false;
    if (mEl.autoArchivePromoToggle) mEl.autoArchivePromoToggle.checked = s.autoArchivePromo !== false;
    if (mEl.autoBillSyncToggle) mEl.autoBillSyncToggle.checked = s.autoSyncBills !== false;
    if (mEl.mailNotifToggle) mEl.mailNotifToggle.checked = s.desktopMailNotif !== false;
    renderCustomRulesList();
  }

  async function saveMailSettingsFromUI() {
    if (mEl.gmailEnabledToggle) mailState.settings.gmailEnabled = mEl.gmailEnabledToggle.checked;
    if (mEl.outlookClientIdInput) mailState.settings.outlookClientId = mEl.outlookClientIdInput.value.trim();
    if (mEl.yahooProxyUrlInput) mailState.settings.yahooProxyUrl = mEl.yahooProxyUrlInput.value.trim();
    if (mEl.yahooProxyTokenInput) mailState.settings.yahooProxyToken = mEl.yahooProxyTokenInput.value.trim();
    if (mEl.geminiApiKeyInput) mailState.settings.geminiApiKey = mEl.geminiApiKeyInput.value.trim();
    if (mEl.geminiModelSelect) mailState.settings.geminiModel = mEl.geminiModelSelect.value || 'gemini-2.5-flash';
    if (mEl.autoLabelToggle) mailState.settings.autoApplyLabels = mEl.autoLabelToggle.checked;
    if (mEl.autoArchiveOtpToggle) mailState.settings.autoArchiveOtp = mEl.autoArchiveOtpToggle.checked;
    if (mEl.autoArchivePromoToggle) mailState.settings.autoArchivePromo = mEl.autoArchivePromoToggle.checked;
    if (mEl.autoBillSyncToggle) mailState.settings.autoSyncBills = mEl.autoBillSyncToggle.checked;
    if (mEl.mailNotifToggle) mailState.settings.desktopMailNotif = mEl.mailNotifToggle.checked;

    await mailStorageSet(STORAGE_KEY_MAIL_SETTINGS, mailState.settings);
    if (mailState.view === 'mail') {
      syncAllMail({ silent: true });
    }
  }

  /* ========================================================================
     12. 事件綁定與初始化
     ====================================================================== */

  function bindMailEvents() {
    if (mEl.viewTabCalendar) mEl.viewTabCalendar.addEventListener('click', () => setAppView('calendar'));
    if (mEl.viewTabMail) mEl.viewTabMail.addEventListener('click', () => setAppView('mail'));

    mEl.providerBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        mailState.providerFilter = btn.dataset.mailProvider || 'all';
        mEl.providerBtns.forEach((b) => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        renderMailList();
      });
    });

    mEl.catBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        mailState.categoryFilter = btn.dataset.mailCat || 'all';
        mEl.catBtns.forEach((b) => b.classList.toggle('active', b === btn));
        renderMailList();
      });
    });

    if (mEl.searchInput) {
      mEl.searchInput.addEventListener('input', () => {
        mailState.searchQuery = mEl.searchInput.value;
        renderMailList();
      });
      mEl.searchInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          syncAllMail({ q: mEl.searchInput.value.trim() });
        }
      });
    }
    if (mEl.remoteSearchBtn) {
      mEl.remoteSearchBtn.addEventListener('click', () => {
        syncAllMail({ q: (mEl.searchInput ? mEl.searchInput.value : '').trim() });
      });
    }

    if (mEl.syncBtn) mEl.syncBtn.addEventListener('click', () => syncAllMail({ q: (mEl.searchInput ? mEl.searchInput.value : '').trim() }));
    if (mEl.organizeBtn) mEl.organizeBtn.addEventListener('click', handleAutoOrganizeAll);
    if (mEl.openSettingsBannerBtn) mEl.openSettingsBannerBtn.addEventListener('click', () => bridge().openSettings('mail'));

    // Popup 模式下顯示「在側邊欄寬版看信」按鈕
    const urlParams = new URLSearchParams(window.location.search);
    if (mEl.openSidePanelBtn && urlParams.get('shellMode') === 'popup' && !window.AndroidBridge) {
      mEl.openSidePanelBtn.classList.remove('hidden');
      mEl.openSidePanelBtn.addEventListener('click', () => {
        if (window.parent && window.parent !== window) {
          window.parent.postMessage({ type: 'SMARTCAL_OPEN_SIDEPANEL' }, '*');
        }
      });
    }

    if (mEl.readerBackBtn) {
      mEl.readerBackBtn.addEventListener('click', () => {
        if (mEl.splitBody) mEl.splitBody.classList.remove('reader-open');
      });
    }

    // 單封操作按鈕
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
    if (mEl.actTrashBtn) {
      mEl.actTrashBtn.addEventListener('click', () => {
        const msg = getSelectedSummary();
        if (msg) performMessageAction(msg, 'trash');
      });
    }
    if (mEl.actReplyBtn) mEl.actReplyBtn.addEventListener('click', () => openReplyBox());

    if (mEl.actAiBtn) {
      mEl.actAiBtn.addEventListener('click', async () => {
        const msg = getSelectedSummary();
        if (!msg) return;
        const key = msgKey(msg);
        const detail = mailState.detailCache.get(key) || msg;
        mEl.actAiBtn.disabled = true;
        mEl.actAiBtn.textContent = '✨ 分析中…';
        try {
          const analysis = await runAiAnalyze(detail);
          mailState.aiCache.set(key, analysis);
          if (analysis.category) msg.category = analysis.category;
          if (analysis.priority) msg.priority = analysis.priority;
          renderAiCard(analysis);
          renderMailList();
        } catch (err) {
          toast(`AI 分析失敗：${err.message}`, true);
        } finally {
          mEl.actAiBtn.disabled = false;
          mEl.actAiBtn.textContent = '✨ AI 摘要';
        }
      });
    }

    if (mEl.actToEventBtn) {
      mEl.actToEventBtn.addEventListener('click', () => {
        const msg = getSelectedSummary();
        if (!msg) return;
        const detail = mailState.detailCache.get(msgKey(msg)) || msg;
        bridge().openAddModalWithPrefill({
          type: 'event',
          title: msg.subject,
          notes: `📧 來源：${msg.fromName} <${msg.fromEmail}> (${PROVIDER_LABEL[msg.provider]})\n\n${(detail.plainBody || msg.snippet || '').slice(0, 400)}`
        });
      });
    }

    if (mEl.actToTaskBtn) {
      mEl.actToTaskBtn.addEventListener('click', () => {
        const msg = getSelectedSummary();
        if (!msg) return;
        const detail = mailState.detailCache.get(msgKey(msg)) || msg;
        bridge().openAddModalWithPrefill({
          type: 'task',
          title: `處理信件：${msg.subject}`,
          notes: `📧 寄件者：${msg.fromName} <${msg.fromEmail}>\n${(detail.plainBody || msg.snippet || '').slice(0, 300)}`
        });
      });
    }

    if (mEl.actToBillBtn) {
      mEl.actToBillBtn.addEventListener('click', async () => {
        const msg = getSelectedSummary();
        if (!msg) return;
        const detail = mailState.detailCache.get(msgKey(msg)) || msg;
        const b = bridge();
        if (!b || !b.isGasConfigured()) {
          b.openAddModalWithPrefill({
            type: 'bill',
            title: msg.subject,
            notes: (detail.plainBody || msg.snippet || '').slice(0, 400)
          });
          return;
        }
        try {
          const res = await b.gasPost({
            action: 'importExternalBill',
            provider: msg.provider,
            messageId: msg.id,
            subject: msg.subject,
            from: `${msg.fromName} <${msg.fromEmail}>`,
            body: detail.plainBody || msg.snippet || '',
            date: msg.date,
            webUrl: msg.webUrl
          });
          if (res.added) {
            toast(`💳 已自動寫入繳費日曆：${res.bill.title}（${res.bill.dueDate}）`);
            b.refreshCalendar();
          } else {
            toast(res.reason || '未偵測到明確繳費截止日，已開啟手動新增', false);
            b.openAddModalWithPrefill({
              type: 'bill',
              title: msg.subject,
              notes: (detail.plainBody || msg.snippet || '').slice(0, 400)
            });
          }
        } catch (err) {
          toast(`寫入帳單失敗：${err.message}`, true);
        }
      });
    }

    // 內文檢視模式切換
    if (mEl.modeHtmlBtn) {
      mEl.modeHtmlBtn.addEventListener('click', () => {
        mailState.bodyMode = 'html';
        const msg = getSelectedSummary();
        if (msg) renderBodyContent(mailState.detailCache.get(msgKey(msg)) || msg);
      });
    }
    if (mEl.modeTextBtn) {
      mEl.modeTextBtn.addEventListener('click', () => {
        mailState.bodyMode = 'text';
        const msg = getSelectedSummary();
        if (msg) renderBodyContent(mailState.detailCache.get(msgKey(msg)) || msg);
      });
    }

    // 回覆區事件
    if (mEl.replyCancelBtn) mEl.replyCancelBtn.addEventListener('click', () => mEl.replyBox.classList.add('hidden'));
    if (mEl.replySendBtn) mEl.replySendBtn.addEventListener('click', handleSendReply);
    if (mEl.aiDraftBtn) {
      mEl.aiDraftBtn.addEventListener('click', async () => {
        const msg = getSelectedSummary();
        if (!msg) return;
        const detail = mailState.detailCache.get(msgKey(msg)) || msg;
        const tone = mEl.replyToneSelect ? mEl.replyToneSelect.value : '禮貌簡潔';
        mEl.aiDraftBtn.disabled = true;
        mEl.aiDraftBtn.textContent = '✨ 擬稿中…';
        try {
          const draft = await runAiDraftReply(detail, tone);
          if (mEl.replyTextarea) mEl.replyTextarea.value = draft;
          toast('✨ AI 回覆草稿已產生，確認後即可傳送');
        } catch (err) {
          toast(`AI 擬稿失敗：${err.message}`, true);
        } finally {
          mEl.aiDraftBtn.disabled = false;
          mEl.aiDraftBtn.textContent = '✨ AI 擬稿';
        }
      });
    }

    // 撰寫新信彈窗
    const closeCompose = () => mEl.composeModal && mEl.composeModal.classList.add('hidden');
    if (mEl.composeBtn) {
      mEl.composeBtn.addEventListener('click', () => {
        if (mEl.composeProviderSelect) {
          if (mailState.providerFilter !== 'all') mEl.composeProviderSelect.value = mailState.providerFilter;
          else if (isGmailEnabled()) mEl.composeProviderSelect.value = 'gmail';
          else if (isOutlookConnected()) mEl.composeProviderSelect.value = 'outlook';
          else if (isYahooConfigured()) mEl.composeProviderSelect.value = 'yahoo';
        }
        mEl.composeModal.classList.remove('hidden');
        if (mEl.composeToInput) mEl.composeToInput.focus();
      });
    }
    if (mEl.closeComposeModalBtn) mEl.closeComposeModalBtn.addEventListener('click', closeCompose);
    if (mEl.cancelComposeBtn) mEl.cancelComposeBtn.addEventListener('click', closeCompose);
    if (mEl.composeModal) {
      mEl.composeModal.addEventListener('click', (e) => {
        if (e.target === mEl.composeModal) closeCompose();
      });
    }
    if (mEl.composeForm) {
      mEl.composeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const provider = mEl.composeProviderSelect.value;
        const to = mEl.composeToInput.value.trim();
        const cc = mEl.composeCcInput.value.trim();
        const subject = mEl.composeSubjectInput.value.trim();
        const body = mEl.composeBodyInput.value.trim();
        if (!to || !body) return;

        mEl.sendComposeBtn.disabled = true;
        mEl.sendComposeBtn.textContent = '寄出中…';
        try {
          if (mailState.isDemoMail) {
            toast(`✉️ 示範模式：已模擬透過 ${PROVIDER_LABEL[provider]} 寄出信件！`);
          } else if (provider === 'gmail') {
            await bridge().gasPost({ action: 'sendMail', to, cc, subject, body });
            toast('✅ 已透過 Gmail 寄出信件');
          } else if (provider === 'outlook') {
            await sendOutlookMail({ to, cc, subject, body });
            toast('✅ 已透過 Outlook 寄出信件');
          } else if (provider === 'yahoo') {
            await sendYahooMail({ to, cc, subject, body });
            toast('✅ 已透過 Yahoo 寄出信件');
          }
          mEl.composeForm.reset();
          closeCompose();
        } catch (err) {
          toast(`寄信失敗：${err.message}`, true);
        } finally {
          mEl.sendComposeBtn.disabled = false;
          mEl.sendComposeBtn.textContent = '寄出信件';
        }
      });
    }

    // 設定頁互動：Outlook 登入 / 登出 / 複製 Redirect URI
    if (mEl.outlookLoginBtn) {
      mEl.outlookLoginBtn.addEventListener('click', async () => {
        mEl.outlookStatusText.textContent = '開啟 Microsoft 登入視窗中…';
        mEl.outlookStatusText.className = 'helper-text';
        try {
          const email = await loginOutlook();
          mEl.outlookStatusText.textContent = `✅ 登入成功：${email}`;
          mEl.outlookStatusText.className = 'helper-text ok';
          if (mEl.outlookLogoutBtn) mEl.outlookLogoutBtn.classList.remove('hidden');
          toast(`已綁定 Outlook：${email}`);
        } catch (err) {
          mEl.outlookStatusText.textContent = `❌ 登入失敗：${err.message}`;
          mEl.outlookStatusText.className = 'helper-text err';
        }
      });
    }
    if (mEl.outlookLogoutBtn) {
      mEl.outlookLogoutBtn.addEventListener('click', async () => {
        mailState.settings.outlookAuth = null;
        await mailStorageSet(STORAGE_KEY_MAIL_SETTINGS, mailState.settings);
        populateMailSettingsUI();
        toast('已登出 Outlook');
      });
    }
    if (mEl.copyOutlookRedirectBtn) {
      mEl.copyOutlookRedirectBtn.addEventListener('click', async () => {
        const uri = await getOutlookRedirectUri();
        try {
          await navigator.clipboard.writeText(uri);
          mEl.outlookStatusText.textContent = `📋 已複製 Redirect URI：${uri}`;
          mEl.outlookStatusText.className = 'helper-text ok';
        } catch {
          mEl.outlookStatusText.textContent = `Redirect URI：${uri}`;
        }
      });
    }

    // 設定頁互動：Yahoo 代理測試與密碼顯示切換
    if (mEl.toggleYahooTokenVisBtn && mEl.yahooProxyTokenInput) {
      mEl.toggleYahooTokenVisBtn.addEventListener('click', () => {
        const isPw = mEl.yahooProxyTokenInput.type === 'password';
        mEl.yahooProxyTokenInput.type = isPw ? 'text' : 'password';
        mEl.toggleYahooTokenVisBtn.textContent = isPw ? '隱藏' : '顯示';
      });
    }
    if (mEl.toggleGeminiKeyVisBtn && mEl.geminiApiKeyInput) {
      mEl.toggleGeminiKeyVisBtn.addEventListener('click', () => {
        const isPw = mEl.geminiApiKeyInput.type === 'password';
        mEl.geminiApiKeyInput.type = isPw ? 'text' : 'password';
        mEl.toggleGeminiKeyVisBtn.textContent = isPw ? '隱藏' : '顯示';
      });
    }
    if (mEl.testYahooProxyBtn) {
      mEl.testYahooProxyBtn.addEventListener('click', async () => {
        const url = mEl.yahooProxyUrlInput.value.trim();
        const tok = mEl.yahooProxyTokenInput.value.trim();
        mEl.yahooStatusText.textContent = '測試 Yahoo IMAP 代理連線中…';
        mEl.yahooStatusText.className = 'helper-text';
        try {
          const res = await yahooFetch('/health', {}, url, tok);
          mEl.yahooStatusText.textContent = `✅ Yahoo 代理連線成功！帳號：${res.email}（收件匣未讀 ${res.unreadCount} 封）`;
          mEl.yahooStatusText.className = 'helper-text ok';
        } catch (err) {
          mEl.yahooStatusText.textContent = `❌ 連線失敗：${err.message}`;
          mEl.yahooStatusText.className = 'helper-text err';
        }
      });
    }

    // 自訂整理規則新增
    if (mEl.ruleAddBtn) {
      mEl.ruleAddBtn.addEventListener('click', () => {
        const keyword = (mEl.ruleKeywordInput ? mEl.ruleKeywordInput.value : '').trim();
        if (!keyword) {
          toast('請輸入規則關鍵字或寄件者', true);
          return;
        }
        const rule = {
          id: `rule_${Date.now()}`,
          keyword,
          category: mEl.ruleCategorySelect ? mEl.ruleCategorySelect.value : 'work',
          action: mEl.ruleActionSelect ? mEl.ruleActionSelect.value : 'label'
        };
        mailState.settings.customRules = [...(mailState.settings.customRules || []), rule];
        if (mEl.ruleKeywordInput) mEl.ruleKeywordInput.value = '';
        renderCustomRulesList();
        toast(`已新增規則「${keyword}」`);
      });
    }

    // 測試 Gmail 收信連線（確認 GAS Code.gs 是否已升級至 v2.1.0）
    if (mEl.testGmailMailBtn) {
      mEl.testGmailMailBtn.addEventListener('click', async () => {
        const b = bridge();
        if (!b || !b.isGasConfigured()) {
          mEl.gmailStatusText.textContent = '❌ 請先至「🔗 日曆」分頁填寫並儲存 GAS Web App 網址與 API Token';
          mEl.gmailStatusText.className = 'helper-text err';
          return;
        }
        mEl.gmailStatusText.textContent = '測試 Gmail 收信端點中…';
        mEl.gmailStatusText.className = 'helper-text';
        try {
          const res = await b.gasGet({ action: 'getMailList', limit: 3, folder: 'inbox' });
          const count = Array.isArray(res.messages) ? res.messages.length : 0;
          mEl.gmailStatusText.textContent = `✅ Gmail 收信正常（Code.gs v${res.apiVersion || '2.1.0'}，收件匣未讀 ${res.unreadCount || 0} 封，已讀到 ${count} 封樣本）`;
          mEl.gmailStatusText.className = 'helper-text ok';
        } catch (err) {
          mEl.gmailStatusText.textContent = `❌ ${formatGmailSyncError(err)}`;
          mEl.gmailStatusText.className = 'helper-text err';
        }
      });
    }

    // 快捷鍵：Alt+1 切日曆、Alt+2 切郵件
    document.addEventListener('keydown', (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') {
          e.preventDefault();
          setAppView('calendar');
        } else if (e.key === '2') {
          e.preventDefault();
          setAppView('mail');
        }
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
      }
      if (cachedMail.unreadCounts) {
        mailState.unreadCounts = { ...mailState.unreadCounts, ...cachedMail.unreadCounts };
      }
      if (Array.isArray(cachedMail.syncErrors)) {
        mailState.syncErrors = cachedMail.syncErrors;
      }
      mailState.lastSyncAt = cachedMail.lastSyncAt || null;
      mailState.isDemoMail = Boolean(cachedMail.isDemoMail);
    }

    bindMailEvents();
    renderHeaderAndBadges();

    // 若 URL 帶 ?view=mail（例如從側邊欄看信按鈕開啟）直接切到郵件頁
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('view') === 'mail') {
      setAppView('mail');
    }
  }

  window.SmartCalMail = {
    onSettingsOpen: populateMailSettingsUI,
    onSettingsTabVisible: populateMailSettingsUI,
    onSettingsSave: saveMailSettingsFromUI,
    setView: setAppView,
    syncNow: () => syncAllMail()
  };

  document.addEventListener('DOMContentLoaded', () => {
    // 稍候讓 sidepanel.js 的 init() 先讀完基本設定
    setTimeout(() => {
      initMailModule().catch((err) => console.error('Mail module init error:', err));
    }, 60);
  });
})();
