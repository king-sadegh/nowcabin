(function () {
  const sentKeys = new Set();

  function toAsciiDigits(str) {
    const p = '۰۱۲۳۴۵۶۷۸۹';
    const a = '٠١٢٣٤٥٦٧٨٩';
    return String(str || '')
      .replace(/[۰-۹]/g, (d) => String(p.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String(a.indexOf(d)));
  }

  function normalizeIranMobile(raw) {
    const d = toAsciiDigits(raw).replace(/\D/g, '');
    if (d.startsWith('00989') && d.length === 14) return '0' + d.slice(4);
    if (d.startsWith('989') && d.length === 12) return '0' + d.slice(2);
    if (d.startsWith('9') && d.length === 10) return '0' + d;
    if (/^09\d{9}$/.test(d)) return d;
    return '';
  }

  function showToast(text, isError = false) {
    let el = document.getElementById('nokabin-divar-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'nokabin-divar-toast';
      el.style.cssText =
        'position:fixed;bottom:20px;left:20px;z-index:999999;padding:12px 16px;border-radius:10px;font-family:tahoma,sans-serif;font-size:13px;font-weight:bold;box-shadow:0 6px 20px rgba(0,0,0,0.22);direction:rtl;max-width:340px;line-height:1.6;';
      document.body.appendChild(el);
    }
    el.style.background = isError ? '#fee2e2' : '#166534';
    el.style.color = isError ? '#991b1b' : '#ffffff';
    el.style.border = isError ? '1px solid #fca5a5' : '1px solid #15803d';
    el.textContent = text;
    clearTimeout(el._hideTimer);
    el._hideTimer = setTimeout(() => el.remove(), 6500);
  }

  function extractLeadIdFromHash() {
    const m = String(window.location.hash || '').match(/nokabin_lead=(\d+)/);
    return m ? Number(m[1]) : 0;
  }

  function extractRevealedPhone() {
    const telLink = document.querySelector('a[href^="tel:"]');
    if (telLink) {
      const p = normalizeIranMobile(telLink.getAttribute('href').replace(/^tel:/i, ''));
      if (p) return p;
    }
    const candidates = Array.from(document.querySelectorAll('a, p, span, div'))
      .map((el) => (el.innerText || '').trim())
      .filter((t) => t.length >= 10 && t.length <= 24 && /^(?:\+98|09|۰۹)[0-9۰-۹\s\-]{8,16}$/.test(t));
    for (const c of candidates) {
      const p = normalizeIranMobile(c);
      if (p) return p;
    }
    return '';
  }

  function collectPageDetails() {
    const title = (document.querySelector('h1')?.innerText || document.title || '').trim();
    const descEls = Array.from(
      document.querySelectorAll('.kt-description-row__text, [class*="description-row"] p, [class*="description"] p')
    );
    const descriptionText = descEls.map((e) => (e.innerText || '').trim()).filter(Boolean).join('\n');

    const metaRows = [];
    for (const row of document.querySelectorAll('.kt-base-row, .kt-unexpandable-row')) {
      const labelEl = row.querySelector('.kt-base-row__title, .kt-unexpandable-row__title') || row.firstElementChild;
      const valueEl =
        row.querySelector('.kt-base-row__end, .kt-unexpandable-row__value') ||
        (row.children.length > 1 ? row.lastElementChild : null);
      const label = (labelEl?.innerText || '').trim();
      const value = (valueEl && valueEl !== labelEl ? valueEl.innerText || '' : '')
        .replace(/همهٔ?\s*[آا]گهی[\s\u200c]*ها[\s\S]*$/g, '')
        .trim();
      if (label && value && label.length <= 40 && value.length <= 80) {
        metaRows.push({ label, value });
      }
    }

    let cleanBodyText = '';
    try {
      const clone = document.body.cloneNode(true);
      clone
        .querySelectorAll('.kt-statement, .expandable-box, [role="tooltip"], [class*="copyRow"]')
        .forEach((el) => el.remove());
      cleanBodyText = (clone.innerText || '').slice(0, 12000);
    } catch {
      cleanBodyText = (document.body?.innerText || '').slice(0, 12000);
    }

    return {
      leadId: extractLeadIdFromHash(),
      listingUrl: `${window.location.origin}${window.location.pathname}`,
      listingTitle: title,
      descriptionText,
      metaRows,
      bodyText: cleanBodyText,
    };
  }

  function tryCapture() {
    const phone = extractRevealedPhone();
    if (!phone) return;

    const details = collectPageDetails();
    const key = `${details.listingUrl}|${phone}`;
    if (sentKeys.has(key)) return;
    sentKeys.add(key);

    chrome.runtime.sendMessage(
      {
        type: 'NOKABIN_CAPTURE_LEAD',
        payload: {
          ...details,
          phone,
        },
      },
      (resp) => {
        if (chrome.runtime.lastError) {
          sentKeys.delete(key);
          return;
        }
        if (resp && resp.ok) {
          const namePart = resp.data?.fullName ? ` (${resp.data.fullName})` : '';
          showToast(`✅ شماره ${phone}${namePart} در نوکابین ذخیره و به صف ارسال اضافه شد!`);
        } else {
          showToast(`❌ خطای نوکابین: ${resp?.error || 'نامشخص'}`, true);
        }
      }
    );
  }

  const observer = new MutationObserver(() => {
    tryCapture();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  document.addEventListener('click', () => {
    setTimeout(tryCapture, 500);
    setTimeout(tryCapture, 1500);
  });

  setTimeout(tryCapture, 1000);
})();
