(() => {
  'use strict';

  const SETTINGS_KEY = 'smartcal_settings_v1';

  function applyPopupSize(scale) {
    const width = scale === 'large' ? '800px' : '760px';
    document.documentElement.style.width = width;
    document.body.style.width = width;
  }

  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get([SETTINGS_KEY], (res) => {
      const saved = res && res[SETTINGS_KEY];
      if (saved && saved.displayScale) {
        applyPopupSize(saved.displayScale);
      }
    });
  }

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg || !msg.type) return;
    if (msg.type === 'SMARTCAL_POPUP_SCALE') {
      applyPopupSize(msg.scale);
      return;
    }
    if (msg.type === 'SMARTCAL_OPEN_POPOUT') {
      if (typeof chrome !== 'undefined' && chrome.windows && chrome.windows.create) {
        chrome.windows.create({
          url: chrome.runtime.getURL('sidepanel.html'),
          type: 'popup',
          width: 960,
          height: 720
        }, () => window.close());
      }
      return;
    }
    if (msg.type === 'SMARTCAL_OPEN_SIDEPANEL') {
      if (typeof chrome !== 'undefined' && chrome.windows && chrome.sidePanel && chrome.sidePanel.open) {
        chrome.windows.getCurrent((win) => {
          if (win && win.id !== undefined) {
            chrome.sidePanel.open({ windowId: win.id }).then(() => window.close()).catch(() => {});
          }
        });
      }
      return;
    }
    if (!msg.reqId) return;
    if (msg.type === 'SMARTCAL_GET_REDIRECT_URI') {
      const uri = (typeof chrome !== 'undefined' && chrome.identity && chrome.identity.getRedirectURL)
        ? chrome.identity.getRedirectURL(msg.path || 'outlook')
        : '';
      if (event.source && typeof event.source.postMessage === 'function') {
        event.source.postMessage({ reqId: msg.reqId, ok: true, value: uri }, '*');
      }
      return;
    }
    if (msg.type === 'SMARTCAL_LAUNCH_AUTH' && typeof msg.url === 'string') {
      if (typeof chrome !== 'undefined' && chrome.identity && chrome.identity.launchWebAuthFlow) {
        chrome.identity.launchWebAuthFlow({ url: msg.url, interactive: true }, (redirectedTo) => {
          const err = chrome.runtime.lastError;
          if (event.source && typeof event.source.postMessage === 'function') {
            event.source.postMessage({
              reqId: msg.reqId,
              ok: Boolean(!err && redirectedTo),
              value: redirectedTo || '',
              error: err ? err.message : (!redirectedTo ? '使用者取消授權' : '')
            }, '*');
          }
        });
      }
    }
  });
})();
