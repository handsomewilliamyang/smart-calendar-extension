(() => {
  'use strict';

  const SETTINGS_KEY = 'smartcal_settings_v1';

  function applyPopupSize(scale) {
    const width = scale === 'large' ? '780px' : '680px';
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
    if (msg && msg.type === 'SMARTCAL_POPUP_SCALE') {
      applyPopupSize(msg.scale);
    }
  });
})();
