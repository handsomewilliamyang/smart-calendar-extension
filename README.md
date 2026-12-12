# Smart Calendar 智慧月曆 & 整合收件匣（Chrome Popup + Android App & 桌面小工具 + GAS）

跨桌機與手機的個人智慧月曆與統一收件匣（目前版本 **`v2.1.0`**）：

- **📬 統一郵件中心（Gmail + Outlook + Yahoo）**：頂部一鍵切換「📅 日曆 / 📬 郵件」（快捷鍵 `Alt+1` / `Alt+2`），雙欄閱讀、沙盒安全 HTML 預覽、已讀／星號／歸檔／刪除／回覆／寫信全支援；點開才載入內文（Lazy Loading），極省記憶體
- **✨ 自動整理信件 + Gemini AI 智慧助理**：內建規則引擎自動分類（帳單、物流、工作、驗證碼、促銷）、自動套 Gmail 標籤、自動歸檔過期驗證碼與促銷信、自訂規則；選配免費 Gemini API Key 可一鍵產生重點摘要、擷取行程／待辦直接寫入日曆與 Tasks、以及自動擬回覆草稿
- **🪟 Chrome 一鍵彈出浮動視窗（Popup 模式）**：點工具列圖示直接跳出寬版浮動視窗、不擠壓網頁排版（也可隨時切回側邊欄或彈出獨立視窗）
- **📱 Android 原生 App + 桌面小工具（Home Screen Widget）**：App 內建雲端自動更新畫面，桌面小工具採深色圓角卡片設計，直接顯示**今日日期、即時天氣、本週 7 天迷你條、今日／近 7 天可捲動行程與繳費／Tasks 清單**，並附「`+` 快速新增」與「`↻` 立即刷新」按鈕
- **⚡ 秒開體驗 + 背景靜默同步**（本機多月快取與天氣快取，開啟與切換月份零等待，切回視窗自動背景刷新）
- **📅 完整 Google 行事曆讀寫**（多日曆顯示/自訂配色、**跨日行程**、**重複行程**、**提醒時間**、單筆編輯/刪除、一鍵開 Google 日曆）
- **🔗 會議連結一鍵加入 + 鍵盤快捷鍵**（自動辨識 Google Meet / Zoom / Teams / Webex / LINE 會議連結）
- **💳 三家信箱自動抓繳費日**（支援從 Gmail、Outlook、Yahoo 解析台灣銀行信用卡、水電、電信、稅費帳單截止日與金額並自動寫入日曆）
- **✅ Google Tasks 雙向同步** + **🌤️ 即時天氣預報** + **🟡 台灣國定假日／專屬假期管理**

---

## 檔案結構

```text
smart-calendar-extension/
├── shell-extension/    # 【推薦】Chrome 自動更新版外殼（點擊直接彈出 Popup，自動同步 GitHub Pages）
├── docs/               # GitHub Pages 線上發佈目錄（Chrome 與 Android App 共用自動更新來源）
├── extension/          # 獨立離線版 Chrome 擴充功能（主來源：sidepanel.* + mail.js）
├── mail-proxy/         # 輕量級 Yahoo Mail IMAP/SMTP 代理（約 25–40 MB RAM，支援本機或免費雲端部署）
├── android/            # 原生 Android App + 桌面小工具原始碼與一鍵編譯腳本 (build-apk.sh)
├── gas/
│   └── Code.gs         # Google Apps Script 後端程式（v2.1.0：日曆 + Tasks + Gmail + 規則整理 + Gemini AI）
├── scripts/
│   └── sync-docs.mjs   # 一鍵同步 extension/ → docs/ 並驗證所有 JS/GAS 語法
└── README.md
```

---

## 安裝與綁定步驟

### 第一步：部署 Google Apps Script 後端（綁定行事曆、Gmail 與 Tasks）

1. 前往 [Google Apps Script](https://script.google.com/)，點擊左上角 **「新專案」**，命名為 `SmartCalendar`。
2. 將 `gas/Code.gs` 的完整程式碼複製貼上並取代預設內容。
3. 修改 `CONFIG.API_TOKEN` 為你自己想的專屬密鑰（例如 `'my-smart-cal-2026'`），按 `Ctrl+S` 儲存。
4. **啟用 Google Tasks 服務**：
   - 點擊左側欄 **「服務」旁的 `+` 號** → 選擇 **Google Tasks API**（識別碼維持預設 `Tasks`）→ **「新增」**。
5. **設定每日自動掃描 Gmail 帳單（並完成第一次權限授權）**：
   - 在上方函式下拉選單選擇 `setupDailyTrigger` → 點擊 **「執行」** 並完成授權。
6. **部署為 Web App**：
   - 右上角 **「部署」→「新增部署作業」** → 類型選 **「網頁應用程式」** → 執行身分選 `我`、誰可以存取選 `所有人` → **「部署」**，複製產生的 **網頁應用程式網址**。

> **日後升級 `gas/Code.gs`**：貼上新版程式碼（保留原本的 `API_TOKEN`）→ **「部署」→「管理部署作業」→ 鉛筆編輯 → 版本選「建立新版本」→「部署」**（網址不變）。

---

### 第二步：安裝 Chrome 擴充功能（點一下直接跳出）

#### 方式 A：自動更新版（推薦）
1. 下載 GitHub Releases 的 `shell-extension-v1.7.0.zip` 並解壓（或直接使用本 Repo 的 `shell-extension/` 資料夾）。
2. 在 Chrome 開啟 `chrome://extensions/` → 開啟右上角 **「開發人員模式」** → 點 **「載入未封裝項目」** 選擇 `shell-extension/`（若先前已裝過舊版外殼，直接覆蓋資料夾並在擴充功能卡片上點 **重新載入 ↻** 即可保留所有設定！）。
3. **點一下工具列圖示**即會直接彈出浮動視窗；若偶爾想用側邊欄，**右鍵點擊圖示**即可選擇「改在側邊欄開啟」。

#### 方式 B：傳統離線版
- 在 `chrome://extensions/` 改載入 **`extension/`** 資料夾。

---

### 第三步：安裝 Android App 與桌面小工具

1. 用 Android 手機前往本專案 **GitHub Releases** 下載 **`SmartCalendar-v1.7.0.apk`** 並安裝（若系統提示允許安裝未知來源應用程式，請點允許）。
2. 開啟 **Smart Calendar App** → 點右上角 **⚙️ 設定**，貼上你的 GAS Web App 網址與 API Token（並可設定天氣城市）→ 儲存。
3. 回到手機桌面：**長按桌面空白處 →「小工具（Widgets）」→ 找到「Smart Calendar 智慧月曆」**拖曳到桌面即可！
   - 支援自由縮放大小（推薦 `4×3` 或 `4×4`）。
   - App 內與桌面小工具共用設定與快取：修改行程後桌面立即同步，點小工具任一天可直達該日、點 `+` 可直接新增行程、點 `↻` 可手動刷新。
   - 若要自行從原始碼重新編譯 APK：`./android/build-apk.sh`。

---

### 第四步：連線啟用

1. 開啟 Chrome 浮動視窗或 Android App，點右上角 **⚙️ 齒輪（設定）**：
   - 貼上 **Web App 網址** 與 **API Token** → 點 **「測試連線」** 確認成功 → 點 **「儲存設定」** 即完成！

---

## 鍵盤快捷鍵

在側邊欄非輸入框狀態下可直接使用：

| 按鍵 | 功能 |
| :--- | :--- |
| `←` `→` `↑` `↓` | 切換選取日期（自動跨月） |
| `T` | 回到今天 |
| `N` | 開啟新增項目視窗 |
| `[` / `]` | 上個月 / 下個月 |
| `R` | 手動重新同步行事曆、Tasks 與天氣 |
| `Esc` | 關閉目前開啟的視窗或日曆篩選列 |

---

## 開發與維護流程

修改前端檔案時，請以 **`extension/`** 作為主來源（`sidepanel.html`、`sidepanel.css`、`sidepanel.js`、`manifest.json`），修改完成後執行同步腳本：

```bash
# 自動同步 extension/ -> docs/（含 ?v= 版本號防快取）並檢查 JS / GAS 語法
node scripts/sync-docs.mjs

# 僅檢查 docs/ 是否與 extension/ 同步（不寫入檔案）
node scripts/sync-docs.mjs --check
```

推上 `main` 後，GitHub Pages 約 1 分鐘內自動發佈，Chrome 自動更新版外殼下次開啟就會直接載入最新版！
