# Yahoo Mail 輕量 IMAP/SMTP 代理（`mail-proxy/`）

因為 Yahoo Mail 沒有公開給個人開發者的 REST API，且 Chrome 擴充功能無法直接開啟 TCP/TLS IMAP 連線，這個輕量級 Node.js 代理（記憶體僅約 **25～40 MB**）負責將 Yahoo Mail 的 IMAP/SMTP 轉成安全的 JSON API，讓 **Smart Calendar 智慧月曆** 可以像 Gmail / Outlook 一樣原生讀信、標記已讀、加星號、歸檔、刪除、回信與自動整理！

---

## 快速啟動（本機電腦執行，2 分鐘完成）

### 1. 取得 Yahoo「應用程式密碼」（App Password）
1. 登入 [Yahoo 帳號安全性頁面](https://login.yahoo.com/myaccount/security/)。
2. 確認已開啟兩步驟驗證，找到 **「產生應用程式密碼（Generate app password）」**。
3. 名稱輸入 `SmartCalendar`，複製產生的 16 碼密碼（格式如 `abcd efgh ijkl mnop`）。

### 2. 安裝與啟動代理
```bash
cd mail-proxy
cp .env.example .env
# 編輯 .env，填入 YAHOO_EMAIL、YAHOO_APP_PASSWORD 與自訂的 PROXY_TOKEN
npm install
npm start
```

看到 `📬 Smart Calendar Yahoo Mail Proxy v2.1.0 listening on http://127.0.0.1:3847` 即代表啟動成功！

### 3. 在 Chrome 擴充功能綁定
開啟 **Smart Calendar → ⚙️ 設定 → 📬 郵件與 AI**：
- **Yahoo 代理網址**：`http://127.0.0.1:3847`（若部署在雲端則填雲端 HTTPS 網址）
- **Yahoo 代理 Token**：填入與 `.env` 相同的 `PROXY_TOKEN`
- 點 **「測試 Yahoo 連線」** → 顯示成功後按 **「儲存設定」** 即可！

---

## 選配：免費部署到雲端（免開本機程式，手機 App 也能用）

資料夾內已附 [`render.yaml`](./render.yaml) 與 [`Dockerfile`](./Dockerfile)，可直接推上 GitHub 後到 [Render](https://render.com/) 建立免費 Web Service（Root Directory 選 `mail-proxy`），並在 Render 的 Environment Variables 填入 `YAHOO_EMAIL`、`YAHOO_APP_PASSWORD`、`PROXY_TOKEN` 即可獲得專屬 HTTPS 網址。
