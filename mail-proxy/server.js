#!/usr/bin/env node
/**
 * Smart Calendar — Lightweight Yahoo Mail (IMAP/SMTP) Proxy Server (v2.1.0)
 *
 * Zero-bloat native Node HTTP server (~25–40 MB RAM) bridging Yahoo Mail IMAP/SMTP
 * into clean JSON HTTPS/HTTP endpoints for Smart Calendar Chrome Extension.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// 載入同目錄下的 .env（不需額外套件）
function loadDotEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadDotEnv();

const CFG = {
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 3847),
  proxyToken: String(process.env.PROXY_TOKEN || '').trim(),
  email: String(process.env.YAHOO_EMAIL || '').trim(),
  password: String(process.env.YAHOO_APP_PASSWORD || '').replace(/[\s-]+/g, '').trim(),
  imapHost: process.env.IMAP_HOST || 'imap.mail.yahoo.com',
  imapPort: Number(process.env.IMAP_PORT || 993),
  smtpHost: process.env.SMTP_HOST || 'smtp.mail.yahoo.com',
  smtpPort: Number(process.env.SMTP_PORT || 465)
};

function createImapClient() {
  if (!CFG.email || !CFG.password) {
    throw new Error('尚未在 .env 設定 YAHOO_EMAIL 與 YAHOO_APP_PASSWORD');
  }
  return new ImapFlow({
    host: CFG.imapHost,
    port: CFG.imapPort,
    secure: CFG.imapPort === 993,
    auth: {
      user: CFG.email,
      pass: CFG.password
    },
    logger: false
  });
}

async function withImap(fn) {
  const client = createImapClient();
  await client.connect();
  try {
    return await fn(client);
  } finally {
    try {
      await client.logout();
    } catch {
      client.close();
    }
  }
}

function classifyEmail(subject, from, snippet, customRules) {
  const subj = String(subject || '');
  const sender = String(from || '');
  const body = String(snippet || '');
  const combined = `${subj}\n${sender}\n${body}`;
  const lower = combined.toLowerCase();

  if (Array.isArray(customRules)) {
    for (const r of customRules) {
      if (!r || !r.keyword) continue;
      const kw = String(r.keyword).trim().toLowerCase();
      if (!kw) continue;
      const target = r.field === 'from' ? sender.toLowerCase()
        : (r.field === 'subject' ? subj.toLowerCase() : lower);
      if (target.includes(kw)) {
        return {
          category: r.category || 'general',
          priority: r.priority || (r.category === 'work' || r.category === 'bill' ? 'high' : 'normal'),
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

function formatAddress(list) {
  if (!Array.isArray(list) || list.length === 0) return { name: '(未知寄件者)', email: '' };
  const first = list[0];
  return {
    name: (first.name || first.address || '(未知寄件者)').trim(),
    email: (first.address || '').trim()
  };
}

function formatAddressList(list) {
  if (!Array.isArray(list)) return '';
  return list.map((a) => (a.name ? `${a.name} <${a.address}>` : a.address)).filter(Boolean).join(', ');
}

async function resolveSpecialFolder(client, kind) {
  const boxes = await client.list();
  if (kind === 'archive') {
    const found = boxes.find((b) => b.specialUse === '\\Archive' || /^archive$/i.test(b.name) || /^封存$/.test(b.name));
    if (found) return found.path;
    try {
      await client.mailboxCreate('Archive');
    } catch {}
    return 'Archive';
  }
  if (kind === 'trash') {
    const found = boxes.find((b) => b.specialUse === '\\Trash' || /^(trash|deleted items|垃圾桶)$/i.test(b.name));
    return found ? found.path : 'Trash';
  }
  return 'INBOX';
}

function extractTextSnippet(rawBuf) {
  if (!rawBuf) return '';
  const text = rawBuf.toString('utf8')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/=\r?\n/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return text.slice(0, 180);
}

async function listYahooMessages({ limit = 25, folder = 'INBOX', q = '' }) {
  return withImap(async (client) => {
    const mailboxName = folder === 'starred' || folder === 'unread' || folder === 'inbox' ? 'INBOX' : folder;
    const lock = await client.getMailboxLock(mailboxName);
    try {
      const status = await client.status(mailboxName, { unseen: true, messages: true });
      const criteria = {};
      if (folder === 'unread') criteria.seen = false;
      if (folder === 'starred') criteria.flagged = true;
      if (q) {
        criteria.or = [{ subject: q }, { from: q }, { body: q }];
      }

      const uids = await client.search(Object.keys(criteria).length ? criteria : { all: true }, { uid: true });
      const recentUids = uids.slice(-limit).reverse();
      const messages = [];

      if (recentUids.length > 0) {
        const uidRange = recentUids.join(',');
        for await (const msg of client.fetch(uidRange, {
          uid: true,
          envelope: true,
          flags: true,
          internalDate: true,
          bodyStructure: true,
          bodyParts: ['TEXT']
        }, { uid: true })) {
          const env = msg.envelope || {};
          const from = formatAddress(env.from);
          const subject = env.subject || '(無主旨)';
          const textPart = msg.bodyParts && (msg.bodyParts.get('text') || msg.bodyParts.get('TEXT'));
          const snippet = extractTextSnippet(textPart ? textPart.slice(0, 1800) : null);
          const cls = classifyEmail(subject, `${from.name} <${from.email}>`, snippet, null);
          const dateObj = env.date || msg.internalDate || new Date();
          const hasAttachments = JSON.stringify(msg.bodyStructure || {}).includes('"disposition":"attachment"');

          messages.push({
            id: String(msg.uid),
            threadId: String(msg.uid),
            provider: 'yahoo',
            folder: mailboxName,
            fromName: from.name,
            fromEmail: from.email,
            to: formatAddressList(env.to),
            subject,
            snippet,
            date: new Date(dateObj).toISOString(),
            unread: !(msg.flags && msg.flags.has('\\Seen')),
            starred: Boolean(msg.flags && msg.flags.has('\\Flagged')),
            labels: [],
            hasAttachments,
            category: cls.category,
            priority: cls.priority,
            webUrl: 'https://mail.yahoo.com/'
          });
        }
      }

      messages.sort((a, b) => new Date(b.date) - new Date(a.date));
      return {
        provider: 'yahoo',
        email: CFG.email,
        unreadCount: Number(status.unseen || 0),
        messages
      };
    } finally {
      lock.release();
    }
  });
}

async function getYahooMessageDetail(uidStr, folder = 'INBOX') {
  const uid = Number(uidStr);
  if (!Number.isFinite(uid) || uid <= 0) {
    throw new Error('無效的 Yahoo 郵件 UID');
  }
  return withImap(async (client) => {
    const lock = await client.getMailboxLock(folder || 'INBOX');
    try {
      const msg = await client.fetchOne(String(uid), {
        uid: true,
        flags: true,
        envelope: true,
        source: true
      }, { uid: true });
      if (!msg || !msg.source) {
        throw new Error('找不到指定的 Yahoo 郵件');
      }
      const parsed = await simpleParser(msg.source);
      const from = formatAddress(msg.envelope && msg.envelope.from);
      const replyToList = parsed.replyTo && parsed.replyTo.value ? parsed.replyTo.value : [];
      const replyTo = replyToList.length ? replyToList[0].address : from.email;

      return {
        id: String(uid),
        threadId: String(uid),
        provider: 'yahoo',
        messageIdHeader: parsed.messageId || '',
        fromName: from.name,
        fromEmail: from.email,
        replyTo,
        to: parsed.to ? parsed.to.text : formatAddressList(msg.envelope && msg.envelope.to),
        cc: parsed.cc ? parsed.cc.text : '',
        subject: parsed.subject || (msg.envelope && msg.envelope.subject) || '(無主旨)',
        date: (parsed.date || (msg.envelope && msg.envelope.date) || new Date()).toISOString(),
        unread: !(msg.flags && msg.flags.has('\\Seen')),
        starred: Boolean(msg.flags && msg.flags.has('\\Flagged')),
        plainBody: String(parsed.text || '').slice(0, 40000),
        htmlBody: String(parsed.html || '').slice(0, 120000),
        attachments: (parsed.attachments || []).map((a) => ({
          name: a.filename || 'attachment',
          contentType: a.contentType || 'application/octet-stream',
          size: Number(a.size || 0)
        })),
        webUrl: 'https://mail.yahoo.com/'
      };
    } finally {
      lock.release();
    }
  });
}

async function executeYahooAction(uidStr, { op, folder = 'INBOX', targetFolder }) {
  const uid = Number(uidStr);
  if (!Number.isFinite(uid) || uid <= 0) {
    throw new Error('無效的 Yahoo 郵件 UID');
  }
  return withImap(async (client) => {
    const lock = await client.getMailboxLock(folder || 'INBOX');
    try {
      if (op === 'markRead') {
        await client.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
      } else if (op === 'markUnread') {
        await client.messageFlagsRemove(String(uid), ['\\Seen'], { uid: true });
      } else if (op === 'star') {
        await client.messageFlagsAdd(String(uid), ['\\Flagged'], { uid: true });
      } else if (op === 'unstar') {
        await client.messageFlagsRemove(String(uid), ['\\Flagged'], { uid: true });
      } else if (op === 'archive') {
        const arch = await resolveSpecialFolder(client, 'archive');
        await client.messageMove(String(uid), arch, { uid: true });
      } else if (op === 'trash') {
        const trash = await resolveSpecialFolder(client, 'trash');
        await client.messageMove(String(uid), trash, { uid: true });
      } else if (op === 'move' && targetFolder) {
        try {
          await client.mailboxCreate(targetFolder);
        } catch {}
        await client.messageMove(String(uid), targetFolder, { uid: true });
      } else {
        throw new Error(`不支援的操作: ${op}`);
      }
      return { op, id: String(uid) };
    } finally {
      lock.release();
    }
  });
}

async function sendYahooMail({ to, cc, subject, body, inReplyTo, references }) {
  if (!CFG.email || !CFG.password) {
    throw new Error('尚未在 .env 設定 YAHOO_EMAIL 與 YAHOO_APP_PASSWORD');
  }
  if (!to || !body) {
    throw new Error('缺少收件人 (to) 或信件內容 (body)');
  }
  const transporter = nodemailer.createTransport({
    host: CFG.smtpHost,
    port: CFG.smtpPort,
    secure: CFG.smtpPort === 465,
    auth: {
      user: CFG.email,
      pass: CFG.password
    }
  });
  const mailOpts = {
    from: CFG.email,
    to,
    cc: cc || undefined,
    subject: subject || '(無主旨)',
    text: body,
    inReplyTo: inReplyTo || undefined,
    references: references || undefined
  };
  const info = await transporter.sendMail(mailOpts);
  return { sent: true, messageId: info.messageId };
}

async function organizeYahooInbox(options = {}) {
  const archiveOldOtpDays = options.archiveOldOtpDays !== undefined ? Number(options.archiveOldOtpDays) : 3;
  const archiveOldPromoDays = options.archiveOldPromoDays !== undefined ? Number(options.archiveOldPromoDays) : 7;
  const customRules = Array.isArray(options.customRules) ? options.customRules : [];

  return withImap(async (client) => {
    const archiveFolder = await resolveSpecialFolder(client, 'archive');
    const lock = await client.getMailboxLock('INBOX');
    const stats = {
      processed: 0,
      archivedOtp: 0,
      archivedPromo: 0,
      customActioned: 0,
      billCandidates: [],
      categories: {}
    };

    try {
      const uids = await client.search({ all: true }, { uid: true });
      const recent = uids.slice(-60);
      if (recent.length === 0) return stats;

      const nowMs = Date.now();
      const toMarkRead = [];
      const toStar = [];
      const toArchiveOtp = [];
      const toArchivePromo = [];
      const toArchiveCustom = [];

      for await (const msg of client.fetch(recent.join(','), {
        uid: true,
        envelope: true,
        flags: true,
        internalDate: true,
        bodyParts: ['TEXT']
      }, { uid: true })) {
        const env = msg.envelope || {};
        const from = formatAddress(env.from);
        const subject = env.subject || '';
        const textPart = msg.bodyParts && (msg.bodyParts.get('text') || msg.bodyParts.get('TEXT'));
        const snippet = extractTextSnippet(textPart ? textPart.slice(0, 2400) : null);
        const dateObj = new Date(env.date || msg.internalDate || Date.now());
        const ageDays = (nowMs - dateObj.getTime()) / (1000 * 60 * 60 * 24);
        const isStarred = Boolean(msg.flags && msg.flags.has('\\Flagged'));
        const cls = classifyEmail(subject, `${from.name} <${from.email}>`, snippet, customRules);

        stats.processed++;
        stats.categories[cls.category] = (stats.categories[cls.category] || 0) + 1;

        if (cls.category === 'bill' && ageDays <= 30) {
          stats.billCandidates.push({
            id: String(msg.uid),
            subject,
            from: `${from.name} <${from.email}>`,
            body: snippet,
            date: dateObj.toISOString()
          });
        }

        if (cls.matchedRule) {
          let acted = false;
          if (cls.matchedRule.markRead) { toMarkRead.push(msg.uid); acted = true; }
          if (cls.matchedRule.star) { toStar.push(msg.uid); acted = true; }
          if (cls.matchedRule.archive) { toArchiveCustom.push(msg.uid); acted = true; }
          if (acted) stats.customActioned++;
          continue;
        }

        if (cls.category === 'otp' && archiveOldOtpDays > 0 && ageDays >= archiveOldOtpDays) {
          toMarkRead.push(msg.uid);
          toArchiveOtp.push(msg.uid);
        } else if (cls.category === 'promo' && archiveOldPromoDays > 0 && ageDays >= archiveOldPromoDays && !isStarred) {
          toMarkRead.push(msg.uid);
          toArchivePromo.push(msg.uid);
        }
      }

      if (toMarkRead.length) {
        await client.messageFlagsAdd(toMarkRead.join(','), ['\\Seen'], { uid: true });
      }
      if (toStar.length) {
        await client.messageFlagsAdd(toStar.join(','), ['\\Flagged'], { uid: true });
      }
      const allToArchive = [...new Set([...toArchiveOtp, ...toArchivePromo, ...toArchiveCustom])];
      if (allToArchive.length) {
        await client.messageMove(allToArchive.join(','), archiveFolder, { uid: true });
      }
      stats.archivedOtp = toArchiveOtp.length;
      stats.archivedPromo = toArchivePromo.length;

      return stats;
    } finally {
      lock.release();
    }
  });
}

function sendJson(res, status, data) {
  const payload = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Proxy-Token',
    'Cache-Control': 'no-store'
  });
  res.end(payload);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) {
        reject(new Error('Request body too large'));
      }
    });
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function verifyRequestToken(req, urlObj) {
  if (!CFG.proxyToken || CFG.proxyToken === 'change-me-to-a-strong-secret-token') {
    throw new Error('請先在 mail-proxy/.env 設定自訂的 PROXY_TOKEN');
  }
  const authHeader = String(req.headers.authorization || '');
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerToken = String(req.headers['x-proxy-token'] || '').trim();
  const queryToken = String(urlObj.searchParams.get('token') || '').trim();
  const supplied = bearer || headerToken || queryToken;
  if (!supplied || supplied !== CFG.proxyToken) {
    const err = new Error('Unauthorized: Proxy Token 驗證失敗');
    err.statusCode = 401;
    throw err;
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Proxy-Token'
    });
    res.end();
    return;
  }

  const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = urlObj.pathname.replace(/\/+$/, '') || '/';

  try {
    verifyRequestToken(req, urlObj);

    if (req.method === 'GET' && pathname === '/health') {
      const checkImap = urlObj.searchParams.get('check') !== '0';
      let imapOk = false;
      let unreadCount = 0;
      if (checkImap) {
        const resCheck = await withImap(async (client) => {
          const st = await client.status('INBOX', { unseen: true });
          return { unseen: Number(st.unseen || 0) };
        });
        imapOk = true;
        unreadCount = resCheck.unseen;
      }
      return sendJson(res, 200, {
        ok: true,
        provider: 'yahoo',
        email: CFG.email,
        imapHost: CFG.imapHost,
        imapOk,
        unreadCount
      });
    }

    if (req.method === 'GET' && pathname === '/messages') {
      const limit = Math.min(50, Math.max(1, Number(urlObj.searchParams.get('limit') || 25)));
      const folder = urlObj.searchParams.get('folder') || 'INBOX';
      const q = (urlObj.searchParams.get('q') || '').trim();
      const data = await listYahooMessages({ limit, folder, q });
      return sendJson(res, 200, { ok: true, ...data });
    }

    const detailMatch = pathname.match(/^\/messages\/([^/]+)$/);
    if (req.method === 'GET' && detailMatch) {
      const uid = decodeURIComponent(detailMatch[1]);
      const folder = urlObj.searchParams.get('folder') || 'INBOX';
      const message = await getYahooMessageDetail(uid, folder);
      return sendJson(res, 200, { ok: true, message });
    }

    const actionMatch = pathname.match(/^\/messages\/([^/]+)\/action$/);
    if (req.method === 'POST' && actionMatch) {
      const uid = decodeURIComponent(actionMatch[1]);
      const body = await readJsonBody(req);
      const result = await executeYahooAction(uid, body);
      return sendJson(res, 200, { ok: true, ...result });
    }

    if (req.method === 'POST' && pathname === '/send') {
      const body = await readJsonBody(req);
      const result = await sendYahooMail(body);
      return sendJson(res, 200, { ok: true, ...result });
    }

    if (req.method === 'POST' && pathname === '/organize') {
      const body = await readJsonBody(req);
      const stats = await organizeYahooInbox(body.options || {});
      return sendJson(res, 200, { ok: true, ...stats });
    }

    return sendJson(res, 404, { ok: false, error: `找不到路徑: ${req.method} ${pathname}` });
  } catch (err) {
    const status = err && err.statusCode ? err.statusCode : 500;
    return sendJson(res, status, { ok: false, error: err && err.message ? err.message : String(err) });
  }
});

server.listen(CFG.port, CFG.host, () => {
  console.log(`📬 Smart Calendar Yahoo Mail Proxy v2.1.0 listening on http://${CFG.host}:${CFG.port}`);
  if (!CFG.email || !CFG.password) {
    console.warn('⚠️  請複製 .env.example 為 .env 並填入 YAHOO_EMAIL、YAHOO_APP_PASSWORD 與 PROXY_TOKEN');
  }
});
