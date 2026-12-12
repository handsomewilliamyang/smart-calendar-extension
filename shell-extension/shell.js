(() => {
  'use strict';

  const ALLOWED_ORIGIN = 'https://handsomewilliamyang.github.io';
  const APP_BASE_URL = 'https://handsomewilliamyang.github.io/smart-calendar-extension/';
  const SETTINGS_KEY = 'smartcal_settings_v1';
  const IS_POPUP = document.body && document.body.dataset.mode === 'popup';

  const frame = document.getElementById('appFrame');
  const offlineState = document.getElementById('offlineState');
  const retryBtn = document.getElementById('retryBtn');

  function applyPopupSize(scale) {
    if (!IS_POPUP) return;
    const width = scale === 'large' ? '800px' : '760px';
    document.documentElement.style.width = width;
    document.body.style.width = width;
  }

  function loadApp() {
    if (!navigator.onLine) {
      offlineState.classList.add('visible');
      return;
    }
    offlineState.classList.remove('visible');
    // 使用固定網址搭配 GitHub Pages HTTP 快取與 ETag（CSS/JS 本身已帶 ?v=版號防舊檔），讓浮動視窗開啟更快
    const query = IS_POPUP ? '?shellMode=popup' : '';
    frame.src = `${APP_BASE_URL}${query}`;
  }

  // 啟動時立即讀取使用者的縮放設定，讓浮動視窗尺寸同步放大/還原
  if (IS_POPUP && typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get([SETTINGS_KEY], (res) => {
      const saved = res && res[SETTINGS_KEY];
      if (saved && saved.displayScale) {
        applyPopupSize(saved.displayScale);
      }
    });
  }

  // 安全橋接：只允許自己的 GitHub Pages 網域透過 postMessage 讀寫本機 chrome.storage.local
  window.addEventListener('message', (event) => {
    if (event.origin !== ALLOWED_ORIGIN) return;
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
        }, () => {
          if (IS_POPUP) window.close();
        });
      }
      return;
    }

    if (!msg.reqId) return;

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
      if (msg.key === SETTINGS_KEY && msg.value && msg.value.displayScale) {
        applyPopupSize(msg.value.displayScale);
      }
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
