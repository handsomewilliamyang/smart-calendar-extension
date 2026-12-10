function configureBehavior() {
  // 點擊工具列圖示直接彈出浮動視窗（不擠壓網頁）
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: false })
      .catch((err) => console.error('setPanelBehavior failed:', err));
  }

  // 右鍵工具列圖示保留「在側邊欄開啟」選項
  if (chrome.contextMenus) {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: 'smartcal-open-sidepanel',
        title: '改在側邊欄開啟 Smart Calendar',
        contexts: ['action']
      });
    });
  }
}

chrome.runtime.onInstalled.addListener(configureBehavior);
chrome.runtime.onStartup.addListener(configureBehavior);

if (chrome.contextMenus) {
  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === 'smartcal-open-sidepanel' && tab && tab.windowId !== undefined) {
      if (chrome.sidePanel && chrome.sidePanel.open) {
        chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
      }
    }
  });
}
