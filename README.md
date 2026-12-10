# Smart Calendar 側邊月曆（Chrome Extension + GitHub Pages + GAS）

專為 Chrome Side Panel（側邊欄）設計的個人智慧月曆（目前版本 **`v1.6.0`**）：

- **上方 Monthly View 月曆視圖 + 下方當日詳細行程**（月曆常駐上方，下方行程獨立捲動，圓點直接使用 Google 日曆原色）
- **⚡ 秒開體驗 + 背景靜默同步**（本機多月快取與天氣快取，開啟側邊欄與切換月份零等待，切回視窗自動背景刷新）
- **📅 完整 Google 行事曆讀寫**（支援多日曆自由顯示/自訂配色、**跨日行程**、**重複行程**、**提醒時間**、單筆行程編輯/刪除，以及右上角一鍵開啟 Google 日曆）
- **🔗 會議連結一鍵加入 + 鍵盤快捷鍵**（自動辨識 Google Meet / Zoom / Teams / Webex / LINE 會議連結並顯示「加入會議」按鈕）
- **💳 Gmail 自動抓繳費日**（GAS 每日定時掃描台灣銀行信用卡、水電、電信、稅費帳單信件，解析西元／民國繳費截止日與金額並自動填入 Google Calendar，內建防重複）
- **✅ Google Tasks 雙向同步**（顯示當日待辦、支援打勾完成、快速新增、刪除，以及逾期／無期限待辦摺疊區）
- **🌤️ 今日天氣與未來 7 天預報**（串接免費免金鑰 Open-Meteo，支援台灣及全球城市與 GPS 定位）
- **🟡 專屬假期管理**（內建 2026–2027 台灣國定假日與補假，支援新增特休／生日、刪除與還原）
- **免 OAuth 7 天過期**（採 Google Apps Script Web App 後端 + 自訂 `API_TOKEN` 保護）

---

## 檔案結構

```text
smart-calendar-extension/
├── shell-extension/    # 【推薦】自動更新版 Chrome 側邊欄外殼（裝一次永久自動更新）
│   ├── manifest.json
│   ├── background.js
│   ├── sidepanel.html
│   ├── shell.js        # 載入 GitHub Pages 並安全橋接 chrome.storage.local
│   └── icons/
├── docs/               # GitHub Pages 線上發佈目錄（由 extension/ 自動同步產生）
│   ├── index.html
│   ├── sidepanel.css
│   ├── sidepanel.js
│   ├── .nojekyll
│   └── icons/
├── extension/          # 獨立離線版 Chrome 擴充功能（同時為前端程式碼主來源）
│   ├── manifest.json
│   ├── background.js
│   ├── sidepanel.html
│   ├── sidepanel.css
│   ├── sidepanel.js
│   └── icons/
├── gas/
│   └── Code.gs         # 貼到 Google Apps Script 的後端程式（含 API 版本檢查）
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
   - 點擊左側欄 **「服務」旁的 `+` 號**。
   - 選擇 **Google Tasks API**，識別碼維持預設 `Tasks`，點擊 **「新增」**。
5. **設定每日自動掃描 Gmail 帳單（並完成第一次權限授權）**：
   - 在上方函式下拉選單選擇 `setupDailyTrigger`，點擊 **「執行」**。
   - 出現授權視窗時點「審查權限」→ 選擇你的 Google 帳號 →「進階」→「前往 SmartCalendar（不安全）」→「允許」。
   - （選用）你也可以立刻選擇 `testScanBills` 並點擊「執行」，在下方執行紀錄確認是否成功掃到近 30 天的帳單！
6. **部署為 Web App**：
   - 點擊右上角 **「部署」→「新增部署作業」**。
   - 類型選擇 **「網頁應用程式」**。
   - **執行身分**：`我`（你的 Google 帳號）。
   - **誰可以存取**：`所有人`（安心：程式碼內已強制驗證你的 `API_TOKEN`，沒有密鑰無法讀取或寫入任何資料）。
   - 點擊 **「部署」**，複製產生的 **網頁應用程式網址**（格式為 `https://script.google.com/macros/s/.../exec`）。

> **日後升級 `gas/Code.gs` 的方式**：貼上新版程式碼（記得保留你的 `API_TOKEN`）→ 點右上角 **「部署」→「管理部署作業」** → 點編輯（鉛筆）→ 版本選擇 **「建立新版本」** → **「部署」**。Web App 網址會維持不變，插件設定不需要重貼！

---

### 第二步：在 Chrome 安裝側邊欄插件（兩種方式擇一）

#### 方式 A：自動更新版（推薦）
1. 確認本 Repo 已開啟 GitHub Pages（Settings → Pages → Branch: `main` / Folder: `/docs`）。
2. 在 Chrome 網址列開啟 `chrome://extensions/`，打開右上角 **「開發人員模式」**。
3. 點擊左上角 **「載入未封裝項目」**，選擇 **`shell-extension/`** 資料夾。
4. 將 **Smart Calendar 側邊月曆（自動更新版）** 釘選到工具列。
   - ℹ️ 擴充功能管理頁面會固定顯示外殼版本 `1.4.0`，這是正常的；實際月曆版本請點側邊欄右上角 ⚙️ **設定** 標題查看。日後只要推送到 `main`，重新開關側邊欄即自動升級！

#### 方式 B：傳統離線版
- 在 `chrome://extensions/` 點 **「載入未封裝項目」**，改選 **`extension/`** 資料夾（每次更新需手動重新載入）。

---

### 第三步：連線啟用

1. 點擊工具列上的 **Smart Calendar 圖示**，右側即會展開 Side Panel（初次開啟會先顯示示範資料）。
2. 點擊右上角 **⚙️ 齒輪（設定）**：
   - 貼上第一步取得的 **Web App 網址** 與你設定的 **API Token**。
   - 點擊 **「測試連線」** 確認顯示綠色成功訊息（包含時區、Tasks API 與 GAS 版本號）。
   - 可順便搜尋設定你的天氣城市（預設為台北）或使用 GPS。
   - 點擊 **「儲存設定」** 即完成同步！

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
