// NoKabin Outreach Bot Admin Module (WhatsApp + Bale Web + Smart Rule Responder + 2000 Contacts CRM)
(function () {
  const OUTREACH_STATUS_LABELS = {
    queued: 'در صف ارسال',
    sent: 'ارسال‌شده',
    replied: 'پاسخ داده',
    registered: 'ثبت‌شده (همکار)',
    opted_out: 'لغو / عدم تمایل',
    failed: 'خطا در ارسال',
    skipped: 'فاقد حساب',
  };

  let activeSubTab = 'inbox'; // inbox | connections | import | settings
  let activeContactFilter = 'all';
  let contactSearchQuery = '';
  let selectedContactId = null;
  let activeChatChannel = 'whatsapp';

  window.renderOutreachAdminTab = async function renderOutreachAdminTab(container) {
    const { escapeHtml, toPersianDigits, showToast, apiFetch } = window.NoKabin;

    container.innerHTML = `<div class="card" style="text-align:center; padding:28px;">در حال بارگذاری مرکز مدیریت ربات بله و واتس‌اپ...</div>`;

    try {
      const overview = await apiFetch('/api/outreach/overview');
      const { connections, campaigns, stats, settings } = overview;

      const waAccounts = connections.whatsappAccounts || [connections.whatsapp];
      const baleAccounts = connections.baleAccounts || [connections.bale];
      const waConnectedCount = waAccounts.filter((a) => a.status === 'connected').length;
      const baleConnectedCount = baleAccounts.filter((a) => a.status === 'connected').length;

      const waConn = connections.whatsapp;
      const baleConn = connections.bale;

      const waBadgeColor =
        waConnectedCount > 0
          ? 'background:#dcfce7; color:#166534;'
          : waConn.status === 'qr_ready'
          ? 'background:#fef9c3; color:#854d0e;'
          : 'background:#fee2e2; color:#991b1b;';

      const baleBadgeColor =
        baleConnectedCount > 0
          ? 'background:#dcfce7; color:#166534;'
          : baleConn.status === 'otp_required' || baleConn.status === 'login_required'
          ? 'background:#fef9c3; color:#854d0e;'
          : 'background:#fee2e2; color:#991b1b;';

      const waStatusText =
        waConnectedCount > 0
          ? `${toPersianDigits(waConnectedCount)} از ${toPersianDigits(waAccounts.length)} خط متصل`
          : waConn.status === 'qr_ready'
          ? 'آماده اسکن QR Code'
          : waConn.status === 'connecting'
          ? 'در حال اتصال...'
          : 'قطع';

      const baleStatusText =
        baleConnectedCount > 0
          ? `${toPersianDigits(baleConnectedCount)} از ${toPersianDigits(baleAccounts.length)} خط متصل`
          : baleConn.status === 'otp_required'
          ? 'منتظر کد تایید بله'
          : baleConn.status === 'login_required'
          ? 'منتظر ورود شماره بله'
          : baleConn.status === 'launching'
          ? 'در حال باز کردن مرورگر...'
          : 'قطع';

      const isAlternating = settings.splitMode !== 'both_independent';

      container.innerHTML = `
        <!-- Top Status Bar for Dual Campaigns & Multi-Account -->
        <div class="kpi-grid" style="margin-bottom: 18px;">
          <div class="kpi-card" style="border-right: 4px solid #16a34a;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <small>کمپین واتس‌اپ (${toPersianDigits(waAccounts.length)} خط)</small>
              <span class="tag" style="${waBadgeColor} font-size:0.74rem;">${escapeHtml(waStatusText)}</span>
            </div>
            <strong style="font-size:1.1rem; margin-top:6px;">
              امروز: ${toPersianDigits(campaigns.whatsapp.sentToday)} / ${toPersianDigits(campaigns.whatsapp.effectiveDailyCap)} پیام
            </strong>
            <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:4px;">
              در صف: ${toPersianDigits(stats.whatsapp.queued)} | ارسال‌شده: ${toPersianDigits(stats.whatsapp.sent + stats.whatsapp.replied + stats.whatsapp.registered)} | پاسخ‌داده: ${toPersianDigits(stats.whatsapp.replied + stats.whatsapp.registered)}
            </div>
            <div style="margin-top:10px; display:flex; gap:6px;">
              <button type="button" class="btn btn-sm ${campaigns.whatsapp.enabled ? 'btn-danger' : 'btn-primary'}" id="toggleWaCampaignBtn">
                ${campaigns.whatsapp.enabled ? '⏸ توقف کمپین واتس‌اپ' : '▶ شروع کمپین واتس‌اپ'}
              </button>
            </div>
          </div>

          <div class="kpi-card" style="border-right: 4px solid #0284c7;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <small>کمپین پیام‌رسان بله (${toPersianDigits(baleAccounts.length)} خط)</small>
              <span class="tag" style="${baleBadgeColor} font-size:0.74rem;">${escapeHtml(baleStatusText)}</span>
            </div>
            <strong style="font-size:1.1rem; margin-top:6px;">
              امروز: ${toPersianDigits(campaigns.bale.sentToday)} / ${toPersianDigits(campaigns.bale.effectiveDailyCap)} پیام
            </strong>
            <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:4px;">
              در صف: ${toPersianDigits(stats.bale.queued)} | ارسال‌شده: ${toPersianDigits(stats.bale.sent + stats.bale.replied + stats.bale.registered)} | پاسخ‌داده: ${toPersianDigits(stats.bale.replied + stats.bale.registered)}
            </div>
            <div style="margin-top:10px; display:flex; gap:6px;">
              <button type="button" class="btn btn-sm ${campaigns.bale.enabled ? 'btn-danger' : 'btn-primary'}" id="toggleBaleCampaignBtn">
                ${campaigns.bale.enabled ? '⏸ توقف کمپین بله' : '▶ شروع کمپین بله'}
              </button>
            </div>
          </div>

          <div class="kpi-card" style="border-right: 4px solid #dc2626;">
            <small>موارد جدی (نیازمند ورود شما 🔴)</small>
            <strong style="color:#dc2626; font-size:1.45rem;">${toPersianDigits(stats.seriousCount)} مشاور</strong>
            <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:4px;">
              هشدار خودکار به: <span class="ltr">${escapeHtml(settings.adminAlertPhone)}</span>
            </div>
            <div style="margin-top:8px;">
              <button type="button" class="btn btn-outline btn-sm" id="filterSeriousQuickBtn">نمایش موارد جدی</button>
            </div>
          </div>

          <div class="kpi-card">
            <small>کل بانک شماره مشاورین املاک</small>
            <strong style="font-size:1.35rem;">${toPersianDigits(stats.totalContacts)} شماره</strong>
            <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:4px;">
              توزیع: <strong>${isAlternating ? 'یکی در میان (بله ↔ واتس‌اپ) ✅' : 'مستقل'}</strong> | پاسخ خودکار: ${settings.autoReplyEnabled ? 'فعال ✅' : 'غیرفعال'}
            </div>
          </div>
        </div>

        <!-- Sub-Navigation Tabs -->
        <div class="panel-tabs" style="margin-bottom: 16px;">
          <button type="button" class="panel-tab ${activeSubTab === 'inbox' ? 'active' : ''}" data-outreach-sub="inbox">
            💬 صندوق گفتگوها و لیست مشاورین (${toPersianDigits(stats.totalContacts)})
            ${stats.seriousCount > 0 ? `<span class="tag" style="background:#fee2e2; color:#b91c1c; margin-right:6px;">${toPersianDigits(stats.seriousCount)} جدی</span>` : ''}
          </button>
          <button type="button" class="panel-tab ${activeSubTab === 'discovery' ? 'active' : ''}" data-outreach-sub="discovery">
            🕵️ استخراج خودکار مشاورین شمال تهران (دیوار + وب)
          </button>
          <button type="button" class="panel-tab ${activeSubTab === 'connections' ? 'active' : ''}" data-outreach-sub="connections">
            🔌 اتصال واتس‌اپ (QR) و بله وب
          </button>
          <button type="button" class="panel-tab ${activeSubTab === 'import' ? 'active' : ''}" data-outreach-sub="import">
            📥 ورود لیست ۲۰۰۰ شماره (اکسل / CSV)
          </button>
          <button type="button" class="panel-tab ${activeSubTab === 'settings' ? 'active' : ''}" data-outreach-sub="settings">
            ⚙️ تنظیمات ضد مسدودی، متن دعوت و قوانین پاسخ‌گو
          </button>
        </div>

        <div id="outreachSubContent"></div>
      `;

      container.querySelectorAll('[data-outreach-sub]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeSubTab = btn.dataset.outreachSub;
          renderOutreachAdminTab(container);
        });
      });

      document.getElementById('toggleWaCampaignBtn')?.addEventListener('click', async () => {
        try {
          const next = !campaigns.whatsapp.enabled;
          await apiFetch('/api/outreach/settings', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ waCampaignEnabled: next }),
          });
          showToast(next ? 'کمپین ارسال واتس‌اپ فعال شد.' : 'کمپین ارسال واتس‌اپ متوقف شد.', 'success');
          renderOutreachAdminTab(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      document.getElementById('toggleBaleCampaignBtn')?.addEventListener('click', async () => {
        try {
          const next = !campaigns.bale.enabled;
          await apiFetch('/api/outreach/settings', {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ baleCampaignEnabled: next }),
          });
          showToast(next ? 'کمپین ارسال بله فعال شد.' : 'کمپین ارسال بله متوقف شد.', 'success');
          renderOutreachAdminTab(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      document.getElementById('filterSeriousQuickBtn')?.addEventListener('click', () => {
        activeSubTab = 'inbox';
        activeContactFilter = 'serious';
        renderOutreachAdminTab(container);
      });

      const subContainer = document.getElementById('outreachSubContent');
      if (activeSubTab === 'inbox') {
        await renderInboxSubTab(subContainer, container, overview);
      } else if (activeSubTab === 'discovery') {
        await renderDiscoverySubTab(subContainer, container);
      } else if (activeSubTab === 'connections') {
        renderConnectionsSubTab(subContainer, container, overview);
      } else if (activeSubTab === 'import') {
        renderImportSubTab(subContainer, container, overview);
      } else if (activeSubTab === 'settings') {
        renderSettingsSubTab(subContainer, container, overview);
      }
    } catch (err) {
      container.innerHTML = `<div class="card"><div class="info-banner" style="color:var(--accent-danger);">خطا در بارگذاری بخش ربات: ${escapeHtml(err.message)}</div></div>`;
    }
  };

  // ---------------- 1. INBOX & CONTACTS CRM SUB-TAB ----------------
  async function renderInboxSubTab(subContainer, rootContainer, overview) {
    const { escapeHtml, toPersianDigits, showToast, apiFetch } = window.NoKabin;

    const query = new URLSearchParams({
      filter: activeContactFilter,
      search: contactSearchQuery,
      limit: '150',
    });
    const listData = await apiFetch(`/api/outreach/contacts?${query.toString()}`);
    const contacts = listData.contacts || [];

    if (!selectedContactId && contacts.length > 0) {
      selectedContactId = contacts[0].id;
    }

    subContainer.innerHTML = `
      <div class="card" style="margin-bottom: 16px; padding: 14px;">
        <div style="display:flex; flex-wrap:wrap; gap:10px; justify-content:space-between; align-items:center;">
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            ${[
              ['all', 'همه مخاطبین'],
              ['serious', '🔴 موارد جدی'],
              ['unread', 'پیام خوانده‌نشده'],
              ['replied', 'پاسخ‌داده‌ها'],
              ['registered', 'همکاران ثبت‌شده'],
              ['wa_queued', 'در صف واتس‌اپ'],
              ['bale_queued', 'در صف بله'],
              ['failed', 'خطاها'],
            ]
              .map(
                ([key, label]) => `
              <button type="button" class="btn btn-sm ${activeContactFilter === key ? 'btn-primary' : 'btn-outline'}" data-filter-btn="${key}">
                ${label}
              </button>
            `
              )
              .join('')}
          </div>

          <form id="outreachSearchForm" style="display:flex; gap:6px; align-items:center;">
            <input type="text" id="outreachSearchInput" value="${escapeHtml(contactSearchQuery)}" placeholder="جستجوی شماره، نام یا منطقه..." style="padding:6px 10px; border:1px solid var(--border-medium); border-radius:8px; width:220px;" />
            <button type="submit" class="btn btn-outline btn-sm">جستجو</button>
          </form>
        </div>
      </div>

      <div style="display:grid; grid-template-columns: minmax(300px, 380px) 1fr; gap:16px; align-items:start;">
        <!-- Contacts List Sidebar -->
        <div class="card" style="padding:12px; max-height:660px; overflow-y:auto;">
          <div style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:10px; display:flex; justify-content:space-between;">
            <span>نتایج: <strong>${toPersianDigits(listData.total)}</strong> مشاور</span>
            ${
              activeContactFilter === 'failed'
                ? `<button type="button" class="btn btn-outline btn-sm" id="resetFailedContactsBtn" style="padding:2px 8px; font-size:0.75rem;">تلاش مجدد همه</button>`
                : ''
            }
          </div>

          ${
            contacts.length === 0
              ? `<div class="info-banner gold" style="font-size:0.85rem;">
                  هیچ مشاوری در این فیلتر یافت نشد. از تب «ورود لیست ۲۰۰۰ شماره» مخاطبین را اضافه کنید.
                 </div>`
              : `<div style="display:flex; flex-direction:column; gap:8px;">
                  ${contacts
                    .map((c) => {
                      const isSel = c.id === selectedContactId;
                      return `
                        <div data-select-contact="${c.id}" style="cursor:pointer; padding:10px 12px; border-radius:10px; border:1px solid ${
                        isSel ? 'var(--accent-gold-dark)' : c.is_serious ? '#fca5a5' : 'var(--border-light)'
                      }; background:${isSel ? '#fef9c333' : c.is_serious ? '#fef2f2' : 'var(--bg-canvas)'};">
                          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                            <strong style="font-size:0.9rem;">${escapeHtml(c.full_name || 'مشاور املاک')}</strong>
                            <div style="display:flex; align-items:center; gap:6px;">
                              <span class="ltr" style="font-size:0.8rem; color:var(--text-secondary);">${escapeHtml(c.phone)}</span>
                              <button type="button" class="btn btn-outline btn-sm delete-contact-quick-btn" data-delete-contact="${c.id}" title="حذف این شماره" style="padding:1px 6px; font-size:0.72rem; color:#b91c1c; border-color:#fecaca;">🗑</button>
                            </div>
                          </div>
                          <div style="font-size:0.76rem; color:var(--text-secondary); margin-top:2px;">
                            ${escapeHtml(c.agency_name || 'دفتر املاک')} — ${escapeHtml(c.district || '')}
                          </div>
                          <div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:6px;">
                            <span class="tag" style="background:var(--accent-wa-soft); color:var(--accent-wa); font-size:0.7rem;">
                              واتس‌اپ: ${OUTREACH_STATUS_LABELS[c.wa_status] || c.wa_status}
                            </span>
                            <span class="tag" style="background:var(--accent-bale-soft); color:var(--accent-bale); font-size:0.7rem;">
                              بله: ${OUTREACH_STATUS_LABELS[c.bale_status] || c.bale_status}
                            </span>
                            ${
                              c.is_serious
                                ? `<span class="tag" style="background:#dc2626; color:#fff; font-size:0.7rem;">🔴 مورد جدی</span>`
                                : ''
                            }
                            ${
                              c.bot_paused
                                ? `<span class="tag" style="background:#e5e7eb; color:#374151; font-size:0.7rem;">ربات متوقف (مدیریت)</span>`
                                : ''
                            }
                            ${
                              c.unread_count > 0
                                ? `<span class="tag" style="background:#2563eb; color:#fff; font-size:0.7rem;">${toPersianDigits(c.unread_count)} جدید</span>`
                                : ''
                            }
                          </div>
                          ${
                            c.last_message_body
                              ? `<div style="font-size:0.76rem; color:var(--text-muted); margin-top:6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                                  ${c.last_message_direction === 'inbound' ? '📩 ' : '📤 '}${escapeHtml(c.last_message_body)}
                                 </div>`
                              : ''
                          }
                        </div>
                      `;
                    })
                    .join('')}
                 </div>`
          }
        </div>

        <!-- Active Conversation View -->
        <div class="card" id="outreachThreadPane" style="min-height: 520px;">
          <div style="text-align:center; color:var(--text-secondary); padding:40px;">یک مشاور را از لیست سمت راست انتخاب کنید.</div>
        </div>
      </div>
    `;

    subContainer.querySelectorAll('[data-filter-btn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeContactFilter = btn.dataset.filterBtn;
        selectedContactId = null;
        renderInboxSubTab(subContainer, rootContainer, overview);
      });
    });

    document.getElementById('outreachSearchForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      contactSearchQuery = document.getElementById('outreachSearchInput').value.trim();
      selectedContactId = null;
      renderInboxSubTab(subContainer, rootContainer, overview);
    });

    document.getElementById('resetFailedContactsBtn')?.addEventListener('click', async () => {
      try {
        await apiFetch('/api/outreach/contacts/reset-failed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ channel: 'both' }),
        });
        showToast('تمام شماره‌های ناموفق دوباره در صف قرار گرفتند.', 'success');
        renderOutreachAdminTab(rootContainer);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    subContainer.querySelectorAll('.delete-contact-quick-btn').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        e.stopPropagation();
        const id = Number(btn.dataset.deleteContact);
        if (!confirm('آیا از حذف این مخاطب از لیست اطمینان دارید؟')) return;
        try {
          await apiFetch(`/api/outreach/contacts/${id}`, { method: 'DELETE' });
          if (selectedContactId === id) selectedContactId = null;
          showToast('مخاطب حذف شد.', 'info');
          renderOutreachAdminTab(rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    subContainer.querySelectorAll('[data-select-contact]').forEach((el) => {
      el.addEventListener('click', () => {
        selectedContactId = Number(el.dataset.selectContact);
        renderInboxSubTab(subContainer, rootContainer, overview);
      });
    });

    if (selectedContactId) {
      await renderContactThreadPane(
        document.getElementById('outreachThreadPane'),
        selectedContactId,
        subContainer,
        rootContainer,
        overview
      );
    }
  }

  async function renderContactThreadPane(pane, contactId, subContainer, rootContainer, overview) {
    const { escapeHtml, toPersianDigits, showToast, apiFetch } = window.NoKabin;
    try {
      const data = await apiFetch(`/api/outreach/contacts/${contactId}/messages`);
      const { contact, messages } = data;
      const publicOrigin = /localhost|127\.0\.0\.1|^\d+\.\d+\.\d+\.\d+/i.test(window.location.hostname)
        ? 'https://nowcabin.ir'
        : window.location.origin;
      const refUrl = `${publicOrigin}/?ref=${encodeURIComponent(contact.phone)}`;

      pane.innerHTML = `
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:flex-start; gap:12px; padding-bottom:14px; border-bottom:1px solid var(--border-light);">
          <div>
            <div style="display:flex; align-items:center; gap:8px;">
              <h3 style="font-size:1.12rem; font-weight:900;">${escapeHtml(contact.full_name || 'مشاور املاک')}</h3>
              <span class="ltr" style="font-weight:700; color:var(--accent-gold-dark);">${escapeHtml(contact.phone)}</span>
              ${
                contact.is_serious
                  ? `<span class="tag" style="background:#dc2626; color:#fff;">🔴 مورد جدی (${escapeHtml(contact.serious_reason || 'نیازمند پیگیری')})</span>`
                  : ''
              }
            </div>
            <div style="font-size:0.82rem; color:var(--text-secondary); margin-top:4px;">
              دفتر: <strong>${escapeHtml(contact.agency_name || '-')}</strong> | منطقه: <strong>${escapeHtml(contact.district || '-')}</strong> |
              لینک دعوت اختصاصی: <a href="${escapeHtml(refUrl)}" target="_blank" class="ltr" style="color:var(--accent-olive); text-decoration:underline;">${escapeHtml(refUrl)}</a>
            </div>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            <button type="button" class="btn btn-outline btn-sm" id="toggleBotPauseBtn">
              ${contact.bot_paused ? '🤖 فعال‌سازی مجدد پاسخ‌گوی خودکار' : '⏸ توقف ربات (ورود مستقیم شما)'}
            </button>
            <button type="button" class="btn btn-outline btn-sm" id="toggleSeriousBtn">
              ${contact.is_serious ? 'خروج از حالت جدی' : '🔴 علامت به عنوان مورد جدی'}
            </button>
            <button type="button" class="btn btn-gold btn-sm" id="registerAgentNowBtn">
              ✅ ثبت در پنل مشاورین همکار
            </button>
          </div>
        </div>

        <!-- Messages History -->
        <div id="threadMessagesScroll" style="height: 330px; overflow-y:auto; padding: 14px 6px; display:flex; flex-direction:column; gap:10px; background:var(--bg-canvas); border-radius:10px; margin:14px 0;">
          ${
            messages.length === 0
              ? `<div style="text-align:center; color:var(--text-muted); margin:auto;">
                  هنوز پیامی برای این مشاور ارسال یا دریافت نشده است. می‌توانید همین الان پیام دعوت یا پیام دلخواه را ارسال کنید.
                 </div>`
              : messages
                  .map((m) => {
                    const isOut = m.direction === 'outbound';
                    const chBadge =
                      m.channel === 'bale'
                        ? `<span class="tag" style="background:var(--accent-bale-soft); color:var(--accent-bale); font-size:0.68rem;">بله</span>`
                        : `<span class="tag" style="background:var(--accent-wa-soft); color:var(--accent-wa); font-size:0.68rem;">واتس‌اپ</span>`;
                    const senderLabel =
                      m.sender_type === 'campaign'
                        ? 'ارسال کمپین دعوت'
                        : m.sender_type === 'bot'
                        ? `پاسخ خودکار هوشمند (${m.matched_rule || 'قانون'})`
                        : m.sender_type === 'admin'
                        ? 'پاسخ مستقیم مدیریت'
                        : 'پیام مشاور املاک';
                    return `
                      <div style="align-self:${isOut ? 'flex-start' : 'flex-end'}; max-width:82%; background:${
                      isOut ? '#f0fdf4' : '#ffffff'
                    }; border:1px solid ${isOut ? '#bbf7d0' : 'var(--border-medium)'}; border-radius:12px; padding:10px 14px;">
                        <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:4px; font-size:0.73rem; color:var(--text-secondary);">
                          <span>${chBadge} <strong>${escapeHtml(senderLabel)}</strong></span>
                          <span class="ltr">${escapeHtml(m.created_at || '')}</span>
                        </div>
                        <div style="white-space:pre-wrap; font-size:0.88rem; line-height:1.65;">${escapeHtml(m.body)}</div>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>

        <!-- Direct Reply Composer -->
        <form id="adminDirectSendForm" style="border-top:1px solid var(--border-light); padding-top:12px;">
          <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
            <div style="display:flex; align-items:center; gap:8px; font-size:0.84rem;">
              <strong>ارسال پیام در:</strong>
              <label style="cursor:pointer;">
                <input type="radio" name="sendChannel" value="whatsapp" ${activeChatChannel === 'whatsapp' ? 'checked' : ''} /> واتس‌اپ
              </label>
              <label style="cursor:pointer;">
                <input type="radio" name="sendChannel" value="bale" ${activeChatChannel === 'bale' ? 'checked' : ''} /> پیام‌رسان بله
              </label>
            </div>
            <div style="display:flex; gap:6px;">
              <button type="button" class="btn btn-outline btn-sm" id="insertInviteTemplateBtn">درج متن دعوت همکاری</button>
              <button type="button" class="btn btn-outline btn-sm" id="insertRefLinkBtn">درج لینک اختصاصی مشاور</button>
            </div>
          </div>
          <div style="display:flex; gap:8px;">
            <textarea id="directSendTextarea" rows="3" placeholder="متن پیام خود را برای ارسال مستقیم در واتس‌اپ یا بله بنویسید..." style="flex:1; padding:10px; border:1px solid var(--border-medium); border-radius:8px;"></textarea>
            <button type="submit" class="btn btn-primary" style="align-self:stretch; padding:0 22px;">ارسال پیام</button>
          </div>
        </form>

        <!-- Built-in Simulator to test smart auto-responder on this contact -->
        <details style="margin-top:14px; padding-top:10px; border-top:1px dashed var(--border-medium); font-size:0.83rem;">
          <summary style="cursor:pointer; color:var(--text-secondary); font-weight:700;">
            🧪 شبیه‌ساز پاسخ مشاور (تست عملکرد پاسخ‌گوی خودکار و تشخیص موارد جدی بدون نیاز به گوشی)
          </summary>
          <form id="simulateInboundForm" style="margin-top:10px; display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
            <input type="text" id="simulateInboundInput" placeholder="مثال: «شرایط پورسانت چنده؟» یا «یه مشتری دارم برای بازدید نیاوران»..." style="flex:1; min-width:240px; padding:8px; border:1px solid var(--border-medium); border-radius:8px;" />
            <button type="submit" class="btn btn-outline btn-sm">شبیه‌سازی دریافت پیام از این مشاور</button>
          </form>
        </details>
      `;

      const scrollEl = document.getElementById('threadMessagesScroll');
      if (scrollEl) scrollEl.scrollTop = scrollEl.scrollHeight;

      pane.querySelectorAll('input[name="sendChannel"]').forEach((r) => {
        r.addEventListener('change', () => {
          activeChatChannel = r.value;
        });
      });

      const formatDistrictLabelClient = (d) => {
        const s = String(d || '').trim() || 'تهران';
        return /^[0-9۰-۹]+$/.test(s) ? `منطقه ${s}` : s;
      };

      document.getElementById('insertRefLinkBtn')?.addEventListener('click', () => {
        const ta = document.getElementById('directSendTextarea');
        const dLabel = formatDistrictLabelClient(contact.district);
        const greet = contact.full_name
          ? `سلام ${contact.full_name}، مشاور محترم ${dLabel}`
          : `سلام مشاور محترم ${dLabel}`;
        ta.value =
          (ta.value ? ta.value + '\n' : '') +
          `${greet} 🌹\nلینک دعوت اختصاصی شما در نوکابین (۲ میلیون تخفیف مشتری + ۵٪ پورسانت شما):\n${refUrl}\nمشاهده نمونه‌کارهای واقعی:\n${publicOrigin}/changes.html`;
      });

      document.getElementById('insertInviteTemplateBtn')?.addEventListener('click', () => {
        const ta = document.getElementById('directSendTextarea');
        const tpl = (overview.settings.templates && overview.settings.templates[0]) || '';
        const dLabel = formatDistrictLabelClient(contact.district);
        ta.value = tpl
          .replace(/\{\{\s*name\s*\}\}/gi, contact.full_name || 'همکار گرامی')
          .replace(/\{\{\s*district_label\s*\}\}/gi, dLabel)
          .replace(/\{\{\s*district\s*\}\}/gi, dLabel)
          .replace(/\{\{\s*agency\s*\}\}/gi, contact.agency_name || 'دفتر املاک')
          .replace(/\{\{\s*link\s*\}\}/gi, refUrl);
      });

      document.getElementById('toggleBotPauseBtn')?.addEventListener('click', async () => {
        try {
          await apiFetch(`/api/outreach/contacts/${contact.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ botPaused: !contact.bot_paused }),
          });
          showToast(
            !contact.bot_paused ? 'پاسخ‌گوی خودکار برای این مشاور متوقف شد.' : 'پاسخ‌گوی خودکار مجدداً فعال شد.',
            'info'
          );
          renderInboxSubTab(subContainer, rootContainer, overview);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      document.getElementById('toggleSeriousBtn')?.addEventListener('click', async () => {
        try {
          await apiFetch(`/api/outreach/contacts/${contact.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              isSerious: !contact.is_serious,
              seriousReason: !contact.is_serious ? 'علامت‌گذاری دستی توسط مدیریت' : '',
            }),
          });
          showToast('وضعیت مورد جدی به‌روزرسانی شد.', 'success');
          renderOutreachAdminTab(rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      document.getElementById('registerAgentNowBtn')?.addEventListener('click', async () => {
        try {
          await apiFetch(`/api/outreach/contacts/${contact.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              registerAsAgent: true,
              preferredMessenger: activeChatChannel,
              waStatus: activeChatChannel === 'whatsapp' ? 'registered' : contact.wa_status,
              baleStatus: activeChatChannel === 'bale' ? 'registered' : contact.bale_status,
            }),
          });
          showToast(`مشاور (${contact.phone}) در سیستم مشاورین همکار نوکابین ثبت شد!`, 'success');
          renderInboxSubTab(subContainer, rootContainer, overview);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      document.getElementById('adminDirectSendForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = document.getElementById('directSendTextarea').value.trim();
        const ch = pane.querySelector('input[name="sendChannel"]:checked')?.value || 'whatsapp';
        if (!text) return;
        try {
          const res = await apiFetch(`/api/outreach/contacts/${contact.id}/send`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ channel: ch, text }),
          });
          showToast(res.message, 'success');
          document.getElementById('directSendTextarea').value = '';
          await renderContactThreadPane(pane, contact.id, subContainer, rootContainer, overview);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });

      document.getElementById('simulateInboundForm')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = document.getElementById('simulateInboundInput').value.trim();
        const ch = pane.querySelector('input[name="sendChannel"]:checked')?.value || 'whatsapp';
        if (!text) return;
        try {
          const res = await apiFetch(`/api/outreach/contacts/${contact.id}/simulate-inbound`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ channel: ch, text }),
          });
          showToast(
            res.decision.isSerious
              ? `🔴 مورد جدی تشخیص داده شد (${res.decision.seriousReason}) و ربات متوقف گردید!`
              : `پاسخ خودکار قانون (${res.decision.category}) ثبت شد.`,
            res.decision.isSerious ? 'info' : 'success'
          );
          renderOutreachAdminTab(rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    } catch (err) {
      pane.innerHTML = `<div class="info-banner" style="color:var(--accent-danger);">${escapeHtml(err.message)}</div>`;
    }
  }

  // ---------------- 2. CONNECTIONS SUB-TAB (MULTI-ACCOUNT WHATSAPP QR + BALE WEB) ----------------
  function renderConnectionsSubTab(subContainer, rootContainer, overview) {
    const { escapeHtml, toPersianDigits, showToast, apiFetch } = window.NoKabin;
    const waAccounts = overview.connections.whatsappAccounts || [overview.connections.whatsapp];
    const baleAccounts = overview.connections.baleAccounts || [overview.connections.bale];

    function buildWaCardHtml(wa, idx) {
      const aid = escapeHtml(wa.accountId || `wa_${idx + 1}`);
      const isSecondary = wa.accountId === 'wa_2';
      return `
        <div class="card" data-wa-card="${aid}" style="border-top: 3px solid #16a34a;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
            <h2 style="font-size:1.1rem; font-weight:900;">
              📱 ${escapeHtml(wa.label || `خط واتس‌اپ ${toPersianDigits(idx + 1)}`)}
            </h2>
            <span class="tag" style="font-size:0.75rem; ${
              wa.status === 'connected'
                ? 'background:#dcfce7; color:#166534;'
                : wa.status === 'qr_ready'
                ? 'background:#fef9c3; color:#854d0e;'
                : 'background:#fee2e2; color:#991b1b;'
            }">
              ${wa.status === 'connected' ? `متصل (${escapeHtml(wa.connectedPhone || '-')})` : escapeHtml(wa.status)}
            </span>
          </div>
          <p style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:12px;">
            ${
              isSecondary
                ? 'شماره دوم واتس‌اپ برای دو برابر کردن سرعت ارسال. کافیست با گوشی دوم QR Code را اسکن کنید (در صورت خالی بودن پروکسی، از پروکسی خط ۱ استفاده می‌شود).'
                : 'شماره اصلی واتس‌اپ. از بخش <strong>Linked Devices (دستگاه‌های متصل)</strong> در واتس‌اپ گوشی کد QR را اسکن کنید.'
            }
          </p>

          <div style="padding:10px; border:1px solid var(--border-medium); border-radius:10px; background:#fff; margin-bottom:12px;">
            <div class="field" style="margin-bottom:8px;">
              <label>🛡 پروکسی ${isSecondary ? 'اختصاصی خط ۲ (اختیاری)' : 'فعال واتس‌اپ'} (<code>vless://</code>، <code>trojan://</code>، <code>socks5://</code>)</label>
              <textarea class="ltr wa-proxy-input" data-account-id="${aid}" rows="2" placeholder="${
                isSecondary ? 'خالی بگذارید تا از پروکسی خط ۱ استفاده شود، یا لینک جدید وارد کنید...' : 'vless://... یا trojan://...'
              }" style="width:100%; padding:8px; border:1px solid var(--border-medium); border-radius:8px; font-size:0.78rem;">${escapeHtml(wa.proxyUrl || '')}</textarea>
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
              <button type="button" class="btn btn-primary btn-sm wa-apply-proxy-btn" data-account-id="${aid}">✅ اعمال پروکسی و اتصال</button>
              <button type="button" class="btn btn-outline btn-sm wa-test-proxy-btn" data-account-id="${aid}">🔍 تست پروکسی</button>
            </div>
            <div class="wa-proxy-test-result" data-account-id="${aid}" style="margin-top:8px; font-size:0.8rem;"></div>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:12px;">
            <button type="button" class="btn btn-primary btn-sm wa-connect-btn" data-account-id="${aid}">
              📷 اتصال / دریافت QR Code
            </button>
            <button type="button" class="btn btn-gold btn-sm wa-check-btn" data-account-id="${aid}">
              🔄 بررسی وضعیت
            </button>
            <button type="button" class="btn btn-outline btn-sm wa-refresh-qr-btn" data-account-id="${aid}">تولید QR جدید</button>
            <button type="button" class="btn btn-danger btn-sm wa-logout-btn" data-account-id="${aid}">خروج و پاک کردن نشست</button>
          </div>

          <div class="wa-status-box" data-account-id="${aid}" style="padding:14px; border:1px solid var(--border-medium); border-radius:12px; background:var(--bg-canvas); text-align:center;">
          </div>
        </div>
      `;
    }

    function buildBaleCardHtml(bale, idx) {
      const aid = escapeHtml(bale.accountId || `bale_${idx + 1}`);
      const isSecondary = bale.accountId === 'bale_2';
      return `
        <div class="card" data-bale-card="${aid}" style="border-top: 3px solid #0284c7;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
            <h2 style="font-size:1.1rem; font-weight:900;">
              💬 ${escapeHtml(bale.label || `خط بله ${toPersianDigits(idx + 1)}`)}
            </h2>
            <span class="tag" style="font-size:0.75rem; ${
              bale.status === 'connected'
                ? 'background:#dcfce7; color:#166534;'
                : bale.status === 'otp_required' || bale.status === 'login_required'
                ? 'background:#fef9c3; color:#854d0e;'
                : 'background:#fee2e2; color:#991b1b;'
            }">
              ${bale.status === 'connected' ? `متصل${bale.connectedPhone ? ` (${escapeHtml(bale.connectedPhone)})` : ''}` : escapeHtml(bale.status)}
            </span>
          </div>
          <p style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:12px;">
            ${
              isSecondary
                ? 'حساب دوم بله وب در یک مرورگر مستقل برای افزایش سرعت ارسال روزانه. مرورگر را روشن کنید و شماره دوم + کد تایید را وارد نمایید.'
                : 'حساب اصلی بله وب (web.bale.ai). ابتدا مرورگر را روشن کنید، سپس شماره بله و کد تایید ۵ رقمی را وارد نمایید.'
            }
          </p>

          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:12px;">
            <button type="button" class="btn btn-primary btn-sm bale-start-btn" data-account-id="${aid}">🚀 روشن کردن / بروزرسانی مرورگر</button>
            <button type="button" class="btn btn-outline btn-sm bale-iran-btn" data-account-id="${aid}">🇮🇷 انتخاب ایران (+98)</button>
            <button type="button" class="btn btn-outline btn-sm bale-shot-btn" data-account-id="${aid}">📸 تصویر لحظه‌ای</button>
            <button type="button" class="btn btn-danger btn-sm bale-logout-btn" data-account-id="${aid}">خروج از حساب</button>
          </div>

          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px; margin-bottom:12px;">
            <form class="bale-phone-form" data-account-id="${aid}" style="display:flex; gap:6px;">
              <input type="tel" class="ltr bale-phone-input" data-account-id="${aid}" value="${escapeHtml(
                bale.connectedPhone || (isSecondary ? '' : '09365603574')
              )}" placeholder="شماره بله: 09..." style="flex:1; padding:8px; border:1px solid var(--border-medium); border-radius:8px; min-width:0;" />
              <button type="submit" class="btn btn-outline btn-sm">ارسال شماره</button>
            </form>
            <form class="bale-otp-form" data-account-id="${aid}" style="display:flex; gap:6px;">
              <input type="text" class="ltr bale-otp-input" data-account-id="${aid}" placeholder="کد تایید بله..." style="flex:1; padding:8px; border:1px solid var(--border-medium); border-radius:8px; min-width:0;" />
              <button type="submit" class="btn btn-gold btn-sm">ثبت کد</button>
            </form>
          </div>

          <div style="padding:10px; border:1px solid var(--border-medium); border-radius:12px; background:var(--bg-canvas); text-align:center;">
            <div style="margin-bottom:8px; font-size:0.82rem;">
              وضعیت مرورگر: <strong>${escapeHtml(bale.status)}</strong> | ارسال امروز: <strong>${toPersianDigits(bale.sentToday || 0)}</strong> پیام
              ${bale.lastError ? `<div style="color:var(--accent-danger); font-size:0.78rem;">${escapeHtml(bale.lastError)}</div>` : ''}
            </div>
            ${
              bale.lastScreenshotDataUrl
                ? `<div>
                    <img src="${bale.lastScreenshotDataUrl}" class="bale-live-img" data-account-id="${aid}" alt="Bale Web Live Preview" style="width:100%; max-height:280px; object-fit:contain; border-radius:8px; border:1px solid var(--border-medium); cursor:crosshair;" title="برای کلیک در آن نقطه از صفحه بله، روی تصویر کلیک کنید" />
                    <div style="font-size:0.73rem; color:var(--text-secondary); margin-top:4px;">نمای زنده مرورگر (کلیک روی تصویر به بله ارسال می‌شود)</div>
                   </div>`
                : `<div style="font-size:0.82rem; color:var(--text-muted); padding:20px;">روی «روشن کردن / بروزرسانی مرورگر» کلیک کنید تا web.bale.ai باز شود.</div>`
            }
          </div>
        </div>
      `;
    }

    subContainer.innerHTML = `
      <div class="info-banner olive" style="margin-bottom:14px; font-size:0.86rem;">
        ⚡ <strong>حالت دو خطه فعال است:</strong> می‌توانید در هر پیام‌رسان <strong>۲ شماره مجزا</strong> متصل کنید تا ظرفیت و سرعت ارسال دو برابر شود. همچنین اگر حالت «تقسیم یکی در میان» در تنظیمات فعال باشد، هیچ شماره‌ای هم‌زمان در هر دو پیام‌رسان پیام نمی‌گیرد.
      </div>
      <div class="form-section-grid" style="margin-bottom:16px;">
        ${waAccounts.map((wa, idx) => buildWaCardHtml(wa, idx)).join('')}
      </div>
      <div class="form-section-grid">
        ${baleAccounts.map((bale, idx) => buildBaleCardHtml(bale, idx)).join('')}
      </div>
    `;

    function paintWaStatusBox(waState) {
      const aid = waState.accountId || 'wa_1';
      const box = subContainer.querySelector(`.wa-status-box[data-account-id="${aid}"]`);
      if (!box) return;
      box.innerHTML = `
        <div style="margin-bottom:8px; font-size:0.86rem;">
          وضعیت: <strong>${escapeHtml(waState.status)}</strong>
          ${waState.connectedPhone ? ` — خط متصل: <strong class="ltr">${escapeHtml(waState.connectedPhone)}</strong>` : ''}
          ${waState.sentToday !== undefined ? ` | ارسال امروز: <strong>${toPersianDigits(waState.sentToday)}</strong>` : ''}
        </div>
        ${
          waState.vlessTunnel && waState.vlessTunnel.status === 'running'
            ? `<div class="tag olive" style="margin-bottom:8px; display:inline-block; font-size:0.74rem;">🛡 تونل VLESS فعال (${escapeHtml(waState.vlessTunnel.serverAddress)}:${escapeHtml(String(waState.vlessTunnel.serverPort || ''))})</div>`
            : waState.vlessTunnel && waState.vlessTunnel.status === 'error'
            ? `<div style="color:var(--accent-danger); font-size:0.78rem; margin-bottom:8px;">خطای تونل VLESS: ${escapeHtml(waState.vlessTunnel.lastError || '')}</div>`
            : ''
        }
        ${
          waState.lastError
            ? `<div style="color:var(--accent-danger); font-size:0.8rem; margin-bottom:8px;">${escapeHtml(waState.lastError)}</div>`
            : ''
        }
        ${
          waState.qrDataUrl
            ? `<div>
                <img src="${waState.qrDataUrl}" alt="WhatsApp QR Code" style="width:220px; height:220px; margin:0 auto; border-radius:10px; border:4px solid #fff;" />
                <div style="font-size:0.78rem; color:var(--text-secondary); margin-top:6px;">کد را با واتس‌اپ گوشی اسکن کنید و سپس «بررسی وضعیت» را بزنید.</div>
               </div>`
            : waState.status === 'connected'
            ? `<div class="info-banner olive" style="font-size:0.84rem;">✅ این خط واتس‌اپ متصل و آماده ارسال و دریافت پیام است.</div>`
            : `<div style="font-size:0.82rem; color:var(--text-muted);">روی «اتصال / دریافت QR Code» کلیک کنید تا بارکد تولید شود.</div>`
        }
        ${
          Array.isArray(waState.debugLog) && waState.debugLog.length > 0
            ? `<div class="ltr" style="margin-top:8px; text-align:left; font-size:0.7rem; color:var(--text-muted); background:#fff; padding:6px; border-radius:8px; border:1px solid var(--border-light); max-height:90px; overflow-y:auto; white-space:pre-wrap;">${escapeHtml(waState.debugLog.join('\n'))}</div>`
            : ''
        }
      `;
    }

    function paintProxyTestResult(accountId, res) {
      const box = subContainer.querySelector(`.wa-proxy-test-result[data-account-id="${accountId}"]`);
      if (!box) return;
      if (!res) {
        box.innerHTML = '';
        return;
      }
      if (res.whatsappReachable) {
        box.innerHTML = `
          <div class="info-banner olive" style="padding:8px; font-size:0.78rem;">
            <div><strong>✅ پروکسی متصل و سالم است!</strong> (پینگ: ${toPersianDigits(res.latencyMs || 0)}ms)</div>
            <div style="margin-top:2px;">
              🌍 کشور: <strong>${escapeHtml(res.country || 'نامشخص')}${res.countryCode ? ` (${escapeHtml(res.countryCode)})` : ''}</strong>
              | آی‌پی: <strong class="ltr">${escapeHtml(res.exitIp || '-')}</strong>
            </div>
          </div>
        `;
      } else {
        box.innerHTML = `
          <div class="info-banner" style="padding:8px; font-size:0.78rem; border-color:#fca5a5; background:#fef2f2; color:#991b1b;">
            <div><strong>❌ پروکسی به واتس‌اپ متصل نشد</strong></div>
            ${res.error ? `<div class="ltr" style="margin-top:2px;">${escapeHtml(res.error)}</div>` : ''}
          </div>
        `;
      }
    }

    for (const wa of waAccounts) {
      paintWaStatusBox(wa);
      if (wa.vlessTunnel?.lastTestResult && wa.accountId === 'wa_1') {
        paintProxyTestResult(wa.accountId, wa.vlessTunnel.lastTestResult);
      }
    }

    if (window._waConnPollTimer) {
      clearInterval(window._waConnPollTimer);
      window._waConnPollTimer = null;
    }

    async function refreshAllWaStatusInPlace(targetAccountId = null, showSuccessToast = false) {
      try {
        const latest = await apiFetch('/api/outreach/overview');
        const list = latest?.connections?.whatsappAccounts || [latest?.connections?.whatsapp].filter(Boolean);
        for (const nextWa of list) {
          paintWaStatusBox(nextWa);
          if (showSuccessToast && (!targetAccountId || nextWa.accountId === targetAccountId)) {
            showToast(`${nextWa.label || nextWa.accountId}: ${nextWa.status}`, 'info');
          }
        }
        const anyPending = list.some((w) => w.status === 'qr_ready' || w.status === 'connecting');
        if (!anyPending && window._waConnPollTimer) {
          clearInterval(window._waConnPollTimer);
          window._waConnPollTimer = null;
        }
      } catch {}
    }

    if (activeSubTab === 'connections' && waAccounts.some((w) => w.status === 'qr_ready' || w.status === 'connecting')) {
      window._waConnPollTimer = setInterval(() => {
        if (activeSubTab !== 'connections' || !subContainer.querySelector('.wa-status-box')) {
          clearInterval(window._waConnPollTimer);
          window._waConnPollTimer = null;
          return;
        }
        refreshAllWaStatusInPlace(null, false);
      }, 5000);
    }

    // WhatsApp per-account event bindings
    subContainer.querySelectorAll('.wa-check-btn').forEach((btn) => {
      btn.addEventListener('click', () => refreshAllWaStatusInPlace(btn.dataset.accountId, true));
    });

    subContainer.querySelectorAll('.wa-connect-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accountId = btn.dataset.accountId;
        const proxyUrl = subContainer.querySelector(`.wa-proxy-input[data-account-id="${accountId}"]`)?.value.trim() || '';
        try {
          await apiFetch('/api/outreach/whatsapp/connect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId, proxyUrl, forceNewQr: false }),
          });
          showToast('درخواست اتصال واتس‌اپ ارسال شد. ۳ ثانیه صبر کنید...', 'info');
          setTimeout(() => renderOutreachAdminTab(rootContainer), 3200);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    subContainer.querySelectorAll('.wa-refresh-qr-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accountId = btn.dataset.accountId;
        const proxyUrl = subContainer.querySelector(`.wa-proxy-input[data-account-id="${accountId}"]`)?.value.trim() || '';
        try {
          await apiFetch('/api/outreach/whatsapp/connect', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId, proxyUrl, forceNewQr: true }),
          });
          showToast('در حال تولید QR Code جدید...', 'info');
          setTimeout(() => renderOutreachAdminTab(rootContainer), 3500);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    subContainer.querySelectorAll('.wa-apply-proxy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accountId = btn.dataset.accountId;
        const proxyUrl = subContainer.querySelector(`.wa-proxy-input[data-account-id="${accountId}"]`)?.value.trim() || '';
        const box = subContainer.querySelector(`.wa-proxy-test-result[data-account-id="${accountId}"]`);
        if (box) box.innerHTML = `<div style="color:var(--text-secondary);">⏳ در حال اعمال پروکسی و تست اتصال...</div>`;
        try {
          const res = await apiFetch('/api/outreach/proxy/apply', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId, proxyUrl }),
          });
          paintProxyTestResult(accountId, res.testResult);
          if (res.whatsapp) paintWaStatusBox(res.whatsapp);
          showToast(res.message, res.testResult?.whatsappReachable ? 'success' : 'error');
        } catch (err) {
          if (box) box.innerHTML = `<div style="color:var(--accent-danger);">${escapeHtml(err.message)}</div>`;
          showToast(err.message, 'error');
        }
      });
    });

    subContainer.querySelectorAll('.wa-test-proxy-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accountId = btn.dataset.accountId;
        const proxyUrl = subContainer.querySelector(`.wa-proxy-input[data-account-id="${accountId}"]`)?.value.trim() || '';
        const box = subContainer.querySelector(`.wa-proxy-test-result[data-account-id="${accountId}"]`);
        if (box) box.innerHTML = `<div style="color:var(--text-secondary);">⏳ در حال تست پروکسی...</div>`;
        try {
          const res = await apiFetch('/api/outreach/proxy/test', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId, proxyUrl }),
          });
          paintProxyTestResult(accountId, res.testResult);
        } catch (err) {
          if (box) box.innerHTML = `<div style="color:var(--accent-danger);">${escapeHtml(err.message)}</div>`;
          showToast(err.message, 'error');
        }
      });
    });

    subContainer.querySelectorAll('.wa-logout-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accountId = btn.dataset.accountId;
        try {
          await apiFetch('/api/outreach/whatsapp/logout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId }),
          });
          showToast('نشست واتس‌اپ پاک شد.', 'info');
          renderOutreachAdminTab(rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    // Bale per-account event bindings
    subContainer.querySelectorAll('.bale-start-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accountId = btn.dataset.accountId;
        try {
          showToast('در حال راه‌اندازی مرورگر بله وب...', 'info');
          await apiFetch('/api/outreach/bale/start', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId }),
          });
          renderOutreachAdminTab(rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    subContainer.querySelectorAll('.bale-iran-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accountId = btn.dataset.accountId;
        try {
          showToast('در حال انتخاب ایران (+98) در صفحه بله وب...', 'info');
          await apiFetch('/api/outreach/bale/select-iran', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId }),
          });
          renderOutreachAdminTab(rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    subContainer.querySelectorAll('.bale-shot-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accountId = btn.dataset.accountId;
        try {
          await apiFetch('/api/outreach/bale/screenshot', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId }),
          });
          renderOutreachAdminTab(rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    subContainer.querySelectorAll('.bale-logout-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const accountId = btn.dataset.accountId;
        try {
          await apiFetch('/api/outreach/bale/logout', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId }),
          });
          showToast('نشست بله وب بسته و پاک شد.', 'info');
          renderOutreachAdminTab(rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    subContainer.querySelectorAll('.bale-phone-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const accountId = form.dataset.accountId;
        const phone = form.querySelector('.bale-phone-input')?.value.trim();
        if (!phone) return;
        try {
          showToast('در حال وارد کردن شماره در بله وب...', 'info');
          await apiFetch('/api/outreach/bale/login-phone', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId, phone }),
          });
          renderOutreachAdminTab(rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    subContainer.querySelectorAll('.bale-otp-form').forEach((form) => {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const accountId = form.dataset.accountId;
        const code = form.querySelector('.bale-otp-input')?.value.trim();
        if (!code) return;
        try {
          showToast('در حال ثبت کد تایید در بله وب...', 'info');
          await apiFetch('/api/outreach/bale/login-otp', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId, code }),
          });
          renderOutreachAdminTab(rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    subContainer.querySelectorAll('.bale-live-img').forEach((shotImg) => {
      shotImg.addEventListener('click', async (e) => {
        const accountId = shotImg.dataset.accountId;
        const rect = shotImg.getBoundingClientRect();
        const scaleX = 1280 / rect.width;
        const scaleY = 820 / rect.height;
        const x = Math.round((e.clientX - rect.left) * scaleX);
        const y = Math.round((e.clientY - rect.top) * scaleY);
        try {
          await apiFetch('/api/outreach/bale/interact', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ accountId, action: 'click', x, y }),
          });
          renderOutreachAdminTab(rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  // ---------------- 3. BULK IMPORT 2000 CONTACTS SUB-TAB ----------------
  function renderImportSubTab(subContainer, rootContainer) {
    const { showToast, apiFetch } = window.NoKabin;

    subContainer.innerHTML = `
      <div class="form-section-grid">
        <form class="card" id="outreachImportForm">
          <h2 style="font-size:1.15rem; font-weight:900; margin-bottom:10px;">
            ورود انبوه لیست شماره‌های مشاورین املاک (تا ۲۰۰۰+ شماره هم‌زمان)
          </h2>
          <p style="font-size:0.85rem; color:var(--text-secondary); margin-bottom:14px;">
            می‌توانید فایل CSV/TXT خروجی اکسل را انتخاب کنید یا لیست شماره‌ها را مستقیماً در کادر زیر بچسبانید. سیستم به‌صورت هوشمند شماره‌های فارسی/انگلیسی را استانداردسازی (` +
      '`0912...`' +
      `) و موارد تکراری را حذف می‌کند.
          </p>

          <div class="form-grid">
            <div class="field">
              <label>آپلود فایل CSV یا TXT (خروجی اکسل)</label>
              <input type="file" id="csvFileInput" accept=".csv,.txt,.tsv" />
            </div>
            <div class="field">
              <label>منطقه پیش‌فرض (اگر در فایل ستون منطقه نباشد)</label>
              <select id="importDefaultDistrict">
                <option value="شمال و شرق تهران">شمال و شرق تهران</option>
                <option value="مرکز و غرب تهران">مرکز و غرب تهران</option>
                <option value="تهران">سایر مناطق تهران</option>
              </select>
            </div>
            <div class="field full">
              <label>متن لیست شماره‌ها (هر خط یک مشاور — فرمت: <code>شماره، نام مشاور، نام دفتر املاک، منطقه</code> یا فقط <code>شماره</code>)</label>
              <textarea id="importRawTextarea" rows="10" placeholder="09121112233, مهندس رضایی, املاک نیاوران, شمال و شرق تهران&#10;09124445566, علی محمدی, مسکن پاسداران, شمال و شرق تهران&#10;09127778899"></textarea>
            </div>
            <div class="field full">
              <button type="submit" class="btn btn-primary" style="width:100%;">
                📥 ثبت و افزودن شماره‌ها به صف کمپین واتس‌اپ و بله
              </button>
            </div>
          </div>
        </form>

        <div class="card">
          <h2 style="font-size:1.1rem; font-weight:900; margin-bottom:10px;">راهنمای فرمت اکسل / CSV برای ۲۰۰۰ مخاطب</h2>
          <ul style="font-size:0.86rem; line-height:1.9; color:var(--text-secondary); padding-right:18px;">
            <li>اگر فقط لیست شماره‌ها را دارید، کافی است در هر خط یک شماره باشد (حتی با پیش‌شماره <code>+98</code> یا <code>98</code> یا اعداد فارسی).</li>
            <li>اگر نام مشاور و دفتر املاک را هم وارد کنید، در متن دعوت به‌جای <code>{{name}}</code> و <code>{{district}}</code> نام واقعی مشاور قرار می‌گیرد که نرخ پاسخ‌گویی را تا ۳ برابر افزایش می‌دهد.</li>
            <li>شماره‌های جدید هم‌زمان در صف هر <strong>دو کمپین مستقل واتس‌اپ و بله</strong> قرار می‌گیرند تا هر کدام را که روشن کردید طبق سقف روزانه ارسال کند.</li>
            <li>اگر شماره‌ای قبلاً در سیستم باشد، دوباره تکراری ثبت نمی‌شود و وضعیت ارسال قبلی‌اش حفظ می‌گردد.</li>
          </ul>
        </div>
      </div>
    `;

    const fileInput = document.getElementById('csvFileInput');
    fileInput?.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const text = await file.text();
      const ta = document.getElementById('importRawTextarea');
      ta.value = (ta.value ? ta.value + '\n' : '') + text;
      showToast('محتوای فایل در کادر قرار گرفت. روی دکمه ثبت کلیک کنید.', 'info');
    });

    document.getElementById('outreachImportForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const rawText = document.getElementById('importRawTextarea').value;
      const defaultDistrict = document.getElementById('importDefaultDistrict').value;
      try {
        const res = await apiFetch('/api/outreach/contacts/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rawText, defaultDistrict }),
        });
        showToast(res.message, 'success');
        activeSubTab = 'inbox';
        renderOutreachAdminTab(rootContainer);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  // ---------------- 4. SETTINGS, TEMPLATES & RULE TESTER SUB-TAB ----------------
  function renderSettingsSubTab(subContainer, rootContainer, overview) {
    const { escapeHtml, showToast, apiFetch } = window.NoKabin;
    const s = overview.settings;
    const templates = s.templates || [];

    subContainer.innerHTML = `
      <div class="form-section-grid">
        <form class="card" id="outreachSettingsForm">
          <h2 style="font-size:1.15rem; font-weight:900; margin-bottom:12px;">
            تنظیمات ضد مسدودی (۲۰،۰۰ شماره)، اعلان موارد جدی و قالب‌های دعوت
          </h2>

          <div class="form-grid">
            <div class="field">
              <label>سقف ارسال روزانه هر خط واتس‌اپ (پیشنهاد: ۳۵ تا ۵۰)</label>
              <input type="number" name="waDailyLimit" min="5" max="250" value="${s.waDailyLimit}" />
            </div>
            <div class="field">
              <label>سقف ارسال روزانه هر خط بله (پیشنهاد: ۳۰ تا ۴۵)</label>
              <input type="number" name="baleDailyLimit" min="5" max="250" value="${s.baleDailyLimit}" />
            </div>

            <div class="field full">
              <label>نحوه تقسیم لیست شماره‌ها بین بله و واتس‌اپ</label>
              <select name="splitMode">
                <option value="alternating" ${s.splitMode !== 'both_independent' ? 'selected' : ''}>
                  ✅ تقسیم یکی در میان بین بله و واتس‌اپ (هر شماره فقط در یک پیام‌رسان پیام بگیرد)
                </option>
                <option value="both_independent" ${s.splitMode === 'both_independent' ? 'selected' : ''}>
                  ارسال مستقل روی هر دو پیام‌رسان (امکان ارسال به یک شماره در هر دو)
                </option>
              </select>
            </div>

            <div class="field">
              <label>حداقل فاصله بین دو پیام (ثانیه)</label>
              <input type="number" name="minDelaySec" min="20" max="600" value="${s.minDelaySec}" />
            </div>
            <div class="field">
              <label>حداکثر فاصله تصادفی بین دو پیام (ثانیه)</label>
              <input type="number" name="maxDelaySec" min="30" max="1200" value="${s.maxDelaySec}" />
            </div>

            <div class="field">
              <label>ساعت شروع ارسال روزانه (به وقت تهران)</label>
              <input type="number" name="workHourStart" min="0" max="23" value="${s.workHourStart}" />
            </div>
            <div class="field">
              <label>ساعت پایان ارسال روزانه (به وقت تهران)</label>
              <input type="number" name="workHourEnd" min="1" max="24" value="${s.workHourEnd}" />
            </div>

            <div class="field">
              <label>شماره اصلی مدیریت جهت دریافت هشدار موارد جدی</label>
              <input type="tel" name="adminAlertPhone" class="ltr" value="${escapeHtml(s.adminAlertPhone)}" />
            </div>
            <div class="field">
              <label>ارسال خلاصه موارد جدی در کدام پیام‌رسان؟</label>
              <select name="adminAlertChannel">
                <option value="both" ${s.adminAlertChannel === 'both' ? 'selected' : ''}>هر دو (بله و واتس‌اپ در صورت اتصال)</option>
                <option value="whatsapp" ${s.adminAlertChannel === 'whatsapp' ? 'selected' : ''}>فقط واتس‌اپ</option>
                <option value="bale" ${s.adminAlertChannel === 'bale' ? 'selected' : ''}>فقط بله</option>
              </select>
            </div>

            <div class="field full" style="display:flex; flex-wrap:wrap; gap:18px; padding:8px 0;">
              <label style="cursor:pointer; display:flex; align-items:center; gap:6px;">
                <input type="checkbox" name="warmupEnabled" ${s.warmupEnabled ? 'checked' : ''} />
                <span><strong>گرم‌کردن تدریجی خط (Warm-up):</strong> شروع از ۱۵ پیام در روزهای اول و افزایش پله‌ای تا سقف روزانه</span>
              </label>
              <label style="cursor:pointer; display:flex; align-items:center; gap:6px;">
                <input type="checkbox" name="autoReplyEnabled" ${s.autoReplyEnabled ? 'checked' : ''} />
                <span><strong>پاسخ‌گوی هوشمند مبتنی بر قوانین:</strong> پاسخ خودکار به سوالات اولیه و توقف روی موارد جدی</span>
              </label>
            </div>

            <div class="field full">
              <label>الگوی دعوت شماره ۱ (متغیرها: <code>{{name}}</code>، <code>{{district}}</code>، <code>{{agency}}</code>، <code>{{link}}</code>)</label>
              <textarea name="tpl1" rows="4">${escapeHtml(templates[0] || '')}</textarea>
            </div>
            <div class="field full">
              <label>الگوی دعوت شماره ۲ (چرخش خودکار برای جلوگیری از تشخیص اسپم)</label>
              <textarea name="tpl2" rows="4">${escapeHtml(templates[1] || '')}</textarea>
            </div>
            <div class="field full">
              <label>الگوی دعوت شماره ۳</label>
              <textarea name="tpl3" rows="4">${escapeHtml(templates[2] || '')}</textarea>
            </div>

            <div class="field full">
              <button type="submit" class="btn btn-primary" style="width:100%;">ذخیره تنظیمات و قالب‌های پیام</button>
            </div>
          </div>
        </form>

        <div class="card">
          <h2 style="font-size:1.1rem; font-weight:900; margin-bottom:10px;">
            🧠 تست زنده موتور قوانین و کلمات کلیدی (بدون هزینه API)
          </h2>
          <p style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:12px;">
            هر جمله‌ای که فکر می‌کنید مشاور املاک ممکن است در جواب بنویسد را اینجا تست کنید تا پاسخ ربات و تشخیص «مورد جدی» را ببینید:
          </p>
          <form id="rulePreviewForm" style="display:flex; gap:8px; margin-bottom:14px;">
            <input type="text" id="rulePreviewInput" value="سلام وقت بخیر، شرایط پورسانت و نمونه کارهاتون رو میفرستید؟" style="flex:1; padding:8px; border:1px solid var(--border-medium); border-radius:8px;" />
            <button type="submit" class="btn btn-gold btn-sm">تست پاسخ ربات</button>
          </form>
          <div id="rulePreviewResult" style="padding:12px; border-radius:10px; background:var(--bg-canvas); border:1px solid var(--border-light); font-size:0.85rem;">
            روی «تست پاسخ ربات» کلیک کنید.
          </div>
        </div>
      </div>
    `;

    document.getElementById('outreachSettingsForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        waDailyLimit: Number(fd.get('waDailyLimit')),
        baleDailyLimit: Number(fd.get('baleDailyLimit')),
        splitMode: fd.get('splitMode') || 'alternating',
        minDelaySec: Number(fd.get('minDelaySec')),
        maxDelaySec: Number(fd.get('maxDelaySec')),
        workHourStart: Number(fd.get('workHourStart')),
        workHourEnd: Number(fd.get('workHourEnd')),
        adminAlertPhone: fd.get('adminAlertPhone'),
        adminAlertChannel: fd.get('adminAlertChannel'),
        warmupEnabled: fd.get('warmupEnabled') === 'on',
        autoReplyEnabled: fd.get('autoReplyEnabled') === 'on',
        templates: [fd.get('tpl1'), fd.get('tpl2'), fd.get('tpl3')].map((t) => String(t || '').trim()).filter(Boolean),
      };

      try {
        const res = await apiFetch('/api/outreach/settings', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        showToast(res.message, 'success');
        renderOutreachAdminTab(rootContainer);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('rulePreviewForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = document.getElementById('rulePreviewInput').value;
      const box = document.getElementById('rulePreviewResult');
      try {
        const res = await apiFetch('/api/outreach/preview-rule', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        const d = res.decision;
        box.innerHTML = `
          <div style="margin-bottom:8px; display:flex; flex-wrap:wrap; gap:6px;">
            <span class="tag olive">دسته تشخیص‌داده‌شده: ${escapeHtml(d.category)}</span>
            ${
              d.isSerious
                ? `<span class="tag" style="background:#dc2626; color:#fff;">🔴 مورد جدی: ${escapeHtml(d.seriousReason)} (ارسال هشدار به 09225603574 + توقف ربات)</span>`
                : `<span class="tag">پاسخ خودکار عادی (ربات ادامه می‌دهد)</span>`
            }
            ${d.autoRegisterAgent ? `<span class="tag" style="background:#fef9c3; color:#854d0e;">✅ ثبت خودکار در پنل مشاورین</span>` : ''}
          </div>
          <div style="white-space:pre-wrap; background:#fff; padding:10px; border-radius:8px; border:1px solid var(--border-medium); line-height:1.65;">${escapeHtml(d.replyText || '-')}</div>
        `;
      } catch (err) {
        box.textContent = err.message;
      }
    });
  }

  // ---------------- 5. AUTOMATED LEAD DISCOVERY (NORTH TEHRAN DIVAR + PUBLIC WEB) ----------------
  let discoveryFilter = 'all';
  let discoveryDistrictFilter = '';
  let discoverySearch = '';
  let selectedDiscoveryDistricts = ['1', '2', '3'];
  let selectedDiscoveryMode = 'both';

  async function renderDiscoverySubTab(subContainer, rootContainer) {
    const { escapeHtml, toPersianDigits, showToast, apiFetch } = window.NoKabin;

    if (window._discoveryPollTimer) {
      clearInterval(window._discoveryPollTimer);
      window._discoveryPollTimer = null;
    }

    const qs = new URLSearchParams({
      filter: discoveryFilter,
      district: discoveryDistrictFilter,
      search: discoverySearch,
      limit: '150',
    });
    const data = await apiFetch(`/api/outreach/discovery/overview?${qs.toString()}`);
    const { divarSession, districtsCatalog, latestJob, stats, leads } = data;
    const isRunning = latestJob && latestJob.status === 'running';
    const dv = divarSession || { status: 'disconnected', contactsRevealedToday: 0 };

    const dvBadgeColor =
      dv.status === 'logged_in'
        ? 'background:#dcfce7; color:#166534;'
        : dv.status === 'otp_required' || dv.status === 'phone_required'
        ? 'background:#fef9c3; color:#854d0e;'
        : 'background:#fee2e2; color:#991b1b;';

    const dvStatusLabel =
      dv.status === 'logged_in'
        ? `متصل به دیوار (${escapeHtml(dv.connectedPhone || 'حساب کاربری')})`
        : dv.status === 'otp_required'
        ? 'منتظر کد تایید دیوار'
        : dv.status === 'phone_required'
        ? 'منتظر ورود شماره دیوار'
        : dv.status === 'launching'
        ? 'در حال باز کردن مرورگر...'
        : 'قطع';

    subContainer.innerHTML = `
      <!-- KPI Summary -->
      <div class="kpi-grid" style="margin-bottom: 16px;">
        <div class="kpi-card">
          <small>کل مشاورین شناسایی‌شده</small>
          <strong>${toPersianDigits(stats.totalLeads)}</strong>
        </div>
        <div class="kpi-card" style="border-right:4px solid #16a34a;">
          <small>دارای شماره موبایل (09...)</small>
          <strong style="color:#16a34a;">${toPersianDigits(stats.withMobile)} شماره</strong>
        </div>
        <div class="kpi-card" style="border-right:4px solid #dc2626;">
          <small>مشاورین یکتای دیوار</small>
          <strong>${toPersianDigits(stats.divarAgents)} مشاور</strong>
        </div>
        <div class="kpi-card" style="border-right:4px solid #0284c7;">
          <small>انتقال‌یافته به صف بله/واتس‌اپ</small>
          <strong>${toPersianDigits(stats.importedCount)} نفر</strong>
        </div>
      </div>

      <!-- Divar Login Session + Chrome Extension Card -->
      <div class="form-section-grid" style="margin-bottom: 18px;">
        <div class="card" style="border-top: 3px solid #dc2626;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
            <h2 style="font-size:1.1rem; font-weight:900;">
              🔐 ورود به حساب دیوار با شماره شما (جهت مشاهده شماره تماس آگهی‌ها)
            </h2>
            <span class="tag" style="${dvBadgeColor} font-size:0.74rem;">${dvStatusLabel}</span>
          </div>
          <p style="font-size:0.82rem; color:var(--text-secondary); margin-bottom:10px;">
            دیوار برای نمایش دکمه <strong>«اطلاعات تماس»</strong> نیاز به ورود با شماره موبایل دارد. شماره خود را وارد کنید و کد تایید پیامکی دیوار را ثبت نمایید (مشاهده تماس امروز: <strong>${toPersianDigits(dv.contactsRevealedToday || 0)}</strong> از ۴۰).
          </p>
          <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:10px;">
            <button type="button" class="btn btn-primary btn-sm" id="divarStartBtn">🚀 روشن کردن مرورگر دیوار</button>
            <button type="button" class="btn btn-outline btn-sm" id="divarShotBtn">📸 تصویر لحظه‌ای دیوار</button>
            <button type="button" class="btn btn-danger btn-sm" id="divarLogoutBtn">خروج از حساب دیوار</button>
          </div>
          <div style="display:grid; grid-template-columns: 1fr 1fr; gap:8px; margin-bottom:10px;">
            <form id="divarPhoneForm" style="display:flex; gap:6px;">
              <input type="tel" id="divarPhoneInput" class="ltr" value="${escapeHtml(dv.connectedPhone || '09365603574')}" placeholder="شماره دیوار: 09..." style="flex:1; padding:7px; border:1px solid var(--border-medium); border-radius:8px; min-width:0;" />
              <button type="submit" class="btn btn-outline btn-sm">ارسال کد</button>
            </form>
            <form id="divarOtpForm" style="display:flex; gap:6px;">
              <input type="text" id="divarOtpInput" class="ltr" placeholder="کد تایید دیوار..." style="flex:1; padding:7px; border:1px solid var(--border-medium); border-radius:8px; min-width:0;" />
              <button type="submit" class="btn btn-gold btn-sm">ثبت کد تایید</button>
            </form>
          </div>
          <div style="padding:10px; border:1px solid var(--border-medium); border-radius:10px; background:var(--bg-canvas); text-align:center;">
            ${dv.lastError ? `<div style="color:var(--accent-danger); font-size:0.78rem; margin-bottom:6px;">${escapeHtml(dv.lastError)}</div>` : ''}
            ${
              dv.lastScreenshotDataUrl
                ? `<img src="${dv.lastScreenshotDataUrl}" id="divarLiveShotImg" alt="Divar Browser" style="width:100%; max-height:220px; object-fit:contain; border-radius:8px; border:1px solid var(--border-medium); cursor:crosshair;" title="برای کلیک روی صفحه دیوار، روی تصویر کلیک کنید" />`
                : `<div style="font-size:0.8rem; color:var(--text-muted); padding:14px;">برای ورود به حساب دیوار روی «روشن کردن مرورگر دیوار» کلیک کنید.</div>`
            }
          </div>
        </div>

        <div class="card" style="border-top: 3px solid #16a34a;">
          <h2 style="font-size:1.1rem; font-weight:900; margin-bottom:8px;">
            🧩 اکستنشن کروم «نوکابین» (تکمیل خودکار شماره از صفحه دیوار)
          </h2>
          <p style="font-size:0.83rem; color:var(--text-secondary); line-height:1.75; margin-bottom:10px;">
            اگر دیوار در سرور کد امنیتی نشان داد، کافیست از جدول پایین روی <strong>«مشاهده منبع ↗»</strong> کلیک کنید و در مرورگر خودتان دکمه <strong>«اطلاعات تماس»</strong> را بزنید؛ اکستنشن کروم به‌صورت خودکار <strong>شماره موبایل، نام مشاور و نام املاک</strong> را به سایت می‌فرستد و در صف ارسال ذخیره می‌کند.
          </p>
          <ol style="font-size:0.8rem; color:var(--text-secondary); line-height:1.85; padding-right:18px; margin-bottom:12px;">
            <li>فایل اکستنشن را دانلود و از حالت ZIP خارج (Extract) کنید.</li>
            <li>در مرورگر کروم به آدرس <code class="ltr">chrome://extensions</code> بروید و گزینه <strong>Developer mode</strong> را روشن کنید.</li>
            <li>روی <strong>Load unpacked</strong> بزنید و پوشه استخراج‌شده را انتخاب کنید.</li>
            <li>یک‌بار صفحه پنل سایت را رفرش کنید تا توکن اتصال خودکار ذخیره شود؛ تمام!</li>
          </ol>
          <div style="display:flex; flex-wrap:wrap; gap:8px; align-items:center;">
            <a href="/api/outreach/discovery/extension.zip" class="btn btn-primary btn-sm" download="nokabin-divar-extension.zip">
              📥 دانلود اکستنشن کروم (ZIP)
            </a>
            <span id="extSyncBadge" class="tag olive" style="font-size:0.75rem;">
              وضعیت همگام‌سازی: آماده اتصال به کروم
            </span>
          </div>
        </div>
      </div>

      <div class="form-section-grid" style="margin-bottom: 18px;">
        <!-- Automated Crawler Control Card -->
        <div class="card">
          <h2 style="font-size:1.12rem; font-weight:900; margin-bottom:8px;">
            🤖 موتور استخراج خودکار مشاورین مناطق بالای خیابان انقلاب (مناطق ۱ تا ۸)
          </h2>
          <p style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:12px;">
            ربات به‌صورت خودکار محله‌به‌محله صفحات عمومی <strong>وب و دایرکتوری‌های املاک</strong> (برای شماره‌های موبایل آزاد) و آگهی‌های فروش آپارتمان <strong>دیوار</strong> (برای فهرست مشاورین فعال یکتا و شماره‌های داخل متن آگهی) را پیمایش کرده و شماره‌ها را مستقیم وارد صف ارسال می‌کند.
          </p>

          <div class="field" style="margin-bottom:12px;">
            <label>۱. انتخاب مناطق هدف (از خیابان انقلاب به بالا):</label>
            <div style="display:grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap:6px; margin-top:6px;">
              ${districtsCatalog
                .map(
                  (d) => `
                <label style="display:flex; align-items:center; gap:6px; padding:7px 10px; border:1px solid var(--border-medium); border-radius:8px; background:#fff; font-size:0.8rem; cursor:pointer;">
                  <input type="checkbox" name="discDistrict" value="${escapeHtml(d.id)}" ${
                    selectedDiscoveryDistricts.includes(d.id) ? 'checked' : ''
                  } />
                  <span>${escapeHtml(d.title)}</span>
                </label>
              `
                )
                .join('')}
            </div>
          </div>

          <div class="field" style="margin-bottom:12px;">
            <label>۲. حالت موتور استخراج:</label>
            <select id="discoveryModeSelect" style="padding:8px; border:1px solid var(--border-medium); border-radius:8px; width:100%;">
              <option value="both" ${selectedDiscoveryMode === 'both' ? 'selected' : ''}>ترکیبی (پیشنهادی): هم شماره‌های عمومی وب + هم لیست مشاورین یکتای دیوار</option>
              <option value="web" ${selectedDiscoveryMode === 'web' ? 'selected' : ''}>فقط استخراج شماره‌های موبایل عمومی وب و دایرکتوری‌ها</option>
              <option value="divar" ${selectedDiscoveryMode === 'divar' ? 'selected' : ''}>فقط پایش مشاورین فعال و یکتای دیوار</option>
            </select>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:8px;">
            ${
              isRunning
                ? `<button type="button" class="btn btn-danger btn-sm" id="stopDiscoveryBtn">⏹ توقف استخراج خودکار</button>`
                : `<button type="button" class="btn btn-primary btn-sm" id="startDiscoveryBtn">🚀 شروع استخراج خودکار</button>`
            }
            <button type="button" class="btn btn-gold btn-sm" id="pushDiscoveredToOutreachBtn">
              📤 انتقال همه شماره‌دارها به صف بله و واتس‌اپ
            </button>
            <a href="/api/outreach/discovery/export.csv" class="btn btn-outline btn-sm" target="_blank">
              📥 دانلود فایل اکسل (CSV)
            </a>
          </div>

          <!-- Live Job Progress Box -->
          <div id="discoveryJobBox" style="margin-top:14px; padding:12px; border-radius:10px; border:1px solid var(--border-medium); background:var(--bg-canvas); font-size:0.82rem;">
            ${
              latestJob
                ? `
                  <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
                    <strong>وضعیت: ${escapeHtml(latestJob.progress_label || latestJob.status)}</strong>
                    <span>صفحات بررسی‌شده: <strong>${toPersianDigits(latestJob.pages_scanned || 0)}</strong> | یافت‌شده: <strong>${toPersianDigits(latestJob.leads_found || 0)}</strong> (${toPersianDigits(latestJob.phones_found || 0)} موبایل)</span>
                  </div>
                  ${
                    Array.isArray(latestJob.logs) && latestJob.logs.length > 0
                      ? `<div style="max-height:110px; overflow-y:auto; background:#fff; padding:8px; border-radius:6px; border:1px solid var(--border-light); font-size:0.76rem; line-height:1.7;">${latestJob.logs
                          .slice()
                          .reverse()
                          .map((l) => `<div>${escapeHtml(l)}</div>`)
                          .join('')}</div>`
                      : ''
                  }
                `
                : `<div style="color:var(--text-muted);">هنوز عملیات استخراجی اجرا نشده است. مناطق مورد نظر را انتخاب کرده و روی «🚀 شروع استخراج خودکار» کلیک کنید.</div>`
            }
          </div>
        </div>

        <!-- AI Raw Text / Directory Parser Card -->
        <form class="card" id="aiTextParseForm">
          <h2 style="font-size:1.1rem; font-weight:900; margin-bottom:8px;">
            🧠 استخراج‌گر هوشمند متن آزاد (هوش مصنوعی + پارسر شماره)
          </h2>
          <p style="font-size:0.83rem; color:var(--text-secondary); margin-bottom:10px;">
            اگر متن نامرتبی از صفحات وب، کانال‌های تلگرام/بله املاک، یا فهرست آژانس‌ها کپی کرده‌اید، اینجا بچسبانید تا هوش مصنوعی به‌صورت خودکار <strong>نام مشاور، نام املاک، منطقه و شماره موبایل</strong> را بیرون بکشد و به صف اضافه کند:
          </p>
          <div class="field" style="margin-bottom:10px;">
            <label>منطقه پیش‌فرض متن:</label>
            <select id="aiParseDefaultDistrict" style="padding:7px; border:1px solid var(--border-medium); border-radius:8px; width:100%;">
              ${[1, 2, 3, 4, 5, 6, 7, 8]
                .map((n) => `<option value="منطقه ${n}">منطقه ${toPersianDigits(n)}</option>`)
                .join('')}
            </select>
          </div>
          <div class="field" style="margin-bottom:10px;">
            <textarea id="aiParseTextarea" rows="6" placeholder="متن کپی‌شده از سایت‌ها یا آگهی‌ها را اینجا بچسبانید..."></textarea>
          </div>
          <button type="submit" class="btn btn-outline" style="width:100%;">✨ استخراج خودکار مشخصات و شماره‌ها</button>
        </form>
      </div>

      <!-- Discovered Leads Table -->
      <div class="card">
        <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px; margin-bottom:12px;">
          <div style="display:flex; flex-wrap:wrap; gap:6px;">
            ${[
              ['all', 'همه موارد'],
              ['divar_ext', `🧩 ثبت‌شده از اکستنشن (${toPersianDigits(stats.divarExtLeads || 0)})`],
              ['with_phone', '📱 دارای شماره موبایل'],
              ['divar_unique', '🏠 مشاورین یکتای دیوار'],
              ['without_phone', 'بدون موبایل (آماده تکمیل از دیوار)'],
            ]
              .map(
                ([k, lbl]) => `
              <button type="button" class="btn btn-sm ${discoveryFilter === k ? 'btn-primary' : 'btn-outline'}" data-disc-filter="${k}">${lbl}</button>
            `
              )
              .join('')}
          </div>

          <form id="discoverySearchForm" style="display:flex; gap:6px;">
            <input type="text" id="discoverySearchInput" value="${escapeHtml(discoverySearch)}" placeholder="جستجوی نام، املاک، محله..." style="padding:6px 10px; border:1px solid var(--border-medium); border-radius:8px;" />
            <button type="submit" class="btn btn-outline btn-sm">فیلتر</button>
          </form>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>منبع</th>
                <th>نام مشاور</th>
                <th>نام دفتر املاک</th>
                <th>منطقه / محله</th>
                <th>شماره موبایل (09...)</th>
                <th>لینک / ثبت سریع</th>
              </tr>
            </thead>
            <tbody>
              ${
                leads.length === 0
                  ? `<tr><td colspan="6" style="text-align:center; padding:24px; color:var(--text-muted);">موردی یافت نشد.</td></tr>`
                  : leads
                      .map(
                        (r) => `
                    <tr data-disc-row="${r.id}">
                      <td>
                        <span class="tag ${r.added_via_extension ? 'olive' : ''}" style="font-size:0.72rem;">
                          ${
                            r.added_via_extension
                              ? '🧩 اکستنشن دیوار'
                              : r.source === 'divar'
                              ? `دیوار (${toPersianDigits(r.active_ads_count)} آگهی)`
                              : 'وب عمومی'
                          }
                        </span>
                      </td>
                      <td>
                        <input type="text" class="disc-name" value="${escapeHtml(r.full_name || '')}" placeholder="نام مشاور..." style="width:135px; padding:5px; border:1px solid var(--border-light); border-radius:6px;" />
                      </td>
                      <td>
                        <input type="text" class="disc-agency" value="${escapeHtml(r.agency_name || '')}" placeholder="نام املاک..." style="width:140px; padding:5px; border:1px solid var(--border-light); border-radius:6px;" />
                      </td>
                      <td>
                        <strong>${escapeHtml(r.district)}</strong>
                        <div style="font-size:0.76rem; color:var(--text-secondary);">${escapeHtml(r.neighborhood || '')}</div>
                      </td>
                      <td>
                        <div style="display:flex; align-items:center; gap:5px;">
                          <input type="tel" class="disc-phone ltr" value="${escapeHtml(r.phone || '')}" placeholder="0912..." style="width:120px; padding:5px; border:1px solid ${
                            r.phone ? '#86efac' : 'var(--border-medium)'
                          }; border-radius:6px;" />
                          ${
                            r.phone && (r.in_outreach_queue || r.imported_to_outreach)
                              ? `<span title="وارد صف ارسال شده است" style="color:#16a34a; font-weight:bold; font-size:0.78rem; white-space:nowrap;">✅ در صف</span>`
                              : ''
                          }
                        </div>
                        ${r.landline ? `<div class="ltr" style="font-size:0.72rem; color:var(--text-muted);">ثابت: ${escapeHtml(r.landline)}</div>` : ''}
                      </td>
                      <td>
                        <div style="display:flex; gap:6px; align-items:center;">
                          <button type="button" class="btn btn-primary btn-sm save-disc-lead-btn">ذخیره در صف</button>
                          ${
                            r.listing_url
                              ? `<a href="${escapeHtml(
                                  r.listing_url.split('#')[0] + '#nokabin_lead=' + r.id
                                )}" target="_blank" class="btn btn-outline btn-sm" title="${escapeHtml(r.listing_title || '')}">مشاهده منبع ↗</a>`
                              : ''
                          }
                          <button type="button" class="btn btn-outline btn-sm delete-disc-lead-btn" title="حذف این مورد" style="color:#b91c1c; border-color:#fecaca;">🗑</button>
                        </div>
                      </td>
                    </tr>
                  `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
      </div>
    `;

    if (data.extensionToken) {
      try {
        localStorage.setItem('nokabin_ext_token', data.extensionToken);
        window.postMessage({ type: 'NOKABIN_EXT_SYNC', token: data.extensionToken, origin: window.location.origin }, '*');
      } catch {}
    }

    document.getElementById('divarStartBtn')?.addEventListener('click', async () => {
      try {
        showToast('در حال راه‌اندازی مرورگر دیوار...', 'info');
        await apiFetch('/api/outreach/discovery/divar/start', { method: 'POST' });
        await renderDiscoverySubTab(subContainer, rootContainer);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('divarShotBtn')?.addEventListener('click', async () => {
      try {
        await apiFetch('/api/outreach/discovery/divar/screenshot', { method: 'POST' });
        await renderDiscoverySubTab(subContainer, rootContainer);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('divarLogoutBtn')?.addEventListener('click', async () => {
      try {
        await apiFetch('/api/outreach/discovery/divar/logout', { method: 'POST' });
        showToast('نشست دیوار بسته شد.', 'info');
        await renderDiscoverySubTab(subContainer, rootContainer);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('divarPhoneForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const phone = document.getElementById('divarPhoneInput').value.trim();
      if (!phone) return;
      try {
        showToast('در حال ارسال شماره به دیوار...', 'info');
        const res = await apiFetch('/api/outreach/discovery/divar/login-phone', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ phone }),
        });
        showToast(res.message || 'کد تایید ارسال شد.', 'success');
        await renderDiscoverySubTab(subContainer, rootContainer);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('divarOtpForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const code = document.getElementById('divarOtpInput').value.trim();
      if (!code) return;
      try {
        showToast('در حال ثبت کد تایید دیوار...', 'info');
        const res = await apiFetch('/api/outreach/discovery/divar/login-otp', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code }),
        });
        showToast(res.message || 'ورود به دیوار انجام شد.', 'success');
        await renderDiscoverySubTab(subContainer, rootContainer);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    const dvShot = document.getElementById('divarLiveShotImg');
    if (dvShot) {
      dvShot.addEventListener('click', async (e) => {
        const rect = dvShot.getBoundingClientRect();
        const x = Math.round(((e.clientX - rect.left) * 1280) / rect.width);
        const y = Math.round(((e.clientY - rect.top) * 820) / rect.height);
        try {
          await apiFetch('/api/outreach/discovery/divar/interact', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'click', x, y }),
          });
          await renderDiscoverySubTab(subContainer, rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    }

    subContainer.querySelectorAll('input[name="discDistrict"]').forEach((cb) => {
      cb.addEventListener('change', () => {
        selectedDiscoveryDistricts = Array.from(
          subContainer.querySelectorAll('input[name="discDistrict"]:checked')
        ).map((el) => el.value);
      });
    });

    document.getElementById('discoveryModeSelect')?.addEventListener('change', (e) => {
      selectedDiscoveryMode = e.target.value;
    });

    document.getElementById('startDiscoveryBtn')?.addEventListener('click', async () => {
      try {
        const districts = Array.from(
          subContainer.querySelectorAll('input[name="discDistrict"]:checked')
        ).map((el) => el.value);
        const mode = document.getElementById('discoveryModeSelect').value;
        const res = await apiFetch('/api/outreach/discovery/start', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode, districts, autoImportToOutreach: true }),
        });
        showToast(res.message, 'success');
        await renderDiscoverySubTab(subContainer, rootContainer);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('stopDiscoveryBtn')?.addEventListener('click', async () => {
      try {
        const res = await apiFetch('/api/outreach/discovery/stop', { method: 'POST' });
        showToast(res.message, 'info');
        setTimeout(() => renderDiscoverySubTab(subContainer, rootContainer), 1200);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('pushDiscoveredToOutreachBtn')?.addEventListener('click', async () => {
      try {
        const res = await apiFetch('/api/outreach/discovery/import-to-outreach', { method: 'POST' });
        showToast(res.message, 'success');
        renderOutreachAdminTab(rootContainer);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    document.getElementById('aiTextParseForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const rawText = document.getElementById('aiParseTextarea').value.trim();
      const defaultDistrict = document.getElementById('aiParseDefaultDistrict').value;
      if (!rawText) return;
      try {
        showToast('در حال استخراج هوشمند مشخصات و شماره‌ها...', 'info');
        const res = await apiFetch('/api/outreach/discovery/parse-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rawText, defaultDistrict, autoImportToOutreach: true }),
        });
        showToast(res.message, 'success');
        document.getElementById('aiParseTextarea').value = '';
        await renderDiscoverySubTab(subContainer, rootContainer);
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    subContainer.querySelectorAll('[data-disc-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        discoveryFilter = btn.dataset.discFilter;
        renderDiscoverySubTab(subContainer, rootContainer);
      });
    });

    document.getElementById('discoverySearchForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      discoverySearch = document.getElementById('discoverySearchInput').value.trim();
      renderDiscoverySubTab(subContainer, rootContainer);
    });

    subContainer.querySelectorAll('.save-disc-lead-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const row = btn.closest('tr');
        const id = row.dataset.discRow;
        try {
          const res = await apiFetch(`/api/outreach/discovery/leads/${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              fullName: row.querySelector('.disc-name').value,
              agencyName: row.querySelector('.disc-agency').value,
              phone: row.querySelector('.disc-phone').value,
            }),
          });
          showToast(res.message, 'success');
          await renderDiscoverySubTab(subContainer, rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    subContainer.querySelectorAll('.delete-disc-lead-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const row = btn.closest('tr');
        const id = row.dataset.discRow;
        if (!confirm('آیا از حذف این مورد اطمینان دارید؟')) return;
        try {
          const res = await apiFetch(`/api/outreach/discovery/leads/${id}`, { method: 'DELETE' });
          showToast(res.message || 'حذف شد.', 'info');
          await renderDiscoverySubTab(subContainer, rootContainer);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    // Auto-poll while Divar browser is launching
    if (dv.status === 'launching') {
      setTimeout(async () => {
        if (activeSubTab !== 'discovery' || !document.getElementById('divarStartBtn')) return;
        try {
          await renderDiscoverySubTab(subContainer, rootContainer);
        } catch {}
      }, 3000);
    }

    // In-place silent progress update while discovery job is running (no page jump!)
    if (isRunning) {
      window._discoveryPollTimer = setInterval(async () => {
        if (activeSubTab !== 'discovery' || !document.getElementById('discoveryJobBox')) {
          clearInterval(window._discoveryPollTimer);
          window._discoveryPollTimer = null;
          return;
        }
        try {
          const nextData = await apiFetch(`/api/outreach/discovery/overview?${qs.toString()}`);
          const job = nextData.latestJob;
          const box = document.getElementById('discoveryJobBox');
          if (box && job) {
            box.innerHTML = `
              <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
                <strong>وضعیت: ${escapeHtml(job.progress_label || job.status)}</strong>
                <span>صفحات بررسی‌شده: <strong>${toPersianDigits(job.pages_scanned || 0)}</strong> | یافت‌شده: <strong>${toPersianDigits(job.leads_found || 0)}</strong> (${toPersianDigits(job.phones_found || 0)} موبایل)</span>
              </div>
              ${
                Array.isArray(job.logs) && job.logs.length > 0
                  ? `<div style="max-height:110px; overflow-y:auto; background:#fff; padding:8px; border-radius:6px; border:1px solid var(--border-light); font-size:0.76rem; line-height:1.7;">${job.logs
                      .slice()
                      .reverse()
                      .map((l) => `<div>${escapeHtml(l)}</div>`)
                      .join('')}</div>`
                  : ''
              }
            `;
            if (job.status !== 'running') {
              clearInterval(window._discoveryPollTimer);
              window._discoveryPollTimer = null;
              renderDiscoverySubTab(subContainer, rootContainer);
            }
          }
        } catch {}
      }, 4000);
    }
  }
})();
