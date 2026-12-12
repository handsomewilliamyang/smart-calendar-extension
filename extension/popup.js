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
    }
  });
})();
