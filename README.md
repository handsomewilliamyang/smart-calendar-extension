# Smart Calendar 智慧月曆 & Gmail 收件匣（Chrome Popup + Android App & 桌面小工具 + GAS）

跨桌機與手機的個人智慧月曆與 Gmail 收件匣（目前版本 **`v4.0.0`** · 秒開極速版 × Refined Liquid Glass 浮島介面）：

- **⚡ v4.0 0ms 秒開＋極致輕量架構**：內建 Stale-While-Revalidate **Service Worker (`sw.js`)** 本機秒開快取與背景靜默更新、`mail.js` **按需懶載入**（首次開啟日曆少下載 **37%** 阻塞資源，gzip 僅 **73.2 KB**）、`docs/` 自動零依賴壓縮建置，以及零 console 錯誤內嵌 SVG 圖示
- **✨ Refined Liquid Glass 浮島 UI（60fps GPU 最佳化）**：頂部導覽、月曆與行程／郵件拆分為獨立圓角浮島，大型捲動區域改採分層高光曲面＋CSS `contain: layout style` 徹底消除捲動延遲，精簡右上角 4 顆圓形功能鈕（搜尋／Google 日曆月檢視／同步＋掃描帳單／設定）、底部常駐可點擊日曆篩選膠囊（Google 日曆＋🎂 生日＋Tasks＋專屬假期），完整保留 **5 套深淺配色與 6 種強調色**
- **📬 Gmail 收件匣（完全走 Gmail 原生規則）**：頂部一鍵切換「📅 日曆 / 📬 郵件」（`Alt+1` / `Alt+2`），支援原生分類（主要／最新資訊／促銷／社交）與自建標籤、**批次多選操作**、**5 秒復原**、**完整討論串展開與附件下載**、**深色護眼閱讀**、**回覆／全部回覆／轉寄＋夾帶附件**、**🚫 垃圾郵件回報**、**🔕 一鍵退訂電子報**、**⏰ 稍後處理（Snooze）轉日曆／待辦提醒**，以及 Chrome 工具列 **右上紅（未讀信）＋下方藍（下場行程）** 雙色即時同步徽章
- **🧹 免 API Key 智慧整理 & 每日自動排程**：先掃描預覽再一鍵執行——**🛡️ 電子保單永久歸檔至「保單資訊」**、**💳 信用卡對帳單（1 個月內歸檔「信用卡資訊」、超過 1 個月移至垃圾桶）**、**🗑️ 可自訂 3／7／14／30 天舊信直接刪除（已加星號 ★ 一律保留）**、過期促銷／社交／驗證碼整理與自動帳單入曆
- **💳 帳單統一收納進 `Tasks · Limited`**：拿掉獨立「繳費」分頁與頂部大條帳單橫幅，行程區純淨呈現每日行程；所有帳單整合至 **`Tasks → Limited（期限與帳單）`**，圓形勾選即同步標記「已繳費 ✓」並即時彙整本月待繳金額
- **🪟 Chrome 一鍵彈出浮動視窗（Popup 模式）**：點工具列圖示直接跳出寬版浮動視窗、不擠壓網頁排版（也可隨時切回側邊欄或彈出獨立視窗）
- **📱 Android 原生 App + 桌面小工具（Home Screen Widget）**：App 內建雲端自動更新畫面，桌面小工具顯示今日日期、即時天氣、本週 7 天迷你條與可捲動行程／繳費／Tasks 清單
- **📅 完整 Google 行事曆 & Tasks 讀寫**：常駐日曆篩選／改色、全框點擊直開日期選單、跨日／重複行程、24 小時制圓形時鐘選時、自然語言一句話新增、會議連結一鍵加入、台灣氣象署 (CWA)／Open-Meteo 預報、農曆與 24 節氣、專屬假期管理

---

## 檔案結構

```text
smart-calendar-extension/
├── shell-extension/    # 【推薦】Chrome 自動更新版外殼（點擊直接彈出 Popup，搭配 sw.js 秒開 GitHub Pages）
├── docs/               # GitHub Pages 線上發佈壓縮目錄（Chrome 與 Android App 共用自動更新來源）
├── extension/          # 獨立離線版 Chrome 擴充功能（未壓縮可讀主來源：sidepanel.* + mail.js + sw.js）
├── android/            # 原生 Android App + 桌面小工具原始碼與一鍵編譯腳本 (build-apk.sh)
├── gas/
│   └── Code.gs         # Google Apps Script 後端程式（v2.5.0+：日曆 + Tasks + Gmail 原生收發、退訂、附件、已繳費切換與智慧整理）
├── scripts/
│   └── sync-docs.mjs   # 一鍵壓縮並同步 extension/ → docs/，自動標註版號與驗證所有 JS/SW/GAS 語法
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
5. **設定每日自動整理與帳單掃描（並完成第一次權限授權）**：
   - 帳單掃描：選 `setupDailyTrigger` → 點擊 **「執行」**。
   - 每日 07:45 自動智慧整理（保單永久歸檔＋信用卡對帳單規則＋自訂天數舊信刪除）：選 `setupMailAutoOrganizeTrigger` → 點擊 **「執行」**。
6. **部署為 Web App**：
   - 右上角 **「部署」→「新增部署作業」** → 類型選 **「網頁應用程式」** → 執行身分選 `我`、誰可以存取選 `所有人` → **「部署」**，複製產生的 **網頁應用程式網址**。

> **日後升級 `gas/Code.gs`**：貼上新版程式碼（保留原本的 `API_TOKEN`）→ **「部署」→「管理部署作業」→ 鉛筆編輯 → 版本選「建立新版本」→「部署」**（網址不變）。

---

### 第二步：安裝 Chrome 擴充功能（點一下直接跳出）

#### 方式 A：自動更新版（推薦）
1. 在 Chrome 開啟 `chrome://extensions/` → 開啟右上角 **「開發人員模式」** → 點 **「載入未封裝項目」** 選擇 `shell-extension/`（若先前已裝過舊版外殼，直接覆蓋資料夾並在擴充功能卡片上點 **重新載入 ↻** 即可保留所有設定）。
2. **點一下工具列圖示**即會直接彈出浮動視窗；若偶爾想用側邊欄，**右鍵點擊圖示**即可選擇「改在側邊欄開啟」。

#### 方式 B：傳統離線版
- 在 `chrome://extensions/` 改載入 **`extension/`** 資料夾。

---

### 第三步：安裝 Android App 與桌面小工具

1. 用 Android 手機前往本專案 **GitHub Releases** 下載 APK 並安裝（或自行編譯：`./android/build-apk.sh`）。
2. 開啟 **Smart Calendar App** → 點右上角 **⚙️ 設定**，貼上你的 GAS Web App 網址與 API Token → 儲存。
3. 回到手機桌面：**長按桌面空白處 →「小工具（Widgets）」→ 找到「Smart Calendar 智慧月曆」**拖曳到桌面即可（推薦 `4×3` 或 `4×4`）。

---

### 第四步：連線啟用

1. 開啟 Chrome 浮動視窗或 Android App，點右上角 **⚙️ 齒輪（設定）→「🔗 日曆」**：
   - 貼上 **Web App 網址** 與 **API Token** → 點 **「測試連線」** 確認成功 → 點 **「儲存設定」** 即完成！

---

## 鍵盤快捷鍵

在非輸入框狀態下可直接使用：

### 日曆模式
| 按鍵 | 功能 |
| :--- | :--- |
| `Alt+1` / `Alt+2` | 切換「日曆」與「郵件」模式 |
| `/` 或 `Ctrl+K` | 全域搜尋行程、帳單與待辦 |
| `←` `→` `↑` `↓` | 切換選取日期（自動跨月） |
| `T` | 回到今天 |
| `N` | 開啟新增項目視窗 |
| `[` / `]` | 上個月 / 下個月 |
| `R` | 手動重新同步行事曆、Tasks 與天氣 |
| `Esc` | 關閉目前開啟的視窗或抽屜 |

### 郵件模式
| 按鍵 | 功能 |
| :--- | :--- |
| `J` / `K`（或 `↓` / `↑`） | 聚焦或切換上／下一封信 |
| `Enter` | 開啟目前聚焦的信件 |
| `E` | 封存信件（附 5 秒復原） |
| `R` | 開啟快速回覆／全部回覆／轉寄區（閱讀中） |
| `S` | 加上／取消星號 |
| `U` | 切換已讀／未讀 |
| `#` 或 `Delete` | 移至垃圾桶（附 5 秒復原） |
| `C` | 撰寫新信 |
| `/` | 開啟郵件搜尋列 |
| `Esc` | 關閉選單／彈窗或返回列表 |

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
