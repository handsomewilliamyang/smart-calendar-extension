(() => {
  'use strict';

  const ALLOWED_ORIGIN = 'https://handsomewilliamyang.github.io';
  const APP_BASE_URL = 'https://handsomewilliamyang.github.io/smart-calendar-extension/';

  const frame = document.getElementById('appFrame');
  const offlineState = document.getElementById('offlineState');
  const retryBtn = document.getElementById('retryBtn');

  function loadApp() {
    if (!navigator.onLine) {
      offlineState.classList.add('visible');
      return;
    }
    offlineState.classList.remove('visible');
    // 加上時間參數確保每次開啟都能即時拉到 GitHub Pages 最新部署的版本
    frame.src = `${APP_BASE_URL}?t=${Date.now()}`;
  }

  // 安全橋接：只允許自己的 GitHub Pages 網域透過 postMessage 讀寫本機 chrome.storage.local
  window.addEventListener('message', (event) => {
    if (event.origin !== ALLOWED_ORIGIN) return;
    const msg = event.data;
    if (!msg || !msg.type || !msg.reqId) return;

    if (msg.type === 'SMARTCAL_STORAGE_GET' && typeof msg.key === 'string') {
      chrome.storage.local.get([msg.key], (res) => {
        if (event.source && typeof event.source.postMessage === 'function') {
          event.source.postMessage(
            {
              type: 'SMARTCAL_STORAGE_RESULT',
              reqId: msg.reqId,
              ok: true,
              value: res ? res[msg.key] : undefined
            },
            ALLOWED_ORIGIN
          );
        }
      });
      return;
    }

    if (msg.type === 'SMARTCAL_STORAGE_SET' && typeof msg.key === 'string') {
      chrome.storage.local.set({ [msg.key]: msg.value }, () => {
        if (event.source && typeof event.source.postMessage === 'function') {
          event.source.postMessage(
            {
              type: 'SMARTCAL_STORAGE_RESULT',
              reqId: msg.reqId,
              ok: true
            },
            ALLOWED_ORIGIN
          );
        }
      });
    }
  });

  retryBtn.addEventListener('click', loadApp);
  window.addEventListener('online', loadApp);

  loadApp();
})();
