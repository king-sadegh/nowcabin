const assert = require('node:assert/strict');
const { evaluateAgentReply, renderCampaignTemplate } = require('../src/outreach/ruleEngine');
const { outreachManager } = require('../src/outreach/outreachManager');
const {
  leadDiscoveryEngine,
  extractAgentNameFromDivarText,
} = require('../src/outreach/leadDiscovery');
const { db } = require('../src/db');

async function runTests() {
  console.log('=== Testing Outreach Bot & Persian Rule Engine ===');

  const sampleContact = {
    phone: '09125556677',
    full_name: 'مهندس کریمی',
    agency_name: 'املاک فرمانیه',
    district: 'شمال و شرق تهران',
  };

  // 1. Test Campaign Template Rendering
  const tpl = 'سلام {{name}} از {{agency}} در {{district}} - لینک: {{link}}';
  const rendered = renderCampaignTemplate(tpl, sampleContact);
  assert.ok(rendered.includes('مهندس کریمی'), 'Template should include contact name');
  assert.ok(rendered.includes('املاک فرمانیه'), 'Template should include agency name');
  assert.ok(rendered.includes('?ref=09125556677'), 'Template should include referral link');

  // 2. Test FAQ Commission Question (Auto-reply, non-serious)
  const commDecision = evaluateAgentReply('سلام وقت بخیر، پورسانت مشاور چند درصد هست؟', sampleContact);
  assert.equal(commDecision.category, 'faq_commission');
  assert.equal(commDecision.isSerious, false);
  assert.equal(commDecision.autoRegisterAgent, true);
  assert.ok(commDecision.replyText.includes('5٪') || commDecision.replyText.includes('۵٪'));

  // 3. Test FAQ Portfolio Question
  const portDecision = evaluateAgentReply('لطفا عکس نمونه کار قبل و بعد بفرستید', sampleContact);
  assert.equal(portDecision.category, 'faq_portfolio');
  assert.equal(portDecision.isSerious, false);
  assert.ok(portDecision.replyText.includes('/changes.html'));

  // 4. Test Serious Lead (Ready customer / file) -> escalates & pauses bot
  const seriousDecision = evaluateAgentReply('سلام، یه مشتری دارم در نیاوران میخواد کابینتش رو رنگ کنه، بازدید بیاید', sampleContact);
  assert.equal(seriousDecision.category, 'serious_lead');
  assert.equal(seriousDecision.isSerious, true);
  assert.equal(seriousDecision.autoRegisterAgent, true);
  assert.ok(seriousDecision.seriousReason.length > 0);

  // 5. Test Opt-out -> pauses bot & marks opted out
  const optOutDecision = evaluateAgentReply('لطفا پیام نده علاقه ندارم', sampleContact);
  assert.equal(optOutDecision.category, 'opt_out');
  assert.equal(optOutDecision.isOptOut, true);

  // 6. Test Bulk Import of 2000 Contacts in SQLite
  const lines = [];
  for (let i = 0; i < 2000; i++) {
    const num = String(1000000 + i).padStart(7, '0');
    lines.push(`0935${num}, مشاور تست ${i + 1}, املاک منطقه ${i % 10}, شمال و شرق تهران`);
  }
  const t0 = Date.now();
  const importRes = outreachManager.importContacts({
    rawText: lines.join('\n'),
    defaultDistrict: 'شمال و شرق تهران',
  });
  const elapsedMs = Date.now() - t0;
  console.log(`Imported 2000 contacts in ${elapsedMs}ms:`, importRes);
  assert.equal(importRes.totalProcessed, 2000);

  // 7. Test Inbound Message Handling & Serious Lead Escalation in DB
  const testPhone = '09351000005';
  await outreachManager.handleInboundMessage({
    channel: 'whatsapp',
    phone: testPhone,
    text: 'سلام، یه فایل دارم مشتری میخواد بازدید بیاید تماس بگیرید',
    pushName: 'مشاور ویژه نیاوران',
    externalId: `test_ext_${Date.now()}`,
  });

  const updatedRow = db.prepare('SELECT * FROM outreach_contacts WHERE phone = ?').get(testPhone);
  assert.equal(updatedRow.is_serious, 1, 'Contact should be marked serious');
  assert.equal(updatedRow.bot_paused, 1, 'Bot should be paused for serious contact');
  assert.equal(updatedRow.wa_status, 'registered', 'Serious contact should be auto-registered as agent');

  const agentUser = db.prepare('SELECT * FROM users WHERE phone = ?').get(testPhone);
  assert.ok(agentUser && agentUser.role === 'agent', 'Contact should exist in main users table as agent');

  // 8. Test Divar Ad Description Agent Name Extraction (Diverse Real-World Persian Formats)
  assert.equal(
    extractAgentNameFromDivarText(
      'آپارتمان ۱۸۰ متر نیاوران فول امکانات\nکارشناس تخصصی شما از تماس تا تحویل : صدر املاک۹۹۹'
    ),
    'صدر'
  );
  assert.equal(
    extractAgentNameFromDivarText(
      'واحد کلید نخورده در فرمانیه، ویو ابدی\nارادتمند شما مهندس راد'
    ),
    'مهندس راد'
  );
  assert.equal(
    extractAgentNameFromDivarText(
      'فروش آپارتمان ۱۵۰ متری زعفرانیه\nمشاور امور ملکی شما خانم تهرانی ۰۹۱۲۳۴۵۶۷۸۹'
    ),
    'خانم تهرانی'
  );
  assert.equal(
    extractAgentNameFromDivarText(
      'تک واحدی دنج در پاسداران\nپاسخگویی تا ۱۲ شب / علی کرمی'
    ),
    'علی کرمی'
  );
  assert.equal(
    extractAgentNameFromDivarText(
      'آپارتمان ۲۲۰ متر ولنجک\n⚜️ مشاور و همراه شما در منطقه ۱ : جناب آقای مهندس محمدصادق کرمی عزیز ⚜️'
    ),
    'مهندس محمدصادق کرمی'
  );
  assert.equal(
    extractAgentNameFromDivarText(
      'فایل شخصی کلید نزد املاک\nتماس: ۰۹۱۲۱۱۱۲۲۳۳ (حسینی)'
    ),
    'حسینی'
  );
  assert.equal(
    extractAgentNameFromDivarText('آپارتمان ۱۱۰ متری', {
      metaRows: [
        { label: 'آژانس املاک', value: 'املاک ایوان' },
        { label: 'مشاور', value: 'امیرحسین شریفی' },
      ],
    }),
    'امیرحسین شریفی'
  );
  assert.equal(
    extractAgentNameFromDivarText('بهاری\nمشاور املاک | فعالیت از اردیبهشت ۱۴۰۵'),
    'بهاری'
  );

  // Reject false positives (property features, Divar generic badges, neighborhood names)
  assert.equal(
    extractAgentNameFromDivarText(
      'فول امکانات، خوش نقشه، سازه مهندسی ساز، مناسب خانم مجرد یا خانواده، پاسخگویی ۲۴ ساعته'
    ),
    ''
  );
  assert.equal(
    extractAgentNameFromDivarText('مشاور املاک | فعالیت از تیر ۱۴۰۳\nمشاور تخصصی منطقه نیاوران'),
    ''
  );
  assert.equal(
    extractAgentNameFromDivarText(
      'شمارهٔ موبایل\n۰۹۹۱۴۶۴۷۳۰۵\nکپی شد!\nدرخواست بیعانه، از نشانه‌های کلاهبرداری\nبرای هر نوع پرداخت (بیعانه یا کل مبلغ)، از «پرداخت امن» استفاده کنید.'
    ),
    ''
  );

  // 9. Test _parseDivarPublicPostHtml & Enrichment of Existing Contact in outreach_contacts
  const divarTestPhone = '09351998877';
  // First insert without name (simulating an earlier phone-only discovery)
  leadDiscoveryEngine.upsertDiscoveredLead(
    {
      source: 'divar',
      phone: divarTestPhone,
      fullName: '',
      agencyName: '',
      district: 'منطقه 1',
      neighborhood: 'نیاوران',
    },
    { autoImportToOutreach: true }
  );

  // Second ad by same phone where agent wrote their name inside descriptionText
  const parsedDivarPost = leadDiscoveryEngine._parseDivarPublicPostHtml(
    '<h1>۱۶۵ متر ۳ خواب نیاوران</h1>\nپروفایل مشاور املاک\nاملاک بزرگ پارمیس',
    {
      districtLabel: 'منطقه 1',
      neighborhoodName: 'نیاوران',
      postUrl: 'https://divar.ir/v/test-post-1',
      revealedPhone: divarTestPhone,
      descriptionText:
        'سند تک برگ شخصی، فرعی دنج نیاوران، ۲ پارکینگ سندی.\nمشاور شما سعیدی\nتماس تا ساعت ۲۴',
      metaRows: [{ label: 'آژانس املاک', value: 'املاک بزرگ پارمیس' }],
    }
  );
  assert.equal(parsedDivarPost.phone, divarTestPhone);
  assert.equal(parsedDivarPost.fullName, 'سعیدی');
  assert.equal(parsedDivarPost.agencyName, 'املاک بزرگ پارمیس');

  const gluedAgencyPost = leadDiscoveryEngine._parseDivarPublicPostHtml('آپارتمان ۱۰۰ متری', {
    districtLabel: 'منطقه 1',
    neighborhoodName: 'نیاوران',
    postUrl: 'https://divar.ir/v/test-glued',
    revealedPhone: divarTestPhone,
    metaRows: [{ label: 'آژانس املاک', value: 'املاک ایوانهمه آگهی‌ها' }],
  });
  assert.equal(gluedAgencyPost.agencyName, 'املاک ایوان');
  assert.equal(gluedAgencyPost.fullName, '');

  leadDiscoveryEngine.upsertDiscoveredLead(parsedDivarPost, { autoImportToOutreach: true });

  const enrichedContact = db
    .prepare('SELECT * FROM outreach_contacts WHERE phone = ?')
    .get(divarTestPhone);
  assert.equal(enrichedContact.full_name, 'سعیدی', 'Existing contact should be enriched with extracted agent name');
  assert.equal(enrichedContact.agency_name, 'املاک بزرگ پارمیس');
  assert.equal(
    renderCampaignTemplate('{{greeting}}', enrichedContact),
    'سلام سعیدی، مشاور محترم منطقه 1'
  );

  // 10. Test Alternating Split (1-by-1 Bale <-> WhatsApp), Single-Messenger Exclusion & Multi-Account Setup
  assert.equal(outreachManager.waAccounts.length, 2, 'Should initialize 2 WhatsApp accounts');
  assert.equal(outreachManager.baleAccounts.length, 2, 'Should initialize 2 Bale accounts');
  assert.notEqual(
    outreachManager.getAccountClient('whatsapp', 'wa_1').authDir,
    outreachManager.getAccountClient('whatsapp', 'wa_2').authDir,
    'WA accounts must have distinct auth directories'
  );
  assert.notEqual(
    outreachManager.getAccountClient('bale', 'bale_1').profileDir,
    outreachManager.getAccountClient('bale', 'bale_2').profileDir,
    'Bale accounts must have distinct Chromium profile directories'
  );

  // Clean slate for split test
  db.prepare(`DELETE FROM outreach_contacts WHERE phone LIKE '09351%'`).run();
  outreachManager.importContacts({
    rawText: [
      '09351000101, مشاور الف, املاک ۱, منطقه 1',
      '09351000102, مشاور ب, املاک ۲, منطقه 1',
      '09351000103, مشاور ج, املاک ۳, منطقه 1',
      '09351000104, مشاور د, املاک ۴, منطقه 1',
    ].join('\n'),
  });

  const prevWaStatus = outreachManager.waAccounts[0].status;
  const prevBaleStatus = outreachManager.baleAccounts[0].status;
  outreachManager.waAccounts[0].status = 'connected';
  outreachManager.baleAccounts[0].status = 'connected';

  try {
    const splitSettings = {
      ...outreachManager.getOutreachSettings(),
      waCampaignEnabled: true,
      baleCampaignEnabled: true,
      splitMode: 'alternating',
    };

    const waPick1 = outreachManager._pickNextCampaignContact('whatsapp', splitSettings);
    const balePick1 = outreachManager._pickNextCampaignContact('bale', splitSettings);
    assert.ok(waPick1 && balePick1, 'Both channels should pick a contact');
    assert.notEqual(waPick1.id, balePick1.id, 'WhatsApp and Bale must never pick the same contact');
    assert.equal(waPick1.id % 2, 1, 'WhatsApp should pick odd ID in alternating mode');
    assert.equal(balePick1.id % 2, 0, 'Bale should pick even ID in alternating mode');

    // Simulate WhatsApp sent to waPick1 -> Bale must NOT pick waPick1 even if waPick1 is marked sent
    db.prepare(`
      UPDATE outreach_contacts
      SET wa_status = 'sent', wa_sent_at = datetime('now'), bale_status = 'skipped'
      WHERE id = ?
    `).run(waPick1.id);

    const baleAfterWa = db.prepare('SELECT * FROM outreach_contacts WHERE id = ?').get(waPick1.id);
    assert.equal(baleAfterWa.bale_status, 'skipped');

    // Even if bale_status was still 'queued' (e.g. edge case), _pickNextCampaignContact must exclude wa_sent_at IS NOT NULL
    db.prepare(`UPDATE outreach_contacts SET bale_status = 'queued' WHERE id = ?`).run(waPick1.id);
    const baleNeverDup = outreachManager._pickNextCampaignContact('bale', {
      ...splitSettings,
      waCampaignEnabled: false,
    });
    assert.notEqual(baleNeverDup?.id, waPick1.id, 'Bale must never message a contact already sent on WhatsApp');
  } finally {
    outreachManager.waAccounts[0].status = prevWaStatus;
    outreachManager.baleAccounts[0].status = prevBaleStatus;
  }

  // Cleanup test 09351* rows so production DB stays clean
  db.prepare(`DELETE FROM discovered_leads WHERE phone LIKE '09351%'`).run();
  db.prepare(`DELETE FROM outreach_contacts WHERE phone LIKE '09351%'`).run();
  db.prepare(`DELETE FROM agent_applications WHERE phone LIKE '09351%'`).run();
  db.prepare(`DELETE FROM users WHERE phone LIKE '09351%'`).run();

  console.log('=== All Outreach Bot, Divar Name Extraction & Multi-Account Split Tests Passed! ===');
  process.exit(0);
}

runTests().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
