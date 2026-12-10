# Smart Calendar 側邊月曆（Chrome Extension + Google Apps Script）

專為 Chrome Side Panel（側邊欄）設計的個人智慧月曆：
- **上方 Monthly View 月曆視圖** + **下方當日詳細行程**（月曆常駐上方，下方行程獨立捲動）
- **今日天氣與氣溫**（串接免費免金鑰 Open-Meteo，支援台灣及全球城市與未來 7 天預報）
- **Gmail 自動抓繳費日**（GAS 每日定時掃描信用卡、水電、電信、稅費帳單信件，解析西元／民國繳費截止日與金額並自動填入 Google Calendar，內建防重複）
- **Google Tasks 完整雙向同步**（顯示當日待辦、支援打勾完成、快速新增、刪除，以及逾期／無期限待辦摺疊區）
- **免 OAuth 7 天過期**（採 Google Apps Script Web App 後端 + 自訂 `API_TOKEN` 保護）

---

## 檔案結構

```text
smart-calendar-extension/
├── extension/          # 直接載入 Chrome 的擴充功能資料夾
│   ├── manifest.json
│   ├── background.js
│   ├── sidepanel.html
│   ├── sidepanel.css
│   ├── sidepanel.js
│   └── icons/
├── gas/
│   └── Code.gs         # 貼到 Google Apps Script 的後端程式
└── README.md
```

---

## 5 分鐘安裝與綁定步驟

### 第一步：部署 Google Apps Script 後端（綁定行事曆、Gmail 與 Tasks）

1. 前往 [Google Apps Script](https://script.google.com/)，點擊左上角 **「新專案」**，命名為 `SmartCalendar`。
2. 將 `gas/Code.gs` 的完整程式碼複製貼上並取代預設內容。
3. 修改第 22 行的 `API_TOKEN` 為你自己想的專屬密鑰（例如 `'my-smart-cal-2026'`），按 `Ctrl+S` 儲存。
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

---

### 第二步：在 Chrome 安裝側邊欄插件

1. 在 Chrome 網址列輸入 `chrome://extensions/` 並開啟。
2. 開啟右上角的 **「開發人員模式」**。
3. 點擊左上角 **「載入未封裝項目」**，選擇本專案的 **`extension/`** 資料夾。
4. 點擊瀏覽器右上角拼圖圖示，將 **Smart Calendar 側邊月曆** 釘選到工具列。

---

### 第三步：連線啟用

1. 點擊工具列上的 **Smart Calendar 圖示**，右側即會展開 Side Panel（初次開啟會先顯示示範資料）。
2. 點擊右上角 **齒輪（設定）**：
   - 貼上第一步取得的 **Web App 網址** 與你設定的 **API Token**。
   - 點擊 **「測試連線」** 確認顯示綠色成功訊息（並確認 Tasks API 已啟用）。
   - 可順便搜尋設定你的天氣城市（預設為台北）。
   - 點擊 **「儲存設定」** 即完成同步！

---

## 日常使用小技巧

- **手動觸發 Gmail 帳單掃描**：除了每天早上 07:30 自動掃描外，隨時點擊插件右上角的 **信封圖示** 即可立刻掃描最新帳單並寫入行事曆。
- **自訂帳單日曆**：如果你想把繳費事件獨立放在一個子日曆，只要在 `Code.gs` 把 `BILL_CALENDAR_NAME` 改成 `'繳費提醒'` 再重新部署即可。
- **快速記待辦**：點選上方月曆任一天後，直接在下方輸入框打字按 `Enter`，就會自動建立那一天的 Google Task。
