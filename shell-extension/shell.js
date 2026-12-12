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
    // 使用 1 分鐘級快取分桶：同分鐘重複開啟直接命中快取秒開，發佈新版後最慢 1 分鐘內保證更新（不卡 GitHub Pages 10 分鐘 max-age）
    const bucket = Math.floor(Date.now() / 60000);
    const modeParam = IS_POPUP ? '&shellMode=popup' : '';
    frame.src = `${APP_BASE_URL}?b=${bucket}${modeParam}`;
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

    if (msg.type === 'SMARTCAL_OPEN_SIDEPANEL') {
      if (typeof chrome !== 'undefined' && chrome.windows && chrome.sidePanel && chrome.sidePanel.open) {
        chrome.windows.getCurrent((win) => {
          if (win && win.id !== undefined) {
            chrome.sidePanel.open({ windowId: win.id }).then(() => {
              if (IS_POPUP) window.close();
            }).catch(() => {});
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
        event.source.postMessage({ reqId: msg.reqId, ok: true, value: uri }, ALLOWED_ORIGIN);
      }
      return;
    }

    if (msg.type === 'SMARTCAL_LAUNCH_AUTH' && typeof msg.url === 'string') {
      if (typeof chrome !== 'undefined' && chrome.identity && chrome.identity.launchWebAuthFlow) {
        chrome.identity.launchWebAuthFlow({ url: msg.url, interactive: true }, (redirectedTo) => {
          const err = chrome.runtime.lastError;
          if (event.source && typeof event.source.postMessage === 'function') {
            event.source.postMessage(
              {
                reqId: msg.reqId,
                ok: Boolean(!err && redirectedTo),
                value: redirectedTo || '',
                error: err ? err.message : (!redirectedTo ? '使用者取消授權' : '')
              },
              ALLOWED_ORIGIN
            );
          }
        });
      }
      return;
    }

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
