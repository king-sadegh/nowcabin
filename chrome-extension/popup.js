chrome.storage.local.get(['nokabinOrigin', 'nokabinToken', 'lastCapturedLead'], (data) => {
  const box = document.getElementById('statusBox');
  if (!data.nokabinToken) {
    box.innerHTML =
      '<div class="warn">⚠️ هنوز متصل نشده</div><div>لطفاً یک بار وارد پنل مدیریت سایت (تب استخراج مشاورین) شوید تا اتصال خودکار انجام شود.</div>';
    return;
  }
  const lastHtml = data.lastCapturedLead
    ? `<div style="margin-top:8px;padding-top:8px;border-top:1px dashed #e7e5e4;">آخرین ثبت: <b>${data.lastCapturedLead.phone}</b> ${data.lastCapturedLead.fullName ? `(${data.lastCapturedLead.fullName})` : ''} — ${data.lastCapturedLead.at}</div>`
    : '';
  box.innerHTML = `<div class="ok">✅ متصل به ${data.nokabinOrigin || 'nowcabin.ir'}</div><div>حالا در هر آگهی دیوار روی «اطلاعات تماس» کلیک کنید تا خودکار ثبت شود.</div>${lastHtml}`;
});
