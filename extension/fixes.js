/* 4.0.3：存草稿、統一上方按鈕、通知測試 */
(() => {
  const $ = (id) => document.getElementById(id);
  const val = (id) => ($(id) ? $(id).value.trim() : '');
  const makeBtn = (text, onClick) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'secondary-btn';
    b.textContent = text;
    b.addEventListener('click', onClick);
    return b;
  };

  // 1. 存成草稿：收件人、主旨、內容都可以留空（不含附件）
  const send = $('sendComposeBtn');
  if (send) {
    const draft = makeBtn('存成草稿', async () => {
      draft.disabled = true;
      draft.textContent = '儲存中…';
      try {
        const res = await window.SmartCalBridge.gasPost({
          action: 'saveDraft',
          to: val('composeToInput'),
          cc: val('composeCcInput'),
          subject: val('composeSubjectInput'),
          body: val('composeBodyInput')
        });
        if (res && res.ok === false) throw new Error(res.error);
        $('mailComposeForm').reset();
        $('mailComposeModal').classList.add('hidden');
        alert('已存到 Gmail 草稿匣（附件不會一起儲存）');
      } catch (err) {
        alert('存草稿失敗：' + (err.message || err));
      } finally {
        draft.disabled = false;
        draft.textContent = '存成草稿';
      }
    });
    send.before(draft);
  }

  // 2. 日曆和郵件的右上角都是：搜尋、開啟網頁版、同步、設定
  const openCal = $('openGoogleCalBtn');
  const mailSearch = $('mailToggleSearchBtn');
  if (openCal && mailSearch) {
    const gmail = document.createElement('button');
    gmail.type = 'button';
    gmail.className = 'icon-btn mail-only-action';
    gmail.title = '開啟 Gmail 網頁';
    gmail.setAttribute('aria-label', gmail.title);
    gmail.innerHTML = openCal.innerHTML; // 與日曆使用同一個圖示
    gmail.addEventListener('click', () => {
      window.open('https://mail.google.com/mail/u/0/', 'smartcal-gmail',
        'popup,width=1100,height=800');
    });
    mailSearch.after(gmail);
  }
  // 「整理」移到左側標題旁，讓右上角數量一致
  const clean = $('mailSmartCleanBtn');
  const mailTitle = $('mailHeaderTitle');
  if (clean && mailTitle) mailTitle.append(clean);

  // 3. 通知測試與設定說明
  const toggle = $('desktopNotifToggle');
  if (toggle) {
    const box = document.createElement('div');
    box.style.marginTop = '8px';
    const tip = document.createElement('p');
    tip.style.cssText = 'font-size:12px;opacity:.8;line-height:1.6';
    tip.textContent = '通知位置由電腦系統決定，Windows 通常在右下角。'
      + '沒看到的話：設定 → 系統 → 通知，確認 Google Chrome 已開啟，並關閉「勿擾」。';
    const test = makeBtn('🔔 跳一則測試通知', async () => {
      const title = '測試通知';
      const message = '行程提醒會出現在這個位置';
      try {
        if (window.chrome && chrome.notifications) {
          chrome.notifications.create({
            type: 'basic', title, message,
            iconUrl: chrome.runtime.getURL('icons/icon128.png')
          }, () => {
            if (chrome.runtime.lastError) alert(chrome.runtime.lastError.message);
          });
        } else if (await Notification.requestPermission() === 'granted') {
          new Notification(title, { body: message });
        } else {
          alert('瀏覽器不允許這個頁面發通知');
        }
      } catch (err) {
        alert('無法發出通知：' + (err.message || err));
      }
    });
    box.append(test, tip);
    (toggle.closest('label') || toggle).after(box);
  }
})();
