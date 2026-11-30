(function () {
  function syncToken() {
    try {
      const token = localStorage.getItem('nokabin_ext_token');
      if (token) {
        chrome.runtime.sendMessage({
          type: 'NOKABIN_SAVE_TOKEN',
          token,
          origin: window.location.origin,
        });
      }
    } catch {}
  }

  syncToken();
  setTimeout(syncToken, 1500);

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data) return;
    if (event.data.type === 'NOKABIN_EXT_SYNC' && event.data.token) {
      chrome.runtime.sendMessage({
        type: 'NOKABIN_SAVE_TOKEN',
        token: event.data.token,
        origin: event.data.origin || window.location.origin,
      });
    }
  });
})();
