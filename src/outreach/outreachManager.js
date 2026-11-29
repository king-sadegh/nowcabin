const fs = require('fs');
const path = require('path');
const config = require('../config');
const { db, getSetting, setSetting } = require('../db');
const { syncReferralCommission } = require('../routes/inspections');
const { WhatsAppClient } = require('./whatsappClient');
const { BaleWebClient } = require('./baleClient');
const { evaluateAgentReply, renderCampaignTemplate, buildReferralLink } = require('./ruleEngine');

function getTehranDateHour() {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Tehran',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
    }).formatToParts(now);
    const map = {};
    for (const p of parts) map[p.type] = p.value;
    return {
      dateStr: `${map.year}-${map.month}-${map.day}`,
      hour: Number(map.hour) % 24,
    };
  } catch {
    return {
      dateStr: now.toISOString().slice(0, 10),
      hour: now.getHours(),
    };
  }
}

function parseTemplatesJson(raw) {
  try {
    const parsed = JSON.parse(raw || '[]');
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((s) => String(s || '').trim()).filter(Boolean);
    }
  } catch {}
  return [
    'سلام {{name}}، مشاور محترم {{district}} 🌹\nمن از مجموعه تخصصی «نوکابین» پیام می‌دم. ما کابینت‌های قدیمی رو بدون تخریب و تعویض، با رنگ پلی‌اورتان در ۱۵ روز کاری با یک‌دهم هزینه تعویض (حدود ۷۰ میلیون به‌جای ۷۰۰ میلیون) نو می‌کنیم.\nبرای مشاورین املاک محترم {{district}}، ۵٪ پورسانت نقدی (~۳.۵ میلیون تومان) + ۲ میلیون تخفیف ویژه برای مشتری در نظر گرفتیم.\nمایل هستید شرایط همکاری و لینک اختصاصی‌تون رو بفرستم؟',
  ];
}

class OutreachManager {
  constructor() {
    this.waAccounts = [
      new WhatsAppClient({
        accountId: 'wa_1',
        label: 'خط واتس‌اپ ۱ (اصلی)',
        authDir: path.join(config.DATA_DIR, 'wa_auth'),
        proxySettingKey: 'outreach_wa_proxy_url',
        fallbackProxySettingKey: 'outreach_wa_proxy_url',
      }),
      new WhatsAppClient({
        accountId: 'wa_2',
        label: 'خط واتس‌اپ ۲ (شماره دوم)',
        authDir: path.join(config.DATA_DIR, 'wa_auth_2'),
        proxySettingKey: 'outreach_wa_proxy_url_2',
        fallbackProxySettingKey: 'outreach_wa_proxy_url',
      }),
    ];

    this.baleAccounts = [
      new BaleWebClient({
        accountId: 'bale_1',
        label: 'خط بله ۱ (اصلی)',
        profileDir: path.join(config.DATA_DIR, 'bale_profile'),
        proxySettingKey: 'outreach_bale_proxy_url',
      }),
      new BaleWebClient({
        accountId: 'bale_2',
        label: 'خط بله ۲ (شماره دوم)',
        profileDir: path.join(config.DATA_DIR, 'bale_profile_2'),
        proxySettingKey: 'outreach_bale_proxy_url_2',
      }),
    ];

    // Primary aliases for backwards compatibility
    this.wa = this.waAccounts[0];
    this.bale = this.baleAccounts[0];

    this.accountNextSendAt = new Map();
    this.accountConsecutiveErrors = new Map();
    this.processingAccounts = new Set();
    this.inFlightContactIds = new Set();
    this.schedulerTimer = null;
    this.watchdogTimer = null;

    this._bindEvents();
  }

  getAccountClient(channel, accountId = '') {
    const list = channel === 'bale' ? this.baleAccounts : this.waAccounts;
    if (accountId) {
      const exact = list.find((a) => a.accountId === accountId);
      if (exact) return exact;
    }
    const connected = list.find((a) => a.status === 'connected');
    return connected || list[0];
  }

  init() {
    // Auto-resume all WhatsApp accounts that have saved credentials on disk
    for (const waClient of this.waAccounts) {
      if (waClient.hasSavedSession()) {
        waClient.start().catch((err) => {
          console.error(`[Outreach] Auto-start ${waClient.accountId} error:`, err.message);
        });
      }
    }

    // Auto-resume all Bale Web browsers that have saved profiles on disk
    this.baleAccounts.forEach((baleClient, idx) => {
      if (baleClient.hasSavedProfile()) {
        setTimeout(() => {
          baleClient.start().catch((err) => {
            console.error(`[Outreach] Auto-start ${baleClient.accountId} error:`, err.message);
          });
        }, 2000 + idx * 2500);
      }
    });

    if (this.schedulerTimer) clearInterval(this.schedulerTimer);
    this.schedulerTimer = setInterval(() => {
      this.runSchedulerTick().catch((err) => {
        console.error('[Outreach] Scheduler tick error:', err.message);
      });
    }, 10000);

    // 30s Always-On Keep-Alive Watchdog: automatically recovers all WhatsApp & Bale accounts if disconnected/errored
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.watchdogTimer = setInterval(() => {
      for (const waClient of this.waAccounts) {
        if (
          waClient.hasSavedSession() &&
          !waClient.manualStop &&
          (waClient.status === 'disconnected' || waClient.status === 'error')
        ) {
          waClient.start().catch(() => {});
        }
      }
      for (const baleClient of this.baleAccounts) {
        if (
          baleClient.hasSavedProfile() &&
          (baleClient.status === 'disconnected' ||
            baleClient.status === 'error' ||
            !baleClient.page ||
            baleClient.page.isClosed())
        ) {
          baleClient.start().catch(() => {});
        }
      }
    }, 30000);
  }

  _bindEvents() {
    for (const waClient of this.waAccounts) {
      waClient.on('inbound_message', (payload) => {
        this.handleInboundMessage(payload).catch((err) => {
          console.error(`[Outreach] ${waClient.accountId} inbound error:`, err.message);
        });
      });

      waClient.on('human_outbound', (payload) => {
        this.handleHumanPhoneTakeover(payload).catch((err) => {
          console.error(`[Outreach] ${waClient.accountId} human takeover error:`, err.message);
        });
      });
    }

    for (const baleClient of this.baleAccounts) {
      baleClient.on('inbound_message', (payload) => {
        this.handleInboundMessage(payload).catch((err) => {
          console.error(`[Outreach] ${baleClient.accountId} inbound error:`, err.message);
        });
      });
    }
  }

  getOutreachSettings() {
    return {
      waCampaignEnabled: getSetting('outreach_wa_campaign_enabled', 'false') === 'true',
      baleCampaignEnabled: getSetting('outreach_bale_campaign_enabled', 'false') === 'true',
      splitMode: getSetting('outreach_split_mode', 'alternating') || 'alternating',
      autoReplyEnabled: getSetting('outreach_auto_reply_enabled', 'true') === 'true',
      warmupEnabled: getSetting('outreach_warmup_enabled', 'true') === 'true',
      waDailyLimit: Math.max(1, Number(getSetting('outreach_wa_daily_limit', '45')) || 45),
      baleDailyLimit: Math.max(1, Number(getSetting('outreach_bale_daily_limit', '40')) || 40),
      minDelaySec: Math.max(15, Number(getSetting('outreach_min_delay_sec', '90')) || 90),
      maxDelaySec: Math.max(30, Number(getSetting('outreach_max_delay_sec', '210')) || 210),
      workHourStart: Number(getSetting('outreach_work_hour_start', '9')) || 9,
      workHourEnd: Number(getSetting('outreach_work_hour_end', '21')) || 21,
      waProxyUrl: getSetting('outreach_wa_proxy_url', ''),
      waProxyUrl2: getSetting('outreach_wa_proxy_url_2', ''),
      baleProxyUrl: getSetting('outreach_bale_proxy_url', ''),
      baleProxyUrl2: getSetting('outreach_bale_proxy_url_2', ''),
      adminAlertPhone: config.normalizePhone(getSetting('outreach_admin_alert_phone', config.ADMIN_PHONE)),
      adminAlertChannel: getSetting('outreach_admin_alert_channel', 'both'),
      templates: parseTemplatesJson(getSetting('outreach_templates_json', '[]')),
      waStartedDate: getSetting('outreach_wa_started_date', ''),
      baleStartedDate: getSetting('outreach_bale_started_date', ''),
    };
  }

  updateOutreachSettings(patch = {}) {
    const map = {
      waCampaignEnabled: 'outreach_wa_campaign_enabled',
      baleCampaignEnabled: 'outreach_bale_campaign_enabled',
      splitMode: 'outreach_split_mode',
      autoReplyEnabled: 'outreach_auto_reply_enabled',
      warmupEnabled: 'outreach_warmup_enabled',
      waDailyLimit: 'outreach_wa_daily_limit',
      baleDailyLimit: 'outreach_bale_daily_limit',
      minDelaySec: 'outreach_min_delay_sec',
      maxDelaySec: 'outreach_max_delay_sec',
      workHourStart: 'outreach_work_hour_start',
      workHourEnd: 'outreach_work_hour_end',
      waProxyUrl: 'outreach_wa_proxy_url',
      waProxyUrl2: 'outreach_wa_proxy_url_2',
      baleProxyUrl: 'outreach_bale_proxy_url',
      baleProxyUrl2: 'outreach_bale_proxy_url_2',
      adminAlertPhone: 'outreach_admin_alert_phone',
      adminAlertChannel: 'outreach_admin_alert_channel',
    };

    for (const [jsKey, dbKey] of Object.entries(map)) {
      if (patch[jsKey] !== undefined) {
        const val =
          typeof patch[jsKey] === 'boolean'
            ? patch[jsKey]
              ? 'true'
              : 'false'
            : String(patch[jsKey]).trim();
        setSetting(dbKey, val);
      }
    }

    if (Array.isArray(patch.templates)) {
      const cleaned = patch.templates.map((t) => String(t || '').trim()).filter(Boolean);
      if (cleaned.length > 0) {
        setSetting('outreach_templates_json', JSON.stringify(cleaned));
      }
    }

    const { dateStr } = getTehranDateHour();
    if (patch.waCampaignEnabled === true && !getSetting('outreach_wa_started_date', '')) {
      setSetting('outreach_wa_started_date', dateStr);
    }
    if (patch.baleCampaignEnabled === true && !getSetting('outreach_bale_started_date', '')) {
      setSetting('outreach_bale_started_date', dateStr);
    }

    return this.getOutreachSettings();
  }

  /**
   * Computes effective daily cap (per phone line) with gradual warm-up if enabled.
   */
  getEffectiveDailyCap(channel, settings) {
    const maxCap = channel === 'whatsapp' ? settings.waDailyLimit : settings.baleDailyLimit;
    if (!settings.warmupEnabled) return maxCap;

    const startedDate = channel === 'whatsapp' ? settings.waStartedDate : settings.baleStartedDate;
    if (!startedDate) return Math.min(maxCap, 15);

    const startMs = Date.parse(startedDate);
    if (Number.isNaN(startMs)) return maxCap;
    const daysElapsed = Math.max(0, Math.floor((Date.now() - startMs) / (1000 * 60 * 60 * 24)));

    if (daysElapsed < 2) return Math.min(maxCap, 15);
    if (daysElapsed < 4) return Math.min(maxCap, 25);
    if (daysElapsed < 7) return Math.min(maxCap, 35);
    return maxCap;
  }

  getSentTodayCount(channel, accountId = null) {
    const sentCol = channel === 'whatsapp' ? 'wa_sent_at' : 'bale_sent_at';
    const acctCol = channel === 'whatsapp' ? 'wa_account_id' : 'bale_account_id';
    const primaryId = channel === 'whatsapp' ? 'wa_1' : 'bale_1';

    if (accountId) {
      if (accountId === primaryId) {
        const row = db
          .prepare(
            `SELECT COUNT(*) AS c FROM outreach_contacts WHERE ${sentCol} >= date('now') AND (${acctCol} = ? OR ${acctCol} = '')`
          )
          .get(accountId);
        return Number(row?.c || 0);
      }
      const row = db
        .prepare(
          `SELECT COUNT(*) AS c FROM outreach_contacts WHERE ${sentCol} >= date('now') AND ${acctCol} = ?`
        )
        .get(accountId);
      return Number(row?.c || 0);
    }

    const row = db
      .prepare(`SELECT COUNT(*) AS c FROM outreach_contacts WHERE ${sentCol} >= date('now')`)
      .get();
    return Number(row?.c || 0);
  }

  /**
   * Bulk imports contacts from CSV/TSV/lines or JSON array.
   * Supports up to 2000+ numbers in a single fast SQLite transaction.
   */
  importContacts({ rawText = '', contacts = [], defaultDistrict = 'شمال و شرق تهران' } = {}) {
    const parsedRows = [];

    if (Array.isArray(contacts) && contacts.length > 0) {
      for (const c of contacts) {
        parsedRows.push({
          phone: config.normalizePhone(c.phone || ''),
          fullName: String(c.fullName || c.full_name || c.name || '').trim(),
          agencyName: String(c.agencyName || c.agency_name || c.agency || '').trim(),
          district: String(c.district || defaultDistrict || 'شمال و شرق تهران').trim(),
          notes: String(c.notes || '').trim(),
        });
      }
    }

    if (rawText && typeof rawText === 'string') {
      const lines = rawText.split(/\r?\n/);
      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;

        // Skip header row
        if (/^(phone|mobile|شماره|نام|ردیف)/i.test(line) && !/09\d{9}/.test(config.normalizePhone(line))) {
          continue;
        }

        // Split by English comma, Persian comma (،), semicolon, tab, or pipe
        const parts = line.split(/[,،;\t|]/).map((s) => s.trim());
        let phone = '';
        let fullName = '';
        let agencyName = '';
        let district = defaultDistrict || 'شمال و شرق تهران';

        // Find which column holds an Iranian mobile number
        let phoneIdx = -1;
        for (let i = 0; i < parts.length; i++) {
          const candidate = config.normalizePhone(parts[i]);
          if (config.isValidIranMobile(candidate)) {
            phone = candidate;
            phoneIdx = i;
            break;
          }
        }

        // Fallback: regex extract phone anywhere in line
        if (!phone) {
          const match = config.normalizePhone(line).match(/09\d{9}/);
          if (match) phone = match[0];
        }

        if (!phone) continue;

        const otherCols = parts.filter((_, idx) => idx !== phoneIdx && Boolean(_));
        if (otherCols.length >= 1) fullName = otherCols[0];
        if (otherCols.length >= 2) agencyName = otherCols[1];
        if (otherCols.length >= 3) district = otherCols[2];

        parsedRows.push({
          phone,
          fullName,
          agencyName,
          district: district || defaultDistrict || 'شمال و شرق تهران',
          notes: '',
        });
      }
    }

    let inserted = 0;
    let updated = 0;
    let invalid = 0;
    const seen = new Set();

    const existingStmt = db.prepare('SELECT id, full_name, agency_name, district FROM outreach_contacts WHERE phone = ?');
    const insertStmt = db.prepare(`
      INSERT INTO outreach_contacts (phone, full_name, agency_name, district, notes)
      VALUES (?, ?, ?, ?, ?)
    `);
    const updateStmt = db.prepare(`
      UPDATE outreach_contacts
      SET full_name = CASE WHEN ? != '' THEN ? ELSE full_name END,
          agency_name = CASE WHEN ? != '' THEN ? ELSE agency_name END,
          district = CASE WHEN ? != '' THEN ? ELSE district END,
          updated_at = datetime('now')
      WHERE id = ?
    `);

    db.exec('BEGIN');
    try {
      for (const row of parsedRows) {
        if (!config.isValidIranMobile(row.phone)) {
          invalid++;
          continue;
        }
        if (seen.has(row.phone)) continue;
        seen.add(row.phone);

        // Skip admin's own number
        if (row.phone === config.ADMIN_PHONE) continue;

        const existing = existingStmt.get(row.phone);
        if (!existing) {
          insertStmt.run(
            row.phone,
            row.fullName || '',
            row.agencyName || '',
            row.district || 'شمال و شرق تهران',
            row.notes || ''
          );
          inserted++;
        } else {
          updateStmt.run(
            row.fullName,
            row.fullName,
            row.agencyName,
            row.agencyName,
            row.district,
            row.district,
            existing.id
          );
          updated++;
        }
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return {
      ok: true,
      inserted,
      updated,
      invalid,
      totalProcessed: inserted + updated,
    };
  }

  /**
   * Registers or upgrades a contact as an approved Real Estate Agent in NoKabin's main users/agent_applications tables.
   */
  ensureAgentRegisteredInSystem(contact, preferredMessenger = 'whatsapp') {
    const phone = config.normalizePhone(contact.phone);
    if (!config.isValidIranMobile(phone)) return null;

    const fullName = (contact.full_name || '').trim() || `مشاور املاک (${phone})`;
    const agencyName = (contact.agency_name || '').trim();
    const district = (contact.district || '').trim() || 'شمال و شرق تهران';
    const messenger = preferredMessenger === 'bale' ? 'bale' : 'whatsapp';
    const defaultCommission = Number(
      getSetting('default_commission_percent', config.DEFAULT_AGENT_COMMISSION_PERCENT)
    );

    let user = db.prepare('SELECT * FROM users WHERE phone = ?').get(phone);
    if (!user) {
      const info = db
        .prepare(`
          INSERT INTO users (phone, full_name, role, messenger, agency_name, commission_percent, is_approved)
          VALUES (?, ?, 'agent', ?, ?, ?, 1)
        `)
        .run(phone, fullName, messenger, agencyName, defaultCommission);
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    } else {
      const nextRole = user.role === 'admin' ? 'admin' : 'agent';
      db.prepare(`
        UPDATE users
        SET role = ?,
            full_name = CASE WHEN full_name = '' THEN ? ELSE full_name END,
            agency_name = CASE WHEN agency_name = '' AND ? != '' THEN ? ELSE agency_name END,
            messenger = COALESCE(messenger, ?)
        WHERE id = ?
      `).run(nextRole, fullName, agencyName, agencyName, messenger, user.id);
      user = db.prepare('SELECT * FROM users WHERE id = ?').get(user.id);
    }

    const appExists = db.prepare('SELECT id FROM agent_applications WHERE phone = ?').get(phone);
    if (!appExists) {
      db.prepare(`
        INSERT INTO agent_applications (user_id, full_name, phone, agency_name, district, messenger, notes, status)
        VALUES (?, ?, ?, ?, ?, ?, 'ثبت خودکار از کمپین دعوت مشاورین املاک', 'approved')
      `).run(user.id, fullName, phone, agencyName, district, messenger);
    }

    // Retroactively link any inspection requests with this agent's phone
    const existingReferrals = db
      .prepare('SELECT id, contract_amount_toman FROM inspection_requests WHERE referrer_phone = ?')
      .all(phone);
    for (const r of existingReferrals) {
      syncReferralCommission(r.id, phone, r.contract_amount_toman);
    }

    db.prepare(`
      UPDATE outreach_contacts
      SET registered_agent_id = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(user.id, contact.id);

    return user;
  }

  /**
   * Handles when the admin replies directly from their WhatsApp mobile app on the separate phone line.
   * Automatically pauses the bot for that contact so the bot never interrupts the admin.
   */
  async handleHumanPhoneTakeover({ channel, accountId = '', phone, text, externalId }) {
    const norm = config.normalizePhone(phone);
    if (!config.isValidIranMobile(norm) || norm === config.ADMIN_PHONE) return;

    let contact = db.prepare('SELECT * FROM outreach_contacts WHERE phone = ?').get(norm);
    if (!contact) return;

    db.prepare(`
      INSERT INTO outreach_messages (contact_id, channel, account_id, direction, sender_type, body, external_id)
      VALUES (?, ?, ?, 'outbound', 'admin', ?, ?)
    `).run(contact.id, channel, accountId || '', text, externalId || '');

    db.prepare(`
      UPDATE outreach_contacts
      SET bot_paused = 1,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(contact.id);
  }

  /**
   * Handles any incoming message from an agent on WhatsApp or Bale.
   */
  async handleInboundMessage({ channel, accountId = '', phone, text, pushName = '', externalId = '' }) {
    const norm = config.normalizePhone(phone);
    if (!config.isValidIranMobile(norm)) return;

    const settings = this.getOutreachSettings();
    // Ignore messages coming from the admin alert phone to prevent feedback loops
    if (norm === settings.adminAlertPhone) return;

    const acctCol = channel === 'whatsapp' ? 'wa_account_id' : 'bale_account_id';
    let contact = db.prepare('SELECT * FROM outreach_contacts WHERE phone = ?').get(norm);
    if (!contact) {
      const info = db
        .prepare(`
          INSERT INTO outreach_contacts (phone, full_name, wa_status, bale_status, ${acctCol})
          VALUES (?, ?, ?, ?, ?)
        `)
        .run(
          norm,
          pushName || '',
          channel === 'whatsapp' ? 'replied' : 'queued',
          channel === 'bale' ? 'replied' : 'queued',
          accountId || ''
        );
      contact = db.prepare('SELECT * FROM outreach_contacts WHERE id = ?').get(info.lastInsertRowid);
    } else if (!contact.full_name && pushName) {
      db.prepare('UPDATE outreach_contacts SET full_name = ? WHERE id = ?').run(pushName, contact.id);
      contact.full_name = pushName;
    }

    // Deduplicate identical externalId if present
    if (externalId) {
      const dup = db
        .prepare('SELECT id FROM outreach_messages WHERE contact_id = ? AND external_id = ?')
        .get(contact.id, externalId);
      if (dup) return;
    }

    // Record inbound message
    db.prepare(`
      INSERT INTO outreach_messages (contact_id, channel, account_id, direction, sender_type, body, external_id)
      VALUES (?, ?, ?, 'inbound', 'contact', ?, ?)
    `).run(contact.id, channel, accountId || '', text, externalId || '');

    const statusCol = channel === 'whatsapp' ? 'wa_status' : 'bale_status';
    const timeCol = channel === 'whatsapp' ? 'wa_last_msg_at' : 'bale_last_msg_at';

    const currentStatus = contact[statusCol];
    const nextStatus = currentStatus === 'registered' ? 'registered' : 'replied';

    db.prepare(`
      UPDATE outreach_contacts
      SET ${statusCol} = ?,
          ${timeCol} = datetime('now'),
          ${acctCol} = CASE WHEN ? != '' THEN ? ELSE ${acctCol} END,
          unread_count = unread_count + 1,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(nextStatus, accountId || '', accountId || '', contact.id);

    // Refresh contact row
    contact = db.prepare('SELECT * FROM outreach_contacts WHERE id = ?').get(contact.id);

    // If bot is paused for this contact (either already serious or admin took over), still notify admin if needed and stop
    if (contact.bot_paused) {
      if (contact.is_serious) {
        await this.notifyAdminSeriousLead(contact, channel, text, contact.serious_reason || 'پیام جدید از مشاور جدی');
      }
      return;
    }

    // Evaluate with Persian Rule & Keyword Engine
    const decision = evaluateAgentReply(text, contact);

    if (decision.isOptOut) {
      db.prepare(`
        UPDATE outreach_contacts
        SET wa_status = CASE WHEN ? = 'whatsapp' OR wa_status = 'queued' THEN 'opted_out' ELSE wa_status END,
            bale_status = CASE WHEN ? = 'bale' OR bale_status = 'queued' THEN 'opted_out' ELSE bale_status END,
            bot_paused = 1,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(channel, channel, contact.id);
    }

    if (decision.autoRegisterAgent) {
      this.ensureAgentRegisteredInSystem(contact, channel);
      db.prepare(`
        UPDATE outreach_contacts
        SET ${statusCol} = 'registered',
            updated_at = datetime('now')
        WHERE id = ?
      `).run(contact.id);
    }

    if (decision.isSerious) {
      db.prepare(`
        UPDATE outreach_contacts
        SET is_serious = 1,
            serious_reason = ?,
            serious_at = datetime('now'),
            bot_paused = 1,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(decision.seriousReason || 'مورد جدی همکاری', contact.id);
    }

    // Send automatic rule reply if autoReplyEnabled on the same account that received the message
    if (settings.autoReplyEnabled && decision.replyText) {
      try {
        await this.sendDirectMessage(contact.id, channel, decision.replyText, {
          senderType: 'bot',
          matchedRule: decision.category,
          accountId: accountId || contact[acctCol] || '',
        });
      } catch (err) {
        console.error(`[Outreach] Failed auto-reply on ${channel} to ${contact.phone}:`, err.message);
      }
    }

    // If serious, forward summary to Admin's main number (09225603574) on WhatsApp/Bale
    if (decision.isSerious) {
      contact = db.prepare('SELECT * FROM outreach_contacts WHERE id = ?').get(contact.id);
      await this.notifyAdminSeriousLead(contact, channel, text, decision.seriousReason);
    }
  }

  /**
   * Sends a summary alert of a serious real-estate agent conversation to the admin's main phone (09225603574).
   */
  async notifyAdminSeriousLead(contact, sourceChannel, latestInboundText, reason = '') {
    const settings = this.getOutreachSettings();
    const adminPhone = config.normalizePhone(settings.adminAlertPhone || config.ADMIN_PHONE);
    if (!config.isValidIranMobile(adminPhone)) return;

    const channelLabel = sourceChannel === 'bale' ? 'پیام‌رسان بله' : 'واتس‌اپ';
    const refLink = buildReferralLink(contact.phone);

    const summaryText =
      `🔴 *هشدار مورد جدی مشاور املاک (نوکابین)*\n\n` +
      `👤 نام مشاور: ${contact.full_name || 'نامشخص'}\n` +
      `🏢 دفتر املاک: ${contact.agency_name || '-'}\n` +
      `📍 منطقه: ${contact.district || '-'}\n` +
      `📱 شماره تماس: ${contact.phone}\n` +
      `💬 پیام‌رسان: ${channelLabel}\n` +
      `🎯 علت تشخیص: ${reason || 'نیازمند ورود مدیریت'}\n\n` +
      `📩 آخرین پیام مشاور:\n«${latestInboundText}»\n\n` +
      `🔗 لینک اختصاصی مشاور:\n${refLink}\n` +
      `🛑 ربات برای این شماره متوقف شد تا شما مستقیماً در ${channelLabel} یا پنل مدیریت پاسخ دهید.`;

    const pref = settings.adminAlertChannel || 'both';
    const waClient = this.getAccountClient('whatsapp');
    const baleClient = this.getAccountClient('bale');
    const tryWa = (pref === 'both' || pref === 'whatsapp') && waClient?.status === 'connected';
    const tryBale = (pref === 'both' || pref === 'bale') && baleClient?.status === 'connected';

    if (tryWa) {
      try {
        await waClient.sendMessage(adminPhone, summaryText);
      } catch (err) {
        console.error('[Outreach] Failed sending WA alert to admin:', err.message);
      }
    }

    if (tryBale) {
      try {
        await baleClient.sendMessage(adminPhone, summaryText, { contactName: 'مدیریت نوکابین' });
      } catch (err) {
        console.error('[Outreach] Failed sending Bale alert to admin:', err.message);
      }
    }
  }

  /**
   * Sends an outbound message on WhatsApp or Bale and logs it in outreach_messages.
   */
  async sendDirectMessage(
    contactId,
    channel,
    text,
    { senderType = 'admin', matchedRule = '', templateIdx = null, accountId = '' } = {}
  ) {
    const contact = db.prepare('SELECT * FROM outreach_contacts WHERE id = ?').get(Number(contactId));
    if (!contact) {
      throw new Error('مخاطب مورد نظر یافت نشد.');
    }

    const cleanText = String(text || '').trim();
    if (!cleanText) {
      throw new Error('متن پیام نمی‌تواند خالی باشد.');
    }

    const acctCol = channel === 'whatsapp' ? 'wa_account_id' : 'bale_account_id';
    const preferredAccountId = accountId || contact[acctCol] || '';
    let client = this.getAccountClient(channel, preferredAccountId);
    if (client.status !== 'connected' && !accountId) {
      // Fallback to any connected account on that channel if the preferred one is offline
      client = this.getAccountClient(channel, '');
    }

    let sendRes;
    if (channel === 'whatsapp') {
      sendRes = await client.sendMessage(contact.phone, cleanText);
    } else if (channel === 'bale') {
      sendRes = await client.sendMessage(contact.phone, cleanText, {
        contactName: contact.full_name || `مشاور ${contact.phone}`,
      });
    } else {
      throw new Error('کانال پیام‌رسان نامعتبر است.');
    }

    db.prepare(`
      INSERT INTO outreach_messages (contact_id, channel, account_id, direction, sender_type, body, matched_rule, external_id)
      VALUES (?, ?, ?, 'outbound', ?, ?, ?, ?)
    `).run(
      contact.id,
      channel,
      client.accountId || '',
      senderType,
      cleanText,
      matchedRule || '',
      sendRes?.externalId || ''
    );

    const timeCol = channel === 'whatsapp' ? 'wa_last_msg_at' : 'bale_last_msg_at';
    db.prepare(`
      UPDATE outreach_contacts
      SET ${timeCol} = datetime('now'),
          ${acctCol} = CASE WHEN ${acctCol} = '' THEN ? ELSE ${acctCol} END,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(client.accountId || '', contact.id);

    // Only auto-pause bot when admin is replying to an existing inbound conversation (not initial manual invite)
    if (senderType === 'admin') {
      const inboundCount = db
        .prepare("SELECT COUNT(*) AS c FROM outreach_messages WHERE contact_id = ? AND direction = 'inbound'")
        .get(contact.id)?.c || 0;
      if (inboundCount > 0) {
        db.prepare('UPDATE outreach_contacts SET bot_paused = 1, unread_count = 0 WHERE id = ?').run(contact.id);
      } else {
        db.prepare('UPDATE outreach_contacts SET unread_count = 0 WHERE id = ?').run(contact.id);
      }
    }

    return sendRes;
  }

  /**
   * Selects the next eligible contact for a campaign send, enforcing:
   * 1) Never messaging the same phone number on both WhatsApp & Bale
   * 2) 1-by-1 alternating split between WhatsApp (odd IDs) and Bale (even IDs) when splitMode === 'alternating'
   * 3) Excluding any contact currently in-flight on another account/channel
   */
  _pickNextCampaignContact(channel, settings) {
    const isWa = channel === 'whatsapp';
    const statusCol = isWa ? 'wa_status' : 'bale_status';
    const otherStatusCol = isWa ? 'bale_status' : 'wa_status';
    const otherSentAtCol = isWa ? 'bale_sent_at' : 'wa_sent_at';

    const inFlightIds = Array.from(this.inFlightContactIds);
    const notInFlightClause =
      inFlightIds.length > 0 ? `AND id NOT IN (${inFlightIds.map(() => '?').join(',')})` : '';

    if (settings.splitMode === 'both_independent') {
      return db
        .prepare(`
          SELECT * FROM outreach_contacts
          WHERE ${statusCol} = 'queued'
            AND wa_status != 'opted_out'
            AND bale_status != 'opted_out'
            ${notInFlightClause}
          ORDER BY id ASC
          LIMIT 1
        `)
        .get(...inFlightIds);
    }

    // Strict Single-Messenger Exclusion: never pick a contact already sent/replied/registered on the other messenger
    const otherChannelActive = isWa
      ? settings.baleCampaignEnabled && this.baleAccounts.some((b) => b.status === 'connected')
      : settings.waCampaignEnabled && this.waAccounts.some((w) => w.status === 'connected');

    const parityTarget = isWa ? 1 : 0;
    const parityClause = otherChannelActive
      ? `AND (id % 2 = ${parityTarget} OR ${otherStatusCol} IN ('failed', 'skipped'))`
      : '';

    return db
      .prepare(`
        SELECT * FROM outreach_contacts
        WHERE ${statusCol} = 'queued'
          AND ${otherStatusCol} NOT IN ('sent', 'replied', 'registered', 'opted_out')
          AND ${otherSentAtCol} IS NULL
          AND wa_status != 'opted_out'
          AND bale_status != 'opted_out'
          ${parityClause}
          ${notInFlightClause}
        ORDER BY (CASE WHEN id % 2 = ${parityTarget} THEN 0 ELSE 1 END), id ASC
        LIMIT 1
      `)
      .get(...inFlightIds);
  }

  /**
   * Periodic background scheduler tick: runs all connected WhatsApp & Bale accounts in parallel
   * with work-hours enforcement, per-line warm-up daily caps, random human jitter, and circuit-breaker safety.
   */
  async runSchedulerTick() {
    const settings = this.getOutreachSettings();
    const { hour } = getTehranDateHour();

    const withinWorkHours =
      settings.workHourStart <= settings.workHourEnd
        ? hour >= settings.workHourStart && hour < settings.workHourEnd
        : hour >= settings.workHourStart || hour < settings.workHourEnd;

    if (!withinWorkHours) return;

    const now = Date.now();

    if (settings.waCampaignEnabled) {
      for (const waClient of this.waAccounts) {
        const nextAt = this.accountNextSendAt.get(waClient.accountId) || 0;
        if (
          waClient.status === 'connected' &&
          !this.processingAccounts.has(waClient.accountId) &&
          now >= nextAt
        ) {
          this._processNextCampaignContact('whatsapp', waClient, settings).catch((err) => {
            console.error(`[Outreach] ${waClient.accountId} campaign tick error:`, err.message);
          });
        }
      }
    }

    if (settings.baleCampaignEnabled) {
      for (const baleClient of this.baleAccounts) {
        const nextAt = this.accountNextSendAt.get(baleClient.accountId) || 0;
        if (
          baleClient.status === 'connected' &&
          !this.processingAccounts.has(baleClient.accountId) &&
          now >= nextAt
        ) {
          this._processNextCampaignContact('bale', baleClient, settings).catch((err) => {
            console.error(`[Outreach] ${baleClient.accountId} campaign tick error:`, err.message);
          });
        }
      }
    }
  }

  async _processNextCampaignContact(channel, client, settings) {
    const isWa = channel === 'whatsapp';
    const accountId = client.accountId;
    this.processingAccounts.add(accountId);
    let pickedContactId = null;

    try {
      const sentTodayByAccount = this.getSentTodayCount(channel, accountId);
      const effectiveCap = this.getEffectiveDailyCap(channel, settings);
      if (sentTodayByAccount >= effectiveCap) {
        return;
      }

      const contact = this._pickNextCampaignContact(channel, settings);
      if (!contact) {
        return;
      }

      pickedContactId = contact.id;
      this.inFlightContactIds.add(pickedContactId);

      const statusCol = isWa ? 'wa_status' : 'bale_status';
      const sentAtCol = isWa ? 'wa_sent_at' : 'bale_sent_at';
      const acctCol = isWa ? 'wa_account_id' : 'bale_account_id';
      const tplCol = isWa ? 'wa_template_idx' : 'bale_template_idx';
      const errCol = isWa ? 'wa_error' : 'bale_error';
      const otherStatusCol = isWa ? 'bale_status' : 'wa_status';
      const otherErrCol = isWa ? 'bale_error' : 'wa_error';
      const otherSkipReason = isWa
        ? 'ارسال‌شده در واتس‌اپ (جلوگیری از ارسال تکراری)'
        : 'ارسال‌شده در بله (جلوگیری از ارسال تکراری)';

      const templates = settings.templates;
      const tplIdx = contact.id % templates.length;
      const messageBody = renderCampaignTemplate(templates[tplIdx], contact);

      try {
        await this.sendDirectMessage(contact.id, channel, messageBody, {
          senderType: 'campaign',
          templateIdx: tplIdx,
          accountId,
        });

        if (settings.splitMode !== 'both_independent') {
          db.prepare(`
            UPDATE outreach_contacts
            SET ${statusCol} = 'sent',
                ${sentAtCol} = datetime('now'),
                ${acctCol} = ?,
                ${tplCol} = ?,
                ${errCol} = '',
                ${otherStatusCol} = CASE WHEN ${otherStatusCol} = 'queued' THEN 'skipped' ELSE ${otherStatusCol} END,
                ${otherErrCol} = CASE WHEN ${otherStatusCol} = 'queued' THEN ? ELSE ${otherErrCol} END,
                updated_at = datetime('now')
            WHERE id = ?
          `).run(accountId, tplIdx, otherSkipReason, contact.id);
        } else {
          db.prepare(`
            UPDATE outreach_contacts
            SET ${statusCol} = 'sent',
                ${sentAtCol} = datetime('now'),
                ${acctCol} = ?,
                ${tplCol} = ?,
                ${errCol} = '',
                updated_at = datetime('now')
            WHERE id = ?
          `).run(accountId, tplIdx, contact.id);
        }

        this.accountConsecutiveErrors.set(accountId, 0);
      } catch (err) {
        const isNotRegistered = err.code === 'NOT_ON_WHATSAPP';
        const failStatus = isNotRegistered ? 'skipped' : 'failed';

        db.prepare(`
          UPDATE outreach_contacts
          SET ${statusCol} = ?,
              ${errCol} = ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(failStatus, String(err.message || 'خطا در ارسال'), contact.id);

        if (!isNotRegistered) {
          const nextErr = (this.accountConsecutiveErrors.get(accountId) || 0) + 1;
          this.accountConsecutiveErrors.set(accountId, nextErr);

          const list = isWa ? this.waAccounts : this.baleAccounts;
          const connectedList = list.filter((a) => a.status === 'connected');
          const allErrored =
            connectedList.length > 0 &&
            connectedList.every((a) => (this.accountConsecutiveErrors.get(a.accountId) || 0) >= 5);

          if (allErrored) {
            setSetting(isWa ? 'outreach_wa_campaign_enabled' : 'outreach_bale_campaign_enabled', 'false');
            console.warn(`[Outreach] Circuit breaker paused ${channel} campaign after 5 consecutive errors.`);
          }
        }
      }

      // Schedule next send for this account with random human jitter
      const minMs = settings.minDelaySec * 1000;
      const maxMs = Math.max(minMs + 5000, settings.maxDelaySec * 1000);
      const jitterMs = minMs + Math.floor(Math.random() * (maxMs - minMs));
      this.accountNextSendAt.set(accountId, Date.now() + jitterMs);
    } finally {
      if (pickedContactId !== null) {
        this.inFlightContactIds.delete(pickedContactId);
      }
      this.processingAccounts.delete(accountId);
    }
  }

  getOverviewState() {
    const settings = this.getOutreachSettings();
    const { dateStr, hour } = getTehranDateHour();

    const counts = db
      .prepare(`
        SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN is_serious = 1 THEN 1 ELSE 0 END) AS serious_count,
          SUM(CASE WHEN unread_count > 0 THEN 1 ELSE 0 END) AS unread_Threads,
          SUM(CASE WHEN wa_status = 'queued' THEN 1 ELSE 0 END) AS wa_queued,
          SUM(CASE WHEN wa_status = 'sent' THEN 1 ELSE 0 END) AS wa_sent,
          SUM(CASE WHEN wa_status = 'replied' THEN 1 ELSE 0 END) AS wa_replied,
          SUM(CASE WHEN wa_status = 'registered' THEN 1 ELSE 0 END) AS wa_registered,
          SUM(CASE WHEN wa_status = 'opted_out' THEN 1 ELSE 0 END) AS wa_opted_out,
          SUM(CASE WHEN wa_status = 'failed' THEN 1 ELSE 0 END) AS wa_failed,
          SUM(CASE WHEN wa_status = 'skipped' THEN 1 ELSE 0 END) AS wa_skipped,
          SUM(CASE WHEN bale_status = 'queued' THEN 1 ELSE 0 END) AS bale_queued,
          SUM(CASE WHEN bale_status = 'sent' THEN 1 ELSE 0 END) AS bale_sent,
          SUM(CASE WHEN bale_status = 'replied' THEN 1 ELSE 0 END) AS bale_replied,
          SUM(CASE WHEN bale_status = 'registered' THEN 1 ELSE 0 END) AS bale_registered,
          SUM(CASE WHEN bale_status = 'opted_out' THEN 1 ELSE 0 END) AS bale_opted_out,
          SUM(CASE WHEN bale_status = 'failed' THEN 1 ELSE 0 END) AS bale_failed,
          SUM(CASE WHEN bale_status = 'skipped' THEN 1 ELSE 0 END) AS bale_skipped
        FROM outreach_contacts
      `)
      .get();

    const waSentToday = this.getSentTodayCount('whatsapp');
    const baleSentToday = this.getSentTodayCount('bale');
    const waPerAccountCap = this.getEffectiveDailyCap('whatsapp', settings);
    const balePerAccountCap = this.getEffectiveDailyCap('bale', settings);

    const waConnectedCount = this.waAccounts.filter((a) => a.status === 'connected').length;
    const baleConnectedCount = this.baleAccounts.filter((a) => a.status === 'connected').length;
    const waEffectiveCap = waPerAccountCap * Math.max(1, waConnectedCount);
    const baleEffectiveCap = balePerAccountCap * Math.max(1, baleConnectedCount);

    const whatsappAccounts = this.waAccounts.map((a) => ({
      ...a.getState(),
      sentToday: this.getSentTodayCount('whatsapp', a.accountId),
      effectiveDailyCap: waPerAccountCap,
      nextSendInSec: Math.max(0, Math.round(((this.accountNextSendAt.get(a.accountId) || 0) - Date.now()) / 1000)),
      consecutiveErrors: this.accountConsecutiveErrors.get(a.accountId) || 0,
    }));

    const baleAccounts = this.baleAccounts.map((a) => ({
      ...a.getState(),
      sentToday: this.getSentTodayCount('bale', a.accountId),
      effectiveDailyCap: balePerAccountCap,
      nextSendInSec: Math.max(0, Math.round(((this.accountNextSendAt.get(a.accountId) || 0) - Date.now()) / 1000)),
      consecutiveErrors: this.accountConsecutiveErrors.get(a.accountId) || 0,
    }));

    const primaryWa = whatsappAccounts.find((a) => a.status === 'connected') || whatsappAccounts[0];
    const primaryBale = baleAccounts.find((a) => a.status === 'connected') || baleAccounts[0];

    return {
      ok: true,
      tehranTime: { dateStr, hour },
      connections: {
        whatsapp: primaryWa,
        bale: primaryBale,
        whatsappAccounts,
        baleAccounts,
      },
      campaigns: {
        whatsapp: {
          enabled: settings.waCampaignEnabled,
          sentToday: waSentToday,
          effectiveDailyCap: waEffectiveCap,
          perAccountCap: waPerAccountCap,
          connectedAccounts: waConnectedCount,
          totalAccounts: whatsappAccounts.length,
          configuredDailyLimit: settings.waDailyLimit,
          nextSendInSec: Math.min(...whatsappAccounts.map((a) => a.nextSendInSec)),
          consecutiveErrors: Math.max(...whatsappAccounts.map((a) => a.consecutiveErrors)),
        },
        bale: {
          enabled: settings.baleCampaignEnabled,
          sentToday: baleSentToday,
          effectiveDailyCap: baleEffectiveCap,
          perAccountCap: balePerAccountCap,
          connectedAccounts: baleConnectedCount,
          totalAccounts: baleAccounts.length,
          configuredDailyLimit: settings.baleDailyLimit,
          nextSendInSec: Math.min(...baleAccounts.map((a) => a.nextSendInSec)),
          consecutiveErrors: Math.max(...baleAccounts.map((a) => a.consecutiveErrors)),
        },
      },
      stats: {
        totalContacts: Number(counts?.total || 0),
        seriousCount: Number(counts?.serious_count || 0),
        unreadThreads: Number(counts?.unread_Threads || 0),
        whatsapp: {
          queued: Number(counts?.wa_queued || 0),
          sent: Number(counts?.wa_sent || 0),
          replied: Number(counts?.wa_replied || 0),
          registered: Number(counts?.wa_registered || 0),
          optedOut: Number(counts?.wa_opted_out || 0),
          failed: Number(counts?.wa_failed || 0),
          skipped: Number(counts?.wa_skipped || 0),
        },
        bale: {
          queued: Number(counts?.bale_queued || 0),
          sent: Number(counts?.bale_sent || 0),
          replied: Number(counts?.bale_replied || 0),
          registered: Number(counts?.bale_registered || 0),
          optedOut: Number(counts?.bale_opted_out || 0),
          failed: Number(counts?.bale_failed || 0),
          skipped: Number(counts?.bale_skipped || 0),
        },
      },
      settings,
    };
  }
}

const outreachManager = new OutreachManager();

module.exports = {
  outreachManager,
};
