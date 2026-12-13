/* ==========================================================================
   Smart Calendar v2.2.0 — Checker Plus Style Mail Inbox
   Gmail (GAS 原生分類與篩選標籤) + Outlook (Graph) + Yahoo (IMAP Proxy) + Gemini AI
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE_KEY_MAIL_SETTINGS = 'smartcal_mail_settings_v1';
  const STORAGE_KEY_MAIL_CACHE = 'smartcal_mail_cache_v1';
  const MAX_DETAIL_CACHE = 8; // 限制記憶體內最多快取 8 封完整內文，保持超低 RAM
  const MAX_LIST_ITEMS = 50;

  const DEFAULT_MAIL_SETTINGS = {
    gmailEnabled: true,
    outlookClientId: '',
    outlookAuth: null, // { accessToken, refreshToken, expiresAt, email }
    yahooProxyUrl: 'http://127.0.0.1:3847',
    yahooProxyToken: '',
    geminiApiKey: '',
    geminiModel: 'gemini-2.5-flash',
    desktopMailNotif: true
  };

  const PROVIDER_LABEL = {
    gmail: 'Gmail',
    outlook: 'Outlook',
    yahoo: 'Yahoo'
  };

  // Checker Plus / Material 圓形頭像柔和色盤
  const AVATAR_COLORS = [
    '#0f9d58', '#00897b', '#37474f', '#1a73e8', '#5c6bc0',
    '#7b1fa2', '#c2185b', '#d93025', '#e65100', '#0288d1',
    '#455a64', '#2e7d32', '#6a1b9a', '#00838f', '#546e7a'
  ];

  const mailState = {
    view: 'calendar', // 'calendar' | 'mail'
    settings: { ...DEFAULT_MAIL_SETTINGS },
    messages: [],
    unreadCounts: { all: 0, gmail: 0, outlook: 0, yahoo: 0 },
    accountEmails: { gmail: '', outlook: '', yahoo: '' },
    gmailUserLabels: [], // [{ name, unreadCount }] — 使用者在 Gmail 自建的標籤
    providerFilter: 'all', // all | gmail | outlook | yahoo
    activeFolder: 'inbox', // inbox | unread | primary | updates | promotions | social | starred | important | sent | label:<name>
    searchQuery: '',
    selectedKey: null, // `${provider}:${id}` (非 null 時顯示整頁完整信件視圖)
    detailCache: new Map(), // key -> full detail (LRU max 8)
    aiCache: new Map(), // key -> AI analysis
    bodyMode: 'html', // 'html' | 'text'
    isDemoMail: true,
    isSyncing: false,
    lastSyncAt: null,
    syncErrors: []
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

    providerBtns: Array.from(document.querySelectorAll('.mail-provider-btn')),
    folderBtns: Array.from(document.querySelectorAll('.mail-cat-chip[data-mail-folder]')),
    userLabelsBar: document.getElementById('mailUserLabelsBar'),
    accountLabel: document.getElementById('mailAccountLabel'),
    countAll: document.getElementById('mailCountAll'),
    countGmail: document.getElementById('mailCountGmail'),
    countOutlook: document.getElementById('mailCountOutlook'),
    countYahoo: document.getElementById('mailCountYahoo'),

    markAllReadBtn: document.getElementById('mailMarkAllReadBtn'),
    composeBtn: document.getElementById('mailComposeBtn'),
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

    folderBar: document.querySelector('.mail-folder-bar'),
    listView: document.getElementById('mailListView'),
    listContainer: document.getElementById('mailListContainer'),
    readerView: document.getElementById('mailReaderView'),
    readerBackBtn: document.getElementById('mailReaderBackBtn'),

    actReadBtn: document.getElementById('mailActReadBtn'),
    actStarBtn: document.getElementById('mailActStarBtn'),
    actArchiveBtn: document.getElementById('mailActArchiveBtn'),
    actTrashBtn: document.getElementById('mailActTrashBtn'),
    labelSelect: document.getElementById('mailLabelSelect'),
    actAiBtn: document.getElementById('mailActAiBtn'),
    actReplyBtn: document.getElementById('mailActReplyBtn'),
    actToEventBtn: document.getElementById('mailActToEventBtn'),
    actToTaskBtn: document.getElementById('mailActToTaskBtn'),
    actOpenWebBtn: document.getElementById('mailActOpenWebBtn'),

    detailSubject: document.getElementById('mailDetailSubject'),
    detailBadges: document.getElementById('mailDetailBadges'),
    detailAvatar: document.getElementById('mailDetailAvatar'),
    detailFromName: document.getElementById('mailDetailFromName'),
    detailFromEmail: document.getElementById('mailDetailFromEmail'),
    detailTo: document.getElementById('mailDetailTo'),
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
    mailNotifToggle: document.getElementById('mailNotifToggle')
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
     1. 圓形頭像、日期格式與外殼橋接
     ====================================================================== */

  function getAvatarInfo(nameOrEmail) {
    const clean = String(nameOrEmail || '?').replace(/^["'\s【\[(<]+/, '').trim();
    const char = clean ? clean.charAt(0).toUpperCase() : '?';
    let hash = 0;
    for (let i = 0; i < clean.length; i++) {
      hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
    }
    const bg = AVATAR_COLORS[hash % AVATAR_COLORS.length];
    return { char, bg };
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

  function requestParentAction(type, payload = {}) {
    return new Promise((resolve, reject) => {
      if (!window.parent || window.parent === window) {
        reject(new Error('找不到擴充功能外殼環境'));
        return;
      }
      const reqId = `mail_req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const timer = setTimeout(() => {
        window.removeEventListener('message', onMsg);
        reject(new Error('外殼回應逾時，請確認已重新載入最新版擴充功能'));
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
          if (chrome.runtime.lastError) reject(new Error(chrome.runtime.lastError.message));
          else if (!redirectedTo) reject(new Error('使用者取消了登入'));
          else resolve(redirectedTo);
        });
      });
    }
    return requestParentAction('SMARTCAL_LAUNCH_AUTH', { url: authUrl });
  }

  /* ========================================================================
     2. Outlook (Microsoft Graph API + PKCE OAuth 2.0)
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
    return { verifier, challenge: base64UrlEncode(digest) };
  }

  async function loginOutlook() {
    const clientId = (mEl.outlookClientIdInput ? mEl.outlookClientIdInput.value.trim() : '') || mailState.settings.outlookClientId;
    if (!clientId) throw new Error('請先填入 Azure 應用程式識別碼 (Client ID)');
    const redirectUri = await getOutlookRedirectUri();
    const { verifier, challenge } = await generatePkcePair();
    const scopes = 'openid profile email offline_access User.Read Mail.ReadWrite Mail.Send';

    const authUrl = new URL('https://login.microsoftonline.com/common/oauth2/v2.0/authorize');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_mode', 'query');
    authUrl.searchParams.set('scope', scopes);
    authUrl.searchParams.set('state', Math.random().toString(36).slice(2, 12));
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

    let userEmail = 'Outlook';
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
    if (Date.now() < Number(auth.expiresAt || 0)) return auth.accessToken;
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
    if (!resp.ok || !data.access_token) throw new Error('Outlook Token 續期失敗，請重新登入');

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
    if (!resp.ok) throw new Error((data.error && data.error.message) || `Graph API HTTP ${resp.status}`);
    return data;
  }

  async function fetchOutlookList(limit = 25, folder = 'inbox', q = '') {
    const select = 'id,conversationId,subject,from,toRecipients,receivedDateTime,isRead,flag,importance,hasAttachments,bodyPreview,categories,webLink';
    const baseFolder = folder === 'sent' ? 'sentitems' : 'inbox';
    let url = `/me/mailFolders/${baseFolder}/messages?$top=${limit}&$select=${select}&$orderby=receivedDateTime%20desc`;
    const headers = {};
    if (q) {
      url = `/me/messages?$top=${limit}&$select=${select}&$search="${encodeURIComponent(q)}"`;
      headers.ConsistencyLevel = 'eventual';
    } else if (folder === 'unread') {
      url += '&$filter=isRead%20eq%20false';
    } else if (folder === 'starred') {
      url = `/me/messages?$top=${limit}&$select=${select}&$filter=flag/flagStatus%20eq%20'flagged'`;
    } else if (folder === 'important') {
      url += '&$filter=importance%20eq%20\'high\'';
    }

    const [listData, folderInfo] = await Promise.all([
      graphFetch(url, { headers }),
      graphFetch('/me/mailFolders/inbox?$select=unreadItemCount').catch(() => ({ unreadItemCount: 0 }))
    ]);

    const email = (mailState.settings.outlookAuth && mailState.settings.outlookAuth.email) || '';
    const items = (listData.value || []).map((m) => {
      const fromObj = (m.from && m.from.emailAddress) || {};
      return {
        id: m.id,
        threadId: m.conversationId || m.id,
        provider: 'outlook',
        accountEmail: email,
        fromName: fromObj.name || fromObj.address || '(未知寄件者)',
        fromEmail: fromObj.address || '',
        to: (m.toRecipients || []).map((r) => r.emailAddress && r.emailAddress.address).filter(Boolean).join(', '),
        subject: m.subject || '(無主旨)',
        snippet: (m.bodyPreview || '').replace(/\s+/g, ' ').trim().slice(0, 280),
        date: m.receivedDateTime || new Date().toISOString(),
        unread: !m.isRead,
        starred: Boolean(m.flag && m.flag.flagStatus === 'flagged'),
        important: m.importance === 'high',
        labels: Array.isArray(m.categories) ? m.categories : [],
        hasAttachments: Boolean(m.hasAttachments),
        webUrl: m.webLink || 'https://outlook.live.com/mail/'
      };
    });

    return {
      email,
      unreadCount: Number(folderInfo.unreadItemCount || items.filter((i) => i.unread).length),
      messages: items
    };
  }

  async function fetchOutlookDetail(id) {
    const [m, attData] = await Promise.all([
      graphFetch(`/me/messages/${encodeURIComponent(id)}?$select=id,conversationId,subject,from,replyTo,toRecipients,ccRecipients,receivedDateTime,isRead,flag,importance,categories,body,webLink`),
      graphFetch(`/me/messages/${encodeURIComponent(id)}/attachments?$select=name,contentType,size`).catch(() => ({ value: [] }))
    ]);
    const fromObj = (m.from && m.from.emailAddress) || {};
    const replyToObj = Array.isArray(m.replyTo) && m.replyTo[0] && m.replyTo[0].emailAddress;
    const isHtml = m.body && String(m.body.contentType || '').toLowerCase() === 'html';
    const rawBody = (m.body && m.body.content) || '';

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
      important: m.importance === 'high',
      labels: Array.isArray(m.categories) ? m.categories : [],
      htmlBody: isHtml ? rawBody : '',
      plainBody: isHtml ? stripHtmlToText(rawBody) : rawBody,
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
      String(str || '').split(/[,;]+/).map((s) => s.trim()).filter(Boolean).map((address) => ({ emailAddress: { address } }));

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

  /* ========================================================================
     3. Yahoo Mail (Lightweight IMAP/SMTP Proxy)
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
    if (!resp.ok || data.ok === false) throw new Error(data.error || `Yahoo 代理 HTTP ${resp.status}`);
    return data;
  }

  async function fetchYahooList(limit = 25, folder = 'inbox', q = '') {
    const yFolder = folder === 'unread' ? 'unread' : (folder === 'starred' ? 'starred' : 'INBOX');
    const qs = new URLSearchParams({ limit: String(limit), folder: yFolder });
    if (q) qs.set('q', q);
    const data = await yahooFetch(`/messages?${qs.toString()}`);
    const items = (data.messages || []).map((m) => ({
      ...m,
      provider: 'yahoo',
      accountEmail: data.email || '',
      labels: Array.isArray(m.labels) ? m.labels : []
    }));
    return {
      email: data.email || '',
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
     4. Gmail (完全走 Gmail 原生分類與使用者標籤)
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

  async function fetchGmailList(limit = 25, folder = 'inbox', q = '') {
    const b = bridge();
    const data = await b.gasGet({ action: 'getMailList', limit, folder, q });
    return {
      email: data.email || '',
      unreadCount: Number(data.unreadCount || 0),
      userLabels: Array.isArray(data.userLabels) ? data.userLabels : [],
      messages: (data.messages || []).map((m) => ({
        ...m,
        provider: 'gmail',
        labels: Array.isArray(m.labels) ? m.labels : []
      }))
    };
  }

  function formatGmailSyncError(err) {
    const raw = (err && err.message) ? String(err.message) : String(err || '');
    if (/未知的 GET action|getMailList/i.test(raw)) {
      return 'Gmail 需要先將 Google Apps Script 的 Code.gs 升級至 v2.2.0 並點「管理部署作業 → 建立新版本 → 部署」';
    }
    return `Gmail: ${raw}`;
  }

  /* ========================================================================
     5. Gemini AI 摘要與擬稿（選配）
     ====================================================================== */

  async function callGeminiDirectJson(prompt) {
    const apiKey = String(mailState.settings.geminiApiKey || '').trim();
    if (!apiKey) throw new Error('請先至「⚙️ 設定 → 📬 郵件AI」填入免費的 Gemini API Key');
    const model = mailState.settings.geminiModel || 'gemini-2.5-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2, responseMimeType: 'application/json' }
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error((data.error && data.error.message) || `Gemini HTTP ${resp.status}`);
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) throw new Error('Gemini 未回傳有效結果');
    return JSON.parse(text);
  }

  async function runAiAnalyze(detail) {
    const b = bridge();
    const apiKey = String(mailState.settings.geminiApiKey || '').trim();
    const bodyText = (detail.plainBody || stripHtmlToText(detail.htmlBody || '') || detail.snippet || '').slice(0, 7000);

    if (!apiKey && mailState.isDemoMail) {
      return {
        summary: `${detail.fromName}：${detail.subject}（示範解析，填入免費 Gemini Key 後可即時分析真實信件）`,
        priority: detail.important ? 'high' : 'normal',
        suggestedEvent: null,
        suggestedTask: { title: `確認：${detail.subject}`, dueDate: '', notes: detail.fromName },
        quickReplies: ['感謝通知，已收到！', '好的，沒問題。']
      };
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
        if (!apiKey) throw err;
      }
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const prompt = [
      '你是一位專業的個人信件與日程秘書。請以繁體中文分析以下電子郵件，只輸出合法 JSON：',
      `今天日期：${todayStr}`,
      '{"summary":"一句話重點摘要(35字內)","priority":"high|normal|low","suggestedEvent":null或{"title":"","date":"YYYY-MM-DD","startTime":"HH:MM","endTime":"HH:MM","location":""},"suggestedTask":null或{"title":"","dueDate":"YYYY-MM-DD","notes":""},"quickReplies":["簡短回覆1","簡短回覆2"]}',
      `寄件者：${detail.fromName} <${detail.fromEmail}>`,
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
      return `您好 ${detail.fromName}：\n\n感謝您的來信，關於「${detail.subject}」我已經收到確認，謝謝！`;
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
      '請以繁體中文（若原信為英文則用英文）撰寫一封回覆草稿，只輸出 JSON：{"replyText":"完整回覆內容"}',
      `語氣：${tone}`,
      `原寄件者：${detail.fromName} <${detail.fromEmail}>`,
      `原主旨：${detail.subject}`,
      `原信內容：\n${bodyText}`
    ].join('\n');
    const res = await callGeminiDirectJson(prompt);
    return String(res.replyText || '').trim();
  }

  /* ========================================================================
     6. 示範預覽信件（僅於未綁定任何真實信箱時顯示）
     ====================================================================== */

  function createDemoMessages() {
    const now = Date.now();
    const h = 3600 * 1000;
    const d = 24 * h;
    return [
      {
        id: 'demo-1',
        threadId: 'demo-1',
        provider: 'gmail',
        accountEmail: 'demo@gmail.com',
        fromName: 'ECService',
        fromEmail: 'service@msig-mingtai.com.tw',
        subject: '明台產物---汽(機)車保險網路投保確認信',
        snippet: '親愛的客戶您好：您於今日辦理明台汽(機)車保險，感謝您的支持與惠顧！本案已進行送件審核，本公司保有最終審核權，如無法承保，將由專人或簡訊／信件通知。',
        plainBody: '親愛的客戶您好：\n\n感謝您辦理明台產物汽(機)車保險網路投保！\n本案已進入送件審核流程，審核完成後將寄發正式電子保單至您的信箱。\n\n祝 順心\n明台產物保險 網路投保服務中心',
        date: new Date(now - 3 * h).toISOString(),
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
        provider: 'gmail',
        accountEmail: 'demo@gmail.com',
        fromName: '安泰銀行',
        fromEmail: 'notify@entiebank.com.tw',
        subject: '安泰銀行信用卡消費通知',
        snippet: '你有一筆成功交易!! 安泰卡友您好：卡片末碼 7903 於保險類消費約 NT$8,141 元，ATM 無解除分期付款功能，請勿受騙。',
        plainBody: '安泰卡友您好：\n\n您的信用卡（末碼 7903）有一筆消費通知：\n消費金額：NT$8,141\n類別：保險類\n\n若非本人消費請立即聯繫客服專線。',
        date: new Date(now - 6 * h).toISOString(),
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
        provider: 'outlook',
        accountEmail: 'demo@outlook.com',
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
        webUrl: 'https://outlook.live.com/mail/'
      },
      {
        id: 'demo-4',
        threadId: 'demo-4',
        provider: 'yahoo',
        accountEmail: 'demo@yahoo.com.tw',
        fromName: '永豐銀行信用卡',
        fromEmail: 'ebill@sinopac.com',
        subject: '永豐銀行信用卡消費通知',
        snippet: '親愛的客戶您好，感謝您使用永豐銀行信用卡，本期帳單明細與消費通知請詳見信件內文。',
        plainBody: '親愛的客戶您好：\n\n感謝您使用永豐銀行信用卡。這是一封示範通知信，請至設定頁升級 Code.gs 並綁定信箱以讀取真實信件。',
        date: new Date(now - 5 * d).toISOString(),
        unread: false,
        starred: false,
        important: false,
        labels: [],
        hasAttachments: false,
        webUrl: 'https://mail.yahoo.com/'
      }
    ];
  }

  /* ========================================================================
     7. 同步信箱與快取（超低 RAM）
     ====================================================================== */

  function msgKey(msg) {
    return `${msg.provider}:${msg.id}`;
  }

  function updateDetailCache(key, detail) {
    if (mailState.detailCache.has(key)) mailState.detailCache.delete(key);
    mailState.detailCache.set(key, detail);
    while (mailState.detailCache.size > MAX_DETAIL_CACHE) {
      const oldestKey = mailState.detailCache.keys().next().value;
      mailState.detailCache.delete(oldestKey);
    }
  }

  function recomputeUnreadCounts() {
    if (mailState.isDemoMail) {
      const c = { all: 0, gmail: 0, outlook: 0, yahoo: 0 };
      for (const m of mailState.messages) {
        if (m.unread) {
          c.all++;
          if (c[m.provider] !== undefined) c[m.provider]++;
        }
      }
      mailState.unreadCounts = c;
    }
    renderHeaderAndAccountBar();
  }

  async function saveMailCache() {
    const lightMessages = mailState.messages.slice(0, MAX_LIST_ITEMS).map((m) => ({
      id: m.id,
      threadId: m.threadId,
      provider: m.provider,
      accountEmail: m.accountEmail || '',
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
        key: msgKey(m),
        provider: m.provider,
        fromName: m.fromName,
        subject: m.subject,
        category: 'important',
        webUrl: m.webUrl,
        date: m.date
      }));

    await mailStorageSet(STORAGE_KEY_MAIL_CACHE, {
      unreadCounts: mailState.unreadCounts,
      accountEmails: mailState.accountEmails,
      gmailUserLabels: mailState.gmailUserLabels,
      messages: lightMessages,
      importantUnread,
      syncErrors: mailState.syncErrors,
      desktopMailNotif: mailState.settings.desktopMailNotif !== false,
      lastSyncAt: mailState.lastSyncAt,
      isDemoMail: mailState.isDemoMail
    });
  }

  async function syncAllMail({ silent = false, q = null } = {}) {
    if (mailState.isSyncing) return;
    mailState.isSyncing = true;
    mailState.syncErrors = [];
    const query = q !== null ? q : mailState.searchQuery.trim();
    const folder = mailState.activeFolder || 'inbox';

    if (mEl.syncBtn) mEl.syncBtn.classList.add('spinning');
    if (mEl.mailSyncMeta) mEl.mailSyncMeta.textContent = '同步中…';

    try {
      if (!hasAnyRealMailbox()) {
        mailState.isDemoMail = true;
        mailState.accountEmails = { gmail: 'demo@gmail.com', outlook: 'demo@outlook.com', yahoo: 'demo@yahoo.com.tw' };
        mailState.gmailUserLabels = [{ name: '帳單通知', unreadCount: 1 }];
        if (mailState.messages.length === 0) {
          mailState.messages = createDemoMessages();
        }
        mailState.lastSyncAt = Date.now();
        recomputeUnreadCounts();
        renderUserLabelsBar();
        renderStatusBanner();
        renderMailList();
        await saveMailCache();
        return;
      }

      mailState.isDemoMail = false;
      const jobs = [];
      const counts = { all: 0, gmail: 0, outlook: 0, yahoo: 0 };

      // Gmail 原生分類（primary/updates/promotions/social/label:...）只查 Gmail；其餘通用資料夾跨三家同步
      const gmailOnlyFolder = ['primary', 'updates', 'promotions', 'social', 'forums'].includes(folder) || folder.startsWith('label:');

      if (isGmailEnabled() && (mailState.providerFilter === 'all' || mailState.providerFilter === 'gmail')) {
        jobs.push(
          fetchGmailList(30, folder, query)
            .then((res) => {
              counts.gmail = res.unreadCount;
              if (res.email) mailState.accountEmails.gmail = res.email;
              if (Array.isArray(res.userLabels)) mailState.gmailUserLabels = res.userLabels;
              return res.messages;
            })
            .catch((err) => {
              mailState.syncErrors.push(formatGmailSyncError(err));
              return [];
            })
        );
      }

      if (isOutlookConnected() && !gmailOnlyFolder && (mailState.providerFilter === 'all' || mailState.providerFilter === 'outlook')) {
        jobs.push(
          fetchOutlookList(25, folder, query)
            .then((res) => {
              counts.outlook = res.unreadCount;
              if (res.email) mailState.accountEmails.outlook = res.email;
              return res.messages;
            })
            .catch((err) => {
              mailState.syncErrors.push(`Outlook: ${err.message}`);
              return [];
            })
        );
      }

      if (isYahooConfigured() && !gmailOnlyFolder && (mailState.providerFilter === 'all' || mailState.providerFilter === 'yahoo')) {
        jobs.push(
          fetchYahooList(25, folder, query)
            .then((res) => {
              counts.yahoo = res.unreadCount;
              if (res.email) mailState.accountEmails.yahoo = res.email;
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
      // 只有查收件匣總覽時才覆寫全域未讀數，避免切到單一標籤歸零
      if (folder === 'inbox' || folder === 'unread') {
        mailState.unreadCounts = counts;
      }
      mailState.lastSyncAt = Date.now();

      renderHeaderAndAccountBar();
      renderUserLabelsBar();
      renderStatusBanner();
      renderMailList();
      await saveMailCache();

      if (!silent) {
        if (mailState.syncErrors.length > 0) {
          toast(`同步異常：${mailState.syncErrors[0]}`, true);
        } else {
          toast(`已同步 ${merged.length} 封信件`);
        }
      }
    } finally {
      mailState.isSyncing = false;
      if (mEl.syncBtn) mEl.syncBtn.classList.remove('spinning');
      renderHeaderAndAccountBar();
    }
  }

  /* ========================================================================
     8. 整頁完整信件閱讀器（點卡片進入，← 返回列表）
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
      body { font-family: -apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", "Microsoft JhengHei", sans-serif; font-size: 14px; line-height: 1.65; color: #1c1917; margin: 16px; word-break: break-word; }
      img { max-width: 100%; height: auto; }
      table { max-width: 100% !important; }
      a { color: #1a73e8; }
    </style></head><body>${clean}</body></html>`;
  }

  function closeReaderToList() {
    mailState.selectedKey = null;
    if (mEl.htmlFrame) mEl.htmlFrame.srcdoc = ''; // 立刻釋放 HTML 閱讀器記憶體
    if (mEl.readerView) mEl.readerView.classList.add('hidden');
    if (mEl.listView) mEl.listView.classList.remove('hidden');
    if (mEl.folderBar) mEl.folderBar.classList.remove('hidden');
    if (mEl.replyBox) mEl.replyBox.classList.add('hidden');
  }

  async function openFullEmail(msg) {
    const key = msgKey(msg);
    mailState.selectedKey = key;

    // 切換成整頁完整閱讀視圖（100% 滿寬）
    if (mEl.listView) mEl.listView.classList.add('hidden');
    if (mEl.folderBar) mEl.folderBar.classList.add('hidden');
    if (mEl.searchBar) mEl.searchBar.classList.add('hidden');
    if (mEl.readerView) mEl.readerView.classList.remove('hidden');
    if (mEl.replyBox) mEl.replyBox.classList.add('hidden');

    renderReaderHeader(msg, null);
    populateLabelDropdown(msg);

    const cachedAi = mailState.aiCache.get(key);
    if (cachedAi) renderAiCard(cachedAi);
    else if (mEl.aiCard) mEl.aiCard.classList.add('hidden');

    // Lazy-load 完整信件內容（最多快取 8 封）
    let detail = mailState.detailCache.get(key);
    if (!detail) {
      if (mailState.isDemoMail) {
        detail = { ...msg, replyTo: msg.fromEmail, htmlBody: '', plainBody: msg.plainBody || msg.snippet };
        updateDetailCache(key, detail);
      } else {
        if (mEl.bodyLoadingHint) mEl.bodyLoadingHint.textContent = '載入完整信件中…';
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

    if (mailState.selectedKey !== key) return;
    if (mEl.bodyLoadingHint) mEl.bodyLoadingHint.textContent = '';
    renderReaderHeader(msg, detail);
    renderBodyContent(detail);

    // 點開未讀信自動標記為已讀
    if (msg.unread) {
      performMessageAction(msg, 'markRead', { silent: true });
    }
  }

  function populateLabelDropdown(msg) {
    if (!mEl.labelSelect) return;
    if (msg.provider !== 'gmail' || mailState.gmailUserLabels.length === 0) {
      mEl.labelSelect.classList.add('hidden');
      return;
    }
    mEl.labelSelect.classList.remove('hidden');
    mEl.labelSelect.innerHTML = '<option value="">🏷️ Gmail 標籤…</option>';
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
    if (mEl.detailTo) mEl.detailTo.textContent = src.to ? `收件人：${src.to}` : '';
    if (mEl.detailDate) mEl.detailDate.textContent = formatFullMailDate(src.date);
    if (mEl.actOpenWebBtn) mEl.actOpenWebBtn.href = src.webUrl || '#';
    if (mEl.actReadBtn) mEl.actReadBtn.textContent = msg.unread ? '✓ 標已讀' : '● 標未讀';
    if (mEl.actStarBtn) mEl.actStarBtn.textContent = msg.starred ? '★ 已加星' : '☆ 星號';

    if (mEl.detailBadges) {
      const frag = document.createDocumentFragment();
      const provTag = document.createElement('span');
      provTag.className = `mail-provider-tag provider-${msg.provider}`;
      provTag.textContent = PROVIDER_LABEL[msg.provider] || msg.provider;
      frag.appendChild(provTag);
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
            notes: `由郵件擷取：${analysis.summary || ''}`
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

    if (mEl.aiQuickReplies) {
      const frag = document.createDocumentFragment();
      (analysis.quickReplies || []).slice(0, 3).forEach((text) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mail-mini-btn';
        btn.textContent = `💬 ${text}`;
        btn.addEventListener('click', () => openReplyBox(text));
        frag.appendChild(btn);
      });
      mEl.aiQuickReplies.replaceChildren(frag);
    }
  }

  /* ========================================================================
     9. 信件操作（已讀、星號、封存、刪除、Gmail 標籤、回覆、寫信）
     ====================================================================== */

  async function performMessageAction(msg, op, { silent = false, labelName = '' } = {}) {
    const key = msgKey(msg);
    const prevUnread = msg.unread;
    const prevStar = msg.starred;

    if (op === 'markRead') {
      if (msg.unread) {
        msg.unread = false;
        if (mailState.unreadCounts[msg.provider] > 0) mailState.unreadCounts[msg.provider]--;
        if (mailState.unreadCounts.all > 0) mailState.unreadCounts.all--;
      }
    } else if (op === 'markUnread') {
      if (!msg.unread) {
        msg.unread = true;
        mailState.unreadCounts[msg.provider] = (mailState.unreadCounts[msg.provider] || 0) + 1;
        mailState.unreadCounts.all = (mailState.unreadCounts.all || 0) + 1;
      }
    } else if (op === 'star') {
      msg.starred = true;
    } else if (op === 'unstar') {
      msg.starred = false;
    } else if (op === 'archive' || op === 'trash') {
      if (msg.unread) {
        if (mailState.unreadCounts[msg.provider] > 0) mailState.unreadCounts[msg.provider]--;
        if (mailState.unreadCounts.all > 0) mailState.unreadCounts.all--;
      }
      mailState.messages = mailState.messages.filter((m) => msgKey(m) !== key);
      mailState.detailCache.delete(key);
      if (mailState.selectedKey === key) closeReaderToList();
    } else if (op === 'applyLabel' && labelName) {
      msg.labels = Array.from(new Set([...(msg.labels || []), labelName]));
    } else if (op === 'removeLabel' && labelName) {
      msg.labels = (msg.labels || []).filter((l) => l !== labelName);
    }

    renderHeaderAndAccountBar();
    renderMailList();
    if (mailState.selectedKey === key) {
      renderReaderHeader(msg, mailState.detailCache.get(key));
      populateLabelDropdown(msg);
    }

    if (mailState.isDemoMail) {
      await saveMailCache();
      if (!silent) {
        const names = { markRead: '已標記為已讀', markUnread: '已標記為未讀', star: '已加星號', unstar: '已取消星號', archive: '已封存（示範）', trash: '已刪除（示範）', applyLabel: `已套用標籤「${labelName}」`, removeLabel: `已移除標籤「${labelName}」` };
        toast(names[op] || '已完成');
      }
      return;
    }

    try {
      if (msg.provider === 'gmail') {
        await bridge().gasPost({ action: 'mailAction', op, messageId: msg.id, threadId: msg.threadId, labelName });
      } else if (msg.provider === 'outlook') {
        await executeOutlookAction(msg.id, op);
      } else if (msg.provider === 'yahoo') {
        await executeYahooAction(msg.id, op);
      }
      await saveMailCache();
      if (!silent) {
        const names = { markRead: '已標記為已讀', markUnread: '已標記為未讀', star: '已加星號', unstar: '已取消星號', archive: '已封存', trash: '已移至垃圾桶', applyLabel: `已套用 Gmail 標籤「${labelName}」`, removeLabel: `已移除標籤「${labelName}」` };
        toast(names[op] || '操作成功');
      }
    } catch (err) {
      msg.unread = prevUnread;
      msg.starred = prevStar;
      renderHeaderAndAccountBar();
      renderMailList();
      toast(`操作失敗：${err.message}`, true);
    }
  }

  async function handleMarkAllRead() {
    const unreadInView = mailState.messages.filter((m) => m.unread);
    if (unreadInView.length === 0) {
      toast('目前沒有未讀信件');
      return;
    }
    if (mailState.isDemoMail) {
      mailState.messages.forEach((m) => { m.unread = false; });
      recomputeUnreadCounts();
      renderMailList();
      await saveMailCache();
      toast('已將全部示範信件標為已讀');
      return;
    }

    try {
      const jobs = [];
      if (isGmailEnabled() && (mailState.providerFilter === 'all' || mailState.providerFilter === 'gmail')) {
        jobs.push(bridge().gasPost({ action: 'mailAction', op: 'markAllRead' }));
      }
      const otherUnread = unreadInView.filter((m) => m.provider !== 'gmail');
      for (const m of otherUnread) {
        if (m.provider === 'outlook') jobs.push(executeOutlookAction(m.id, 'markRead'));
        else if (m.provider === 'yahoo') jobs.push(executeYahooAction(m.id, 'markRead'));
      }
      await Promise.all(jobs);
      mailState.messages.forEach((m) => { m.unread = false; });
      mailState.unreadCounts = { all: 0, gmail: 0, outlook: 0, yahoo: 0 };
      renderHeaderAndAccountBar();
      renderMailList();
      await saveMailCache();
      toast('✅ 已將收件匣未讀信件全部標為已讀');
    } catch (err) {
      toast(`全部標為已讀失敗：${err.message}`, true);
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
        toast('✉️ 示範模式：已模擬傳送回覆');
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

  function openComposeModal() {
    if (mEl.composeProviderSelect) {
      if (mailState.providerFilter !== 'all') mEl.composeProviderSelect.value = mailState.providerFilter;
      else if (isGmailEnabled()) mEl.composeProviderSelect.value = 'gmail';
      else if (isOutlookConnected()) mEl.composeProviderSelect.value = 'outlook';
      else if (isYahooConfigured()) mEl.composeProviderSelect.value = 'yahoo';
    }
    if (mEl.composeModal) mEl.composeModal.classList.remove('hidden');
    if (mEl.composeToInput) mEl.composeToInput.focus();
  }

  /* ========================================================================
     10. 渲染介面（帳號列、Gmail 自有標籤列、Checker Plus 大卡片列表）
     ====================================================================== */

  function renderHeaderAndAccountBar() {
    const totalUnread = mailState.unreadCounts.all || 0;
    if (mEl.mailNavUnreadBadge) {
      mEl.mailNavUnreadBadge.textContent = totalUnread > 99 ? '99+' : String(totalUnread);
      mEl.mailNavUnreadBadge.classList.toggle('hidden', totalUnread <= 0);
    }
    if (mEl.countAll) mEl.countAll.textContent = String(mailState.unreadCounts.all || 0);
    if (mEl.countGmail) mEl.countGmail.textContent = String(mailState.unreadCounts.gmail || 0);
    if (mEl.countOutlook) mEl.countOutlook.textContent = String(mailState.unreadCounts.outlook || 0);
    if (mEl.countYahoo) mEl.countYahoo.textContent = String(mailState.unreadCounts.yahoo || 0);

    // Checker Plus 風格帳號標題：heamon1999@gmail.com (6)
    if (mEl.accountLabel) {
      const pf = mailState.providerFilter;
      let labelEmail = '';
      let unreadNum = totalUnread;
      if (pf === 'gmail') {
        labelEmail = mailState.accountEmails.gmail || 'Gmail';
        unreadNum = mailState.unreadCounts.gmail || 0;
      } else if (pf === 'outlook') {
        labelEmail = mailState.accountEmails.outlook || 'Outlook';
        unreadNum = mailState.unreadCounts.outlook || 0;
      } else if (pf === 'yahoo') {
        labelEmail = mailState.accountEmails.yahoo || 'Yahoo Mail';
        unreadNum = mailState.unreadCounts.yahoo || 0;
      } else {
        const activeEmails = [mailState.accountEmails.gmail, mailState.accountEmails.outlook, mailState.accountEmails.yahoo].filter(Boolean);
        labelEmail = activeEmails.length === 1 ? activeEmails[0] : (activeEmails.length > 1 ? `${activeEmails[0]} 等 ${activeEmails.length} 個信箱` : '收件匣');
      }
      mEl.accountLabel.textContent = unreadNum > 0 ? `${labelEmail} (${unreadNum})` : labelEmail;
    }

    if (mEl.mailSyncMeta) {
      if (mailState.isSyncing) mEl.mailSyncMeta.textContent = '同步中…';
      else if (mailState.isDemoMail) mEl.mailSyncMeta.textContent = '預覽示範';
      else if (mailState.lastSyncAt) {
        const t = new Date(mailState.lastSyncAt);
        mEl.mailSyncMeta.textContent = `已同步 ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
      }
    }
  }

  function renderUserLabelsBar() {
    if (!mEl.userLabelsBar) return;
    const frag = document.createDocumentFragment();
    (mailState.gmailUserLabels || []).forEach((lb) => {
      const folderKey = `label:${lb.name}`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `mail-cat-chip${mailState.activeFolder === folderKey ? ' active' : ''}`;
      btn.dataset.mailFolder = folderKey;
      btn.textContent = lb.unreadCount > 0 ? `🏷️ ${lb.name} (${lb.unreadCount})` : `🏷️ ${lb.name}`;
      btn.addEventListener('click', () => selectMailFolder(folderKey));
      frag.appendChild(btn);
    });
    mEl.userLabelsBar.replaceChildren(frag);
  }

  function selectMailFolder(folderKey) {
    mailState.activeFolder = folderKey;
    if (mailState.selectedKey) closeReaderToList();

    document.querySelectorAll('.mail-cat-chip[data-mail-folder]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.mailFolder === folderKey);
    });

    if (mailState.isDemoMail) {
      renderMailList();
    } else {
      syncAllMail({ silent: true });
    }
  }

  function renderStatusBanner() {
    if (!mEl.statusBanner || !mEl.statusBannerText) return;
    if (mailState.isDemoMail) {
      mEl.statusBanner.classList.remove('hidden');
      mEl.statusBannerText.innerHTML = '目前為<strong>預覽示範資料</strong>，請至「設定 → 📬 郵件AI」綁定信箱';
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

  function renderMailList() {
    if (!mEl.listContainer) return;
    const filtered = getFilteredMessages();
    const frag = document.createDocumentFragment();

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'mail-empty-box';

      const icon = document.createElement('div');
      icon.className = 'mail-empty-icon';
      icon.textContent = mailState.syncErrors.length > 0 ? '⚠️' : '📭';

      const title = document.createElement('div');
      title.className = 'mail-empty-title';
      title.textContent = mailState.syncErrors.length > 0 ? '信箱尚未完成連線同步' : '這個分類目前沒有信件';

      const sub = document.createElement('div');
      sub.className = 'mail-empty-sub';
      sub.textContent = mailState.syncErrors.length > 0
        ? mailState.syncErrors.join('；')
        : '試試切換上方的 Gmail 分類／標籤，或點右上角 ↻ 重新同步';

      empty.appendChild(icon);
      empty.appendChild(title);
      empty.appendChild(sub);

      if (mailState.syncErrors.length > 0 || mailState.messages.length === 0) {
        const cfgBtn = document.createElement('button');
        cfgBtn.type = 'button';
        cfgBtn.className = 'mail-action-chip accent';
        cfgBtn.style.marginTop = '8px';
        cfgBtn.textContent = '⚙️ 開啟郵件與 AI 設定';
        cfgBtn.addEventListener('click', () => bridge().openSettings('mail'));
        empty.appendChild(cfgBtn);
      }
      frag.appendChild(empty);
      mEl.listContainer.replaceChildren(frag);
      return;
    }

    const showProviderTag = mailState.providerFilter === 'all' &&
      new Set(filtered.map((m) => m.provider)).size > 1;

    filtered.forEach((m) => {
      const card = document.createElement('div');
      card.className = `mail-card${m.unread ? '' : ' is-read'}`;
      card.setAttribute('role', 'button');
      card.tabIndex = 0;

      // 左側：Checker Plus 風格彩色圓形頭像
      const avInfo = getAvatarInfo(m.fromName || m.fromEmail);
      const avatar = document.createElement('div');
      avatar.className = 'mail-avatar';
      avatar.style.background = avInfo.bg;
      avatar.textContent = avInfo.char;
      avatar.setAttribute('aria-hidden', 'true');

      // 中間：寄件者 + 日期 / 主旨 + 標籤 / 3 行完整預覽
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

      if (showProviderTag) {
        const pTag = document.createElement('span');
        pTag.className = `mail-provider-tag provider-${m.provider}`;
        pTag.textContent = PROVIDER_LABEL[m.provider] || m.provider;
        senderRow.appendChild(pTag);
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

      // 右側：懸停快捷操作（標已讀 / 封存 / 刪除）+ 星號鈕
      const side = document.createElement('div');
      side.className = 'mail-card-side-actions';

      const hoverBar = document.createElement('div');
      hoverBar.className = 'mail-card-hover-bar';

      const readQuick = document.createElement('button');
      readQuick.type = 'button';
      readQuick.className = 'mail-hover-act-btn';
      readQuick.title = m.unread ? '標為已讀' : '標為未讀';
      readQuick.textContent = m.unread ? '✓' : '●';
      readQuick.addEventListener('click', (e) => {
        e.stopPropagation();
        performMessageAction(m, m.unread ? 'markRead' : 'markUnread');
      });

      const archQuick = document.createElement('button');
      archQuick.type = 'button';
      archQuick.className = 'mail-hover-act-btn';
      archQuick.title = '封存';
      archQuick.textContent = '📦';
      archQuick.addEventListener('click', (e) => {
        e.stopPropagation();
        performMessageAction(m, 'archive');
      });

      const delQuick = document.createElement('button');
      delQuick.type = 'button';
      delQuick.className = 'mail-hover-act-btn danger';
      delQuick.title = '刪除';
      delQuick.textContent = '🗑️';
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

      card.appendChild(avatar);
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
        mailState.syncErrors.length > 0 ||
        Date.now() - mailState.lastSyncAt > 3 * 60 * 1000
      ) {
        syncAllMail({ silent: true });
      }
    } else {
      if (mEl.htmlFrame) mEl.htmlFrame.srcdoc = '';
    }
  }

  /* ========================================================================
     11. 設定頁同步
     ====================================================================== */

  function populateMailSettingsUI() {
    const s = mailState.settings;
    if (mEl.gmailEnabledToggle) mEl.gmailEnabledToggle.checked = s.gmailEnabled !== false;
    if (mEl.gmailStatusText) {
      const b = bridge();
      if (b && b.isGasConfigured()) {
        mEl.gmailStatusText.textContent = '✅ 已偵測到 Google Apps Script 連線（請確認 Code.gs 已升級至 v2.2.0 並點上方「測試 Gmail 收信」）';
        mEl.gmailStatusText.className = 'helper-text ok';
      } else {
        mEl.gmailStatusText.textContent = 'ℹ️ 請先至「🔗 日曆」分頁填寫 GAS Web App 網址與 Token，即可自動啟用 Gmail。';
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
    if (mEl.mailNotifToggle) mEl.mailNotifToggle.checked = s.desktopMailNotif !== false;
  }

  async function saveMailSettingsFromUI() {
    if (mEl.gmailEnabledToggle) mailState.settings.gmailEnabled = mEl.gmailEnabledToggle.checked;
    if (mEl.outlookClientIdInput) mailState.settings.outlookClientId = mEl.outlookClientIdInput.value.trim();
    if (mEl.yahooProxyUrlInput) mailState.settings.yahooProxyUrl = mEl.yahooProxyUrlInput.value.trim();
    if (mEl.yahooProxyTokenInput) mailState.settings.yahooProxyToken = mEl.yahooProxyTokenInput.value.trim();
    if (mEl.geminiApiKeyInput) mailState.settings.geminiApiKey = mEl.geminiApiKeyInput.value.trim();
    if (mEl.geminiModelSelect) mailState.settings.geminiModel = mEl.geminiModelSelect.value || 'gemini-2.5-flash';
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
        if (mailState.selectedKey) closeReaderToList();
        renderHeaderAndAccountBar();
        if (mailState.isDemoMail) renderMailList();
        else syncAllMail({ silent: true });
      });
    });

    mEl.folderBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        selectMailFolder(btn.dataset.mailFolder || 'inbox');
      });
    });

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
          syncAllMail({ q: mEl.searchInput.value.trim() });
        }
      });
    }
    if (mEl.remoteSearchBtn) {
      mEl.remoteSearchBtn.addEventListener('click', () => {
        syncAllMail({ q: (mEl.searchInput ? mEl.searchInput.value : '').trim() });
      });
    }
    if (mEl.clearSearchBtn) {
      mEl.clearSearchBtn.addEventListener('click', () => {
        if (mEl.searchInput) mEl.searchInput.value = '';
        mailState.searchQuery = '';
        mEl.clearSearchBtn.classList.add('hidden');
        syncAllMail({ silent: true, q: '' });
      });
    }

    if (mEl.markAllReadBtn) mEl.markAllReadBtn.addEventListener('click', handleMarkAllRead);
    if (mEl.syncBtn) mEl.syncBtn.addEventListener('click', () => syncAllMail());
    if (mEl.composeBtn) mEl.composeBtn.addEventListener('click', openComposeModal);
    if (mEl.fabComposeBtn) mEl.fabComposeBtn.addEventListener('click', openComposeModal);
    if (mEl.openSettingsBannerBtn) mEl.openSettingsBannerBtn.addEventListener('click', () => bridge().openSettings('mail'));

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

    // 完整信件閱讀器頂部操作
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
    if (mEl.labelSelect) {
      mEl.labelSelect.addEventListener('change', () => {
        const labelName = mEl.labelSelect.value;
        mEl.labelSelect.value = '';
        const msg = getSelectedSummary();
        if (!msg || !labelName) return;
        const hasLabel = (msg.labels || []).includes(labelName);
        performMessageAction(msg, hasLabel ? 'removeLabel' : 'applyLabel', { labelName });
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
          renderAiCard(analysis);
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

    // 回覆區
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
          toast('✨ AI 回覆草稿已產生');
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
            toast(`✉️ 示範模式：已模擬透過 ${PROVIDER_LABEL[provider]} 寄出信件`);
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
          mEl.gmailStatusText.textContent = `✅ Gmail 收信正常（${res.email || '已授權'} · Code.gs v${res.apiVersion || '2.2.0'} · 未讀 ${res.unreadCount || 0} 封 · 讀取到 ${lbCount} 個 Gmail 標籤）`;
          mEl.gmailStatusText.className = 'helper-text ok';
        } catch (err) {
          mEl.gmailStatusText.textContent = `❌ ${formatGmailSyncError(err)}`;
          mEl.gmailStatusText.className = 'helper-text err';
        }
      });
    }

    // 設定頁：Outlook 登入 / 登出 / 複製 Redirect URI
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

    // 設定頁：Yahoo 測試與密碼顯示切換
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

    // 快捷鍵：Alt+1 切日曆、Alt+2 切郵件、閱讀信件按 Esc 返回列表
    document.addEventListener('keydown', (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (e.key === '1') {
          e.preventDefault();
          setAppView('calendar');
          return;
        }
        if (e.key === '2') {
          e.preventDefault();
          setAppView('mail');
          return;
        }
      }
      if (
        e.key === 'Escape' &&
        mailState.view === 'mail' &&
        mailState.selectedKey &&
        (!mEl.composeModal || mEl.composeModal.classList.contains('hidden')) &&
        document.getElementById('settingsModal')?.classList.contains('hidden') &&
        document.getElementById('addModal')?.classList.contains('hidden')
      ) {
        closeReaderToList();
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
      if (cachedMail.accountEmails) {
        mailState.accountEmails = { ...mailState.accountEmails, ...cachedMail.accountEmails };
      }
      if (Array.isArray(cachedMail.gmailUserLabels)) {
        mailState.gmailUserLabels = cachedMail.gmailUserLabels;
      }
      if (Array.isArray(cachedMail.syncErrors)) {
        mailState.syncErrors = cachedMail.syncErrors;
      }
      mailState.lastSyncAt = cachedMail.lastSyncAt || null;
      mailState.isDemoMail = Boolean(cachedMail.isDemoMail);
    }

    bindMailEvents();
    renderHeaderAndAccountBar();
    renderUserLabelsBar();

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
    setTimeout(() => {
      initMailModule().catch((err) => console.error('Mail module init error:', err));
    }, 60);
  });
})();
