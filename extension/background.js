// 點擊工具列圖示時自動開啟 / 關閉 Chrome Side Panel
chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((err) => console.error('setPanelBehavior failed:', err));
  }
});

// 瀏覽器重新啟動時確保行為維持生效
chrome.runtime.onStartup.addListener(() => {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel
      .setPanelBehavior({ openPanelOnActionClick: true })
      .catch((err) => console.error('setPanelBehavior failed:', err));
  }
});
