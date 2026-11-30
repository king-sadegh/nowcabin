chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'NOKABIN_SAVE_TOKEN') {
    chrome.storage.local.set(
      {
        nokabinOrigin: msg.origin || 'https://nowcabin.ir',
        nokabinToken: msg.token || '',
      },
      () => sendResponse({ ok: true })
    );
    return true;
  }

  if (msg.type === 'NOKABIN_CAPTURE_LEAD') {
    (async () => {
      try {
        const stored = await chrome.storage.local.get(['nokabinOrigin', 'nokabinToken']);
        const origin = (stored.nokabinOrigin || 'https://nowcabin.ir').replace(/\/+$/, '');
        const token = stored.nokabinToken || '';

        if (!token) {
          sendResponse({
            ok: false,
            error: 'ابتدا یک بار وارد پنل مدیریت نوکابین (تب استخراج مشاورین) شوید تا اتصال برقرار شود.',
          });
          return;
        }

        const res = await fetch(`${origin}/api/outreach/discovery/extension-capture`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Extension-Token': token,
          },
          body: JSON.stringify(msg.payload || {}),
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          sendResponse({ ok: false, error: data.error || `HTTP ${res.status}` });
          return;
        }

        await chrome.storage.local.set({
          lastCapturedLead: {
            phone: msg.payload?.phone || '',
            fullName: data.fullName || msg.payload?.fullName || '',
            at: new Date().toLocaleTimeString('fa-IR'),
          },
        });
        sendResponse({ ok: true, data });
      } catch (err) {
        sendResponse({ ok: false, error: err.message || 'خطا در ارتباط با سرور نوکابین' });
      }
    })();
    return true;
  }

  return false;
});
