(function () {
  const shownForKey = new Set();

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

  function cleanAgency(raw) {
    return String(raw || '')
      .replace(/همهٔ?[\s\u200c]*[آا]گهی[\s\S]*$/g, '')
      .replace(/(?:پروفایل\s*مشاور\s*املاک|فعالیت\s*از|مشاهده\s*همه|تایید\s*هویت)[\s\S]*$/g, '')
      .replace(/[\s|،,]+$/, '')
      .trim();
  }

  function cleanAgentName(raw) {
    if (!raw) return '';
    let s = String(raw)
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/^[\s:*•▪♦⚜✅🔹🔸👈⬅\-–—/|«»()\[\]،,]+/, '');
    s = s.split(/[\n\r|،,;()«»\[\]<>0-9۰-۹٠-٩+*•▪♦⚜✅🔹🔸📞📱☎️/\\:]/)[0] || '';
    s = s.replace(/[^\u0600-\u06FF\u200c\s\-]/g, ' ').replace(/\-+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    const stop = new Set([
      'املاک', 'مسکن', 'دپارتمان', 'هلدینگ', 'گروه', 'آژانس', 'مشاورین', 'مشاور', 'کارشناس',
      'مدیریت', 'پاسخگویی', 'پاسخگو', 'تماس', 'تلفن', 'شماره', 'همراه', 'ساعت', 'الی', 'تا',
      'در', 'با', 'از', 'به', 'منطقه', 'محله', 'فعالیت', 'پروفایل', 'دیوار', 'آگهی', 'کپی',
    ]);
    const forbidden = new Set([
      'درخواست', 'بیعانه', 'کلاهبرداری', 'پرداخت', 'امن', 'نشانه‌های', 'نشانه', 'فول', 'امکانات',
      'کلید', 'نخورده', 'نوساز', 'بازسازی', 'سند', 'آپارتمان', 'اپارتمان', 'فروش', 'اجاره',
      'مجرد', 'خانواده', 'زوج', 'شخصی', 'تخصصی', 'ملکی', 'همه', 'ساعته', 'روز', 'شب', 'تهران',
    ]);
    const fillers = new Set(['جناب', 'سرکار', 'همکار', 'گرامی', 'عزیز', 'محترم', 'ارادتمند', 'شما']);
    let tokens = s.split(' ').filter(Boolean);
    while (tokens.length && fillers.has(tokens[0])) tokens.shift();
    const kept = [];
    for (const t of tokens) {
      if (stop.has(t)) break;
      kept.push(t);
      if (kept.length >= 3) break;
    }
    while (kept.length && fillers.has(kept[kept.length - 1])) kept.pop();
    if (!kept.length || kept.length > 3) return '';
    for (const t of kept) {
      if (forbidden.has(t) || t.length < 2) return '';
    }
    const res = kept.join(' ').trim();
    return res.length >= 3 && res.length <= 32 ? res : '';
  }

  function guessAgentName(descriptionText, metaRows) {
    if (Array.isArray(metaRows)) {
      for (const row of metaRows) {
        if (/^(?:مشاور(?:\s+املاک)?|نام\s+مشاور|کارشناس(?:\s+فروش)?|آگهی‌دهنده)$/.test(row.label) &&
            !/فعالیت از|پروفایل|همه/.test(row.value)) {
          const c = cleanAgentName(row.value);
          if (c) return c;
        }
      }
    }
    const text = toAsciiDigits(descriptionText || '').replace(/ي/g, 'ی').replace(/ك/g, 'ک');
    const patterns = [
      /(?:مشاور|کارشناس|ارادتمند|همراه\s+شما|پاسخگوی\s+شما)[^\n:|\-–—/👈⬅]{0,36}[:|\-–—/👈⬅]+\s*([^\n]{2,42})/g,
      /(?:مشاور(?:\s+و\s+همراه|\s+ملکی|\s+امور\s+ملکی|\s+تخصصی|\s+فروش)*|کارشناس(?:\s+فروش|\s+ملکی|\s+تخصصی)*|ارادتمند)\s+شما(?:\s+از\s+تماس\s+تا\s+تحویل)?\s+([^\n:|\-–—/]{2,36})/g,
    ];
    for (const rx of patterns) {
      let m;
      while ((m = rx.exec(text)) !== null) {
        const c = cleanAgentName(m[1]);
        if (c) return c;
      }
    }
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      const hm = lines[i].match(/(?:^|[\s|،,/()\-–—:])((?:مهندس|آقای|خانم|دکتر)\s+[\u0600-\u06FF\u200c]{2,15}(?:\s+[\u0600-\u06FF\u200c]{2,15})?)/);
      if (hm) {
        const c = cleanAgentName(hm[1]);
        if (c) return c;
      }
    }
    return '';
  }

  function guessAgencyName(metaRows, bodyText) {
    if (Array.isArray(metaRows)) {
      for (const row of metaRows) {
        if (/^(?:آژانس\s+املاک|دفتر\s+املاک|دپارتمان)$/.test(row.label)) {
          const v = cleanAgency(row.value);
          if (v && !/فعالیت از/.test(v)) return v.startsWith('املاک') || v.startsWith('مسکن') ? v : `املاک ${v}`;
        }
      }
    }
    const m = String(bodyText || '').match(/پروفایل مشاور املاک\s*\n+\s*([^\n|]{2,40})/);
    if (m && m[1]) return cleanAgency(m[1]);
    return '';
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
    for (const pt of document.querySelectorAll('.kt-page-title')) {
      const sub = (pt.querySelector('.kt-page-title__subtitle')?.innerText || '').trim();
      const ttl = (pt.querySelector('.kt-page-title__title')?.innerText || '').trim();
      if (ttl && /مشاور\s*املاک|فعالیت\s*از/.test(sub)) {
        metaRows.push({ label: 'مشاور', value: ttl });
      }
    }
    for (const row of document.querySelectorAll('.kt-base-row, .kt-unexpandable-row')) {
      const labelEl = row.querySelector('.kt-base-row__title, .kt-unexpandable-row__title') || row.firstElementChild;
      const valueEl =
        row.querySelector('.kt-base-row__end, .kt-unexpandable-row__value') ||
        (row.children.length > 1 ? row.lastElementChild : null);
      const label = (labelEl?.innerText || '').trim();
      const value = cleanAgency(valueEl && valueEl !== labelEl ? valueEl.innerText || '' : '');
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

  function openCaptureModal(details, phone) {
    const existing = document.getElementById('nokabin-capture-modal');
    if (existing) existing.remove();

    const defaultName = guessAgentName(details.descriptionText || details.bodyText, details.metaRows);
    const defaultAgency = guessAgencyName(details.metaRows, details.bodyText);

    const card = document.createElement('div');
    card.id = 'nokabin-capture-modal';
    card.style.cssText = [
      'position:fixed',
      'bottom:20px',
      'left:20px',
      'z-index:2147483647',
      'width:330px',
      'background:#ffffff',
      'border:2px solid #16a34a',
      'border-radius:14px',
      'box-shadow:0 12px 32px rgba(0,0,0,0.24)',
      'padding:14px',
      'font-family:tahoma,arial,sans-serif',
      'direction:rtl',
      'color:#1c1917',
    ].join(';');

    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong style="font-size:13px;color:#166534;">🧩 ثبت مشاور دیوار در نوکابین</strong>
        <button type="button" id="nkCloseBtn" style="border:none;background:#f3f4f6;border-radius:6px;padding:3px 8px;cursor:pointer;font-size:12px;">✖</button>
      </div>
      <div style="display:flex;flex-direction:column;gap:8px;font-size:12px;">
        <div>
          <label style="display:block;margin-bottom:3px;font-weight:bold;">نام مشاور (قابل ویرایش):</label>
          <input id="nkFullName" type="text" placeholder="مثلاً: مهندس کرمی" style="width:100%;box-sizing:border-box;padding:7px;border:1px solid #d6d3d1;border-radius:8px;font-family:inherit;font-size:12px;" />
        </div>
        <div>
          <label style="display:block;margin-bottom:3px;font-weight:bold;">شماره موبایل:</label>
          <input id="nkPhone" type="tel" dir="ltr" style="width:100%;box-sizing:border-box;padding:7px;border:1px solid #d6d3d1;border-radius:8px;font-family:inherit;font-size:12px;" />
        </div>
        <div>
          <label style="display:block;margin-bottom:3px;font-weight:bold;">نام دفتر املاک (اختیاری):</label>
          <input id="nkAgency" type="text" placeholder="مثلاً: املاک ایوان" style="width:100%;box-sizing:border-box;padding:7px;border:1px solid #d6d3d1;border-radius:8px;font-family:inherit;font-size:12px;" />
        </div>
        <div id="nkStatusMsg" style="font-size:11px;min-height:16px;"></div>
        <button type="button" id="nkSubmitBtn" style="background:#16a34a;color:#fff;border:none;border-radius:8px;padding:9px;font-weight:bold;cursor:pointer;font-family:inherit;font-size:13px;">
          ✅ تایید و ثبت در نوکابین
        </button>
      </div>
    `;

    document.body.appendChild(card);
    const nameEl = card.querySelector('#nkFullName');
    const phoneEl = card.querySelector('#nkPhone');
    const agencyEl = card.querySelector('#nkAgency');
    const statusEl = card.querySelector('#nkStatusMsg');
    const submitBtn = card.querySelector('#nkSubmitBtn');

    nameEl.value = defaultName;
    phoneEl.value = phone;
    agencyEl.value = defaultAgency;

    card.querySelector('#nkCloseBtn').addEventListener('click', () => card.remove());

    submitBtn.addEventListener('click', () => {
      const editedPhone = normalizeIranMobile(phoneEl.value);
      if (!editedPhone) {
        statusEl.style.color = '#b91c1c';
        statusEl.textContent = 'لطفاً شماره موبایل معتبر وارد کنید (09...).';
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = 'در حال ثبت...';
      statusEl.textContent = '';

      chrome.runtime.sendMessage(
        {
          type: 'NOKABIN_CAPTURE_LEAD',
          payload: {
            ...details,
            phone: editedPhone,
            fullName: nameEl.value.trim(),
            agencyName: agencyEl.value.trim(),
          },
        },
        (resp) => {
          submitBtn.disabled = false;
          submitBtn.textContent = '✅ تایید و ثبت در نوکابین';
          if (chrome.runtime.lastError) {
            statusEl.style.color = '#b91c1c';
            statusEl.textContent = chrome.runtime.lastError.message || 'خطا در ارتباط با اکستنشن';
            return;
          }
          if (resp && resp.ok) {
            statusEl.style.color = '#166534';
            statusEl.textContent = `✅ با موفقیت در نوکابین ثبت شد (${editedPhone})!`;
            setTimeout(() => card.remove(), 2200);
          } else {
            statusEl.style.color = '#b91c1c';
            statusEl.textContent = `❌ ${resp?.error || 'خطا در ثبت'}`;
          }
        }
      );
    });
  }

  function tryShowCaptureForm() {
    const phone = extractRevealedPhone();
    if (!phone) return;

    const details = collectPageDetails();
    const key = `${details.listingUrl}|${phone}`;
    if (shownForKey.has(key)) return;
    shownForKey.add(key);

    openCaptureModal(details, phone);
  }

  const observer = new MutationObserver(() => {
    tryShowCaptureForm();
  });
  observer.observe(document.body, { childList: true, subtree: true });

  document.addEventListener('click', () => {
    setTimeout(tryShowCaptureForm, 500);
    setTimeout(tryShowCaptureForm, 1500);
  });

  setTimeout(tryShowCaptureForm, 1000);
})();
