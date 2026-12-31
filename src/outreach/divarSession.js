const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright-core');
const config = require('../config');

const DIVAR_PROFILE_DIR = path.join(config.DATA_DIR, 'divar_profile');
const DIVAR_URL = 'https://divar.ir/s/tehran/buy-apartment';

function detectChromiumExecutable() {
  const candidates = [
    process.env.CHROME_PATH,
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

class DivarSessionClient {
  constructor() {
    this.context = null;
    this.page = null;
    this.status = 'disconnected'; // disconnected | launching | ready | otp_required | logged_in | challenge_detected | error
    this.loggedPhone = '';
    this.lastScreenshotDataUrl = '';
    this.lastError = '';
    this.busy = false;
    this.contactsRevealedToday = 0;
    this.revealDate = '';
  }

  _syncDailyCounter() {
    const today = new Date().toISOString().slice(0, 10);
    if (this.revealDate !== today) {
      this.revealDate = today;
      this.contactsRevealedToday = 0;
    }
  }

  getState() {
    this._syncDailyCounter();
    return {
      status: this.status,
      loggedPhone: this.loggedPhone,
      connectedPhone: this.loggedPhone,
      lastScreenshotDataUrl: this.lastScreenshotDataUrl,
      lastError: this.lastError,
      contactsRevealedToday: this.contactsRevealedToday,
    };
  }

  async start() {
    if (this.context && this.page && !this.page.isClosed()) {
      await this.refreshStatusAndScreenshot();
      return this.getState();
    }

    if (this._startPromise) {
      return this._startPromise;
    }

    this._startPromise = (async () => {
      try {
        this.status = 'launching';
        this.lastError = '';
        fs.mkdirSync(DIVAR_PROFILE_DIR, { recursive: true });

        for (const lockName of ['SingletonLock', 'SingletonCookie', 'SingletonSocket']) {
          const lockPath = path.join(DIVAR_PROFILE_DIR, lockName);
          try {
            fs.rmSync(lockPath, { force: true });
          } catch {}
        }

        this.context = await chromium.launchPersistentContext(DIVAR_PROFILE_DIR, {
          headless: true,
          executablePath: detectChromiumExecutable(),
          viewport: { width: 1280, height: 840 },
          locale: 'fa-IR',
          timezoneId: 'Asia/Tehran',
          args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
          ],
        });

        this.context.on('close', () => {
          this.context = null;
          this.page = null;
          this.status = 'disconnected';
        });

        const pages = this.context.pages();
        this.page = pages.length > 0 ? pages[0] : await this.context.newPage();

        await this.page.goto(DIVAR_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await this.page.waitForTimeout(2000);
        await this.refreshStatusAndScreenshot();
      } catch (err) {
        this.status = 'error';
        this.lastError = err.message || 'خطا در راه‌اندازی مرورگر دیوار';
      } finally {
        this._startPromise = null;
      }

      return this.getState();
    })();

    return this._startPromise;
  }

  async logout() {
    if (this.context) {
      try {
        await this.context.close();
      } catch {}
      this.context = null;
      this.page = null;
    }
    try {
      if (fs.existsSync(DIVAR_PROFILE_DIR)) {
        fs.rmSync(DIVAR_PROFILE_DIR, { recursive: true, force: true });
      }
    } catch {}
    this.status = 'disconnected';
    this.loggedPhone = '';
    this.lastScreenshotDataUrl = '';
    this.lastError = '';
    return this.getState();
  }

  /**
   * Checks whether the visible page currently displays a real CAPTCHA / human-verification gate.
   * Never attempts to solve or bypass it — immediately reports challenge_detected.
   */
  async hasVisibleChallenge() {
    if (!this.page || this.page.isClosed()) return false;
    return await this.page.evaluate(() => {
      const visibleText = (document.body?.innerText || '').trim();
      if (/من ربات نیستم|لطفا تایید کنید که انسان هستید|کد امنیتی زیر را وارد|کپچا/i.test(visibleText)) {
        return true;
      }
      const frames = Array.from(document.querySelectorAll('iframe'));
      return frames.some((f) => {
        const r = f.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        const src = (f.getAttribute('src') || '').toLowerCase();
        return src.includes('recaptcha') || src.includes('hcaptcha') || src.includes('turnstile') || src.includes('arcaptcha');
      });
    });
  }

  async refreshStatusAndScreenshot() {
    if (!this.page || this.page.isClosed()) {
      this.status = 'disconnected';
      return this.getState();
    }

    try {
      if (await this.hasVisibleChallenge()) {
        this.status = 'challenge_detected';
        this.lastError = 'صفحه دیوار کپچا/تایید انسان نمایش داده است؛ عملیات خودکار متوقف شد.';
      } else {
        const ctxCookies = await this.context.cookies('https://divar.ir').catch(() => []);
        const hasHttpOnlyToken = ctxCookies.some(
          (c) => /^(?:token|did|session|auth)$/i.test(c.name) && String(c.value || '').length > 10
        );
        const stateInfo = await this.page.evaluate(() => {
          const cookies = document.cookie || '';
          const hasTokenCookie = /token=|did=|Authorization/i.test(cookies);
          const bodyText = document.body?.innerText || '';
          const hasOtpModal = /کد تأیید را وارد کنید|کد تایید را وارد کنید|کد ۶ رقمی ارسال شده/i.test(bodyText);
          const hasLogoutOrProfile = /خروج از حساب|آگهی‌های من/i.test(bodyText);
          // Check localStorage token used by Divar PWA
          let hasStorageToken = false;
          let storedPhone = '';
          try {
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i) || '';
              const v = localStorage.getItem(k) || '';
              if (/token|auth/i.test(k) && v.length > 15) hasStorageToken = true;
              const m = v.match(/09\d{9}/);
              if (m && !storedPhone) storedPhone = m[0];
            }
          } catch {}
          return {
            hasOtpModal,
            isLogged: hasStorageToken || hasLogoutOrProfile || (hasTokenCookie && cookies.includes('token=')),
            storedPhone,
          };
        });

        if (stateInfo.hasOtpModal) {
          this.status = 'otp_required';
        } else if (stateInfo.isLogged || hasHttpOnlyToken) {
          this.status = 'logged_in';
          if (stateInfo.storedPhone) this.loggedPhone = stateInfo.storedPhone;
        } else {
          this.status = 'ready';
        }
      }

      const buf = await this.page.screenshot({ type: 'jpeg', quality: 68 });
      this.lastScreenshotDataUrl = `data:image/jpeg;base64,${buf.toString('base64')}`;
    } catch (err) {
      this.lastError = err.message;
    }

    return this.getState();
  }

  /**
   * Opens Divar login modal ("دیوار من" -> "ورود") and submits the user's mobile number to trigger SMS OTP.
   */
  async requestLoginOtp(phone) {
    const norm = config.normalizePhone(phone);
    if (!config.isValidIranMobile(norm)) {
      throw new Error('شماره موبایل معتبر وارد کنید (مثال: 09123456789).');
    }
    if (!this.page || this.page.isClosed()) {
      await this.start();
    }

    this.busy = true;
    try {
      await this.page.goto(DIVAR_URL, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await this.page.waitForTimeout(2000);

      if (await this.hasVisibleChallenge()) {
        await this.refreshStatusAndScreenshot();
        throw new Error('دیوار کپچا نمایش داده است؛ لطفاً وضعیت تصویر را بررسی کنید.');
      }

      // Click "دیوار من" or "ورود"
      const myDivarBtn = this.page.getByText('دیوار من', { exact: false }).first();
      if ((await myDivarBtn.count()) > 0 && (await myDivarBtn.isVisible().catch(() => false))) {
        await myDivarBtn.click().catch(() => {});
        await this.page.waitForTimeout(900);
      }

      const loginBtn = this.page.getByText('ورود', { exact: false }).first();
      if ((await loginBtn.count()) > 0 && (await loginBtn.isVisible().catch(() => false))) {
        await loginBtn.click().catch(() => {});
        await this.page.waitForTimeout(1000);
      }

      // Find visible mobile input inside Divar login modal (ignoring any hidden search/filter inputs)
      const phoneInput = this.page
        .locator(
          'input[placeholder*="۰۹۱۲"]:visible, input[placeholder*="0912"]:visible, input[type="tel"]:visible, input[name*="mobile" i]:visible, [role="dialog"] input:not([placeholder*="جستجو"]):visible, .kt-modal input:not([placeholder*="جستجو"]):visible'
        )
        .first();

      await phoneInput.waitFor({ state: 'visible', timeout: 10000 });
      await phoneInput.click();
      await phoneInput.fill('');
      await phoneInput.type(norm, { delay: 45 });
      await this.page.waitForTimeout(500);

      // Click "بعدی" (or تایید / ادامه / ورود) inside the login modal
      await this.page.evaluate(() => {
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"], .kt-modal')).filter(
          (el) => el.getBoundingClientRect().height > 50
        );
        const scope = dialogs[dialogs.length - 1] || document;
        const btns = Array.from(scope.querySelectorAll('button[type="submit"], button'));
        const confirmBtn = btns.find((b) =>
          /بعدی|تأیید|تایید|ادامه|ارسال کد|ورود/i.test((b.innerText || '').trim())
        );
        if (confirmBtn) confirmBtn.click();
      });
      await this.page.keyboard.press('Enter').catch(() => {});

      this.loggedPhone = norm;
      await this.page.waitForTimeout(2800);
      await this.refreshStatusAndScreenshot();
      return this.getState();
    } finally {
      this.busy = false;
    }
  }

  /**
   * Enters the 6-digit SMS OTP code sent by Divar to complete login.
   */
  async verifyLoginOtp(code) {
    if (!this.page || this.page.isClosed()) {
      throw new Error('مرورگر دیوار باز نیست.');
    }
    const cleanCode = String(code || '')
      .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
      .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/\D/g, '')
      .trim();
    if (cleanCode.length < 4) {
      throw new Error('کد تایید معتبر وارد کنید.');
    }

    this.busy = true;
    try {
      const isStillPhonePrompt = await this.page.evaluate(() => {
        const txt = document.body?.innerText || '';
        return (
          txt.includes('شمارهٔ موبایل خود را وارد کنید') ||
          txt.includes('شماره موبایل خود را وارد کنید')
        );
      });
      if (isStillPhonePrompt) {
        await this.refreshStatusAndScreenshot();
        throw new Error('دیوار هنوز در مرحله ورود شماره است؛ ابتدا دکمه «ارسال کد» را بزنید تا کادر کد تایید باز شود.');
      }

      const otpInput = this.page
        .locator(
          'input[autocomplete="one-time-code"]:visible, [role="dialog"] input:not([placeholder*="جستجو"]):visible, .kt-modal input:not([placeholder*="جستجو"]):visible, input[type="tel"]:visible, input[type="number"]:visible'
        )
        .first();

      if ((await otpInput.count()) > 0 && (await otpInput.isVisible().catch(() => false))) {
        await otpInput.click();
        await otpInput.fill('');
        await otpInput.type(cleanCode, { delay: 60 });
      } else {
        await this.page.keyboard.type(cleanCode, { delay: 60 });
      }

      await this.page.waitForTimeout(500);
      await this.page.evaluate(() => {
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"], .kt-modal')).filter(
          (el) => el.getBoundingClientRect().height > 50
        );
        const scope = dialogs[dialogs.length - 1] || document;
        const btns = Array.from(scope.querySelectorAll('button[type="submit"], button'));
        const confirmBtn = btns.find((b) =>
          /ورود|بعدی|تأیید|تایید|ثبت|ادامه/i.test((b.innerText || '').trim())
        );
        if (confirmBtn) confirmBtn.click();
      });
      await this.page.keyboard.press('Enter').catch(() => {});

      await this.page.waitForTimeout(3000);
      await this.refreshStatusAndScreenshot();
      return this.getState();
    } finally {
      this.busy = false;
    }
  }

  async remoteInteract({ action, x, y }) {
    if (!this.page || this.page.isClosed()) {
      await this.start();
    }
    this.busy = true;
    try {
      if (action === 'click' && typeof x === 'number' && typeof y === 'number') {
        await this.page.mouse.click(x, y);
      }
      await this.page.waitForTimeout(1500);
      await this.refreshStatusAndScreenshot();
      return this.getState();
    } finally {
      this.busy = false;
    }
  }

  /**
   * Opens a Divar neighborhood page in real Chromium, scrolls to load rendered cards,
   * and returns the rendered HTML + post links.
   */
  async fetchNeighborhoodPostLinks(divarSlug) {
    if (!this.page || this.page.isClosed()) {
      await this.start();
    }
    while (this.busy) {
      await new Promise((r) => setTimeout(r, 400));
    }

    this.busy = true;
    try {
      const url = `https://divar.ir/s/tehran/buy-apartment/${divarSlug}`;
      await this.page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await this.page.waitForSelector('a[href*="/v/"]', { timeout: 10000 }).catch(() => {});
      await this.page.waitForTimeout(1200);

      if (await this.hasVisibleChallenge()) {
        await this.refreshStatusAndScreenshot();
        return { challenge: true, cards: [] };
      }

      // Scroll slightly to load lazy cards
      await this.page.mouse.wheel(0, 900).catch(() => {});
      await this.page.waitForTimeout(1000);

      const cards = await this.page.evaluate(() => {
        const anchors = Array.from(document.querySelectorAll('a[href*="/v/"]'));
        const items = [];
        const seen = new Set();
        for (const a of anchors) {
          const href = (a.getAttribute('href') || '').split('?')[0];
          if (!href || seen.has(href)) continue;
          seen.add(href);
          const cardText = (a.innerText || '').trim();
          items.push({ href, cardText });
        }
        return items;
      });

      return { challenge: false, cards };
    } finally {
      this.busy = false;
    }
  }

  /**
   * Opens a single Divar post in Chromium, extracts Agent Name + Agency Name + Description,
   * and if logged in (and within safe daily reveal cap & no CAPTCHA), clicks "اطلاعات تماس" to read the phone number.
   */
  async inspectPostAndMaybeRevealPhone(relHref, { revealContact = true, dailyRevealLimit = 120 } = {}) {
    if (!this.page || this.page.isClosed()) {
      await this.start();
    }
    this._syncDailyCounter();

    while (this.busy) {
      await new Promise((r) => setTimeout(r, 400));
    }

    this.busy = true;
    try {
      const fullUrl = relHref.startsWith('http') ? relHref : `https://divar.ir${relHref}`;
      await this.page.goto(fullUrl, { waitUntil: 'domcontentloaded', timeout: 28000 });
      await this.page.waitForTimeout(1800);

      if (await this.hasVisibleChallenge()) {
        await this.refreshStatusAndScreenshot();
        return { challenge: true };
      }

      let revealedPhone = '';
      let needsLogin = false;
      let rateLimited = false;
      let debugReason = '';
      if (revealContact && this.contactsRevealedToday < dailyRevealLimit) {
        const btnCandidates = [
          this.page.locator('button:has-text("اطلاعات تماس"), [role="button"]:has-text("اطلاعات تماس")').first(),
          this.page.getByText('اطلاعات تماس', { exact: false }).first(),
        ];
        let contactBtn = null;
        for (const cand of btnCandidates) {
          if ((await cand.count().catch(() => 0)) > 0) {
            contactBtn = cand;
            break;
          }
        }

        if (!contactBtn) {
          debugReason = 'دکمه «اطلاعات تماس» در صفحه یافت نشد';
        } else {
          let apiPhone = '';
          let apiStatus = 0;
          const onContactResp = async (res) => {
            try {
              const u = res.url();
              if (/postcontact|contact_info/i.test(u)) {
                apiStatus = res.status();
                const txt = await res.text().catch(() => '');
                const en = txt
                  .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
                  .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
                const m = en.match(/(?:\+98|0)9\d{9}/);
                if (m) apiPhone = m[0];
              }
            } catch {}
          };
          this.page.on('response', onContactResp);

          try {
            await contactBtn.scrollIntoViewIfNeeded().catch(() => {});
            await contactBtn.click({ timeout: 5000 }).catch(() => {});
            await this.page.waitForTimeout(1000);

            // Handle any Divar rules/consent confirm button if shown
            const agreeBtn = this.page
              .locator('[role="dialog"] button:has-text("تایید"), [role="dialog"] button:has-text("موافقم"), [role="dialog"] button:has-text("متوجه شدم")')
              .first();
            if ((await agreeBtn.count().catch(() => 0)) > 0 && (await agreeBtn.isVisible().catch(() => false))) {
              await agreeBtn.click({ timeout: 3000 }).catch(() => {});
            }

            await this.page
              .waitForSelector('a[href^="tel:"], .expandable-box, .kt-unexpandable-row__action, [role="dialog"] input', {
                timeout: 4500,
              })
              .catch(() => {});
          } finally {
            this.page.off('response', onContactResp);
          }

          // Respect any rate-limit or CAPTCHA gate immediately without bypassing
          if (await this.hasVisibleChallenge()) {
            await this.refreshStatusAndScreenshot();
            return { challenge: true };
          }

          // Check if Divar prompted for login or rate-limited
          const modalCheck = await this.page.evaluate(() => {
            const dlg = document.querySelector('[role="dialog"], .kt-modal, [class*="modal"]');
            const dlgText = (dlg?.innerText || '').trim();
            const hasTelInput = Boolean(document.querySelector('[role="dialog"] input[type="tel"], .kt-modal input, input[placeholder*="موبایل"]'));
            const isLogin =
              hasTelInput ||
              /شمارهٔ?\s*موبایل\s*خود\s*را\s*وارد|ورود\s*به\s*حساب|ابتدا\s*وارد\s*شوید|تأیید\s*شماره\s*موبایل/i.test(dlgText);
            const isRate = /محدودیت|بیش از حد|دقایقی دیگر|ساعت دیگر|تلاش بیش از حد/i.test(dlgText);
            return { dlgText: dlgText.slice(0, 140), isLogin, isRate };
          });

          if (apiStatus === 401 || apiStatus === 403 || modalCheck.isLogin) {
            needsLogin = true;
            this.status = 'ready';
            debugReason = `نیاز به ورود در دیوار (HTTP ${apiStatus || '-'})`;
            await this.page.keyboard.press('Escape').catch(() => {});
          } else if (apiStatus === 429 || modalCheck.isRate) {
            rateLimited = true;
            debugReason = `محدودیت موقت دیوار (HTTP ${apiStatus || 429})`;
            await this.page.keyboard.press('Escape').catch(() => {});
          } else {
            // Extract from API response first, then DOM tel: link or visible 09... number
            revealedPhone =
              apiPhone ||
              (await this.page.evaluate(() => {
                const toEn = (s) =>
                  String(s || '')
                    .replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
                    .replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));

                const telLinks = Array.from(document.querySelectorAll('a[href^="tel:"]'));
                for (const telLink of telLinks) {
                  const raw = toEn((telLink.getAttribute('href') || '').replace(/^tel:/i, '') || telLink.innerText || '');
                  const m = raw.match(/(?:\+98|0)?9\d{9}/);
                  if (m) return m[0];
                }

                const boxes = Array.from(
                  document.querySelectorAll('.expandable-box, .kt-unexpandable-row__value-box, .kt-unexpandable-row__action, [role="dialog"]')
                );
                for (const box of boxes) {
                  const raw = toEn(box.innerText || '');
                  const m = raw.match(/(?:\+98|0)9\d{2}[\s\-]?\d{3}[\s\-]?\d{4}/);
                  if (m) return m[0].replace(/[\s\-]/g, '');
                }

                const copyTexts = Array.from(document.querySelectorAll('a, p, span, div'))
                  .map((el) => toEn((el.innerText || '').trim()))
                  .filter((t) => t.length >= 10 && t.length <= 24 && /^(?:\+98|09)\d[\d\s\-]{7,13}$/.test(t));
                return copyTexts[0] ? copyTexts[0].replace(/[\s\-]/g, '') : '';
              }));

            if (revealedPhone) {
              this.status = 'logged_in';
              this.contactsRevealedToday++;
            } else {
              debugReason = `شماره پس از کلیک یافت نشد (HTTP ${apiStatus || '-'}, ${modalCheck.dlgText || 'no-modal'})`;
            }
          }
        }
      }

      const pageData = await this.page.evaluate(() => {
        const descSelectors = [
          '.kt-description-row__text',
          '[class*="description-row"] p',
          '[class*="description"] p',
        ];
        let descriptionText = '';
        for (const sel of descSelectors) {
          const els = Array.from(document.querySelectorAll(sel));
          if (els.length > 0) {
            const joined = els.map((e) => (e.innerText || '').trim()).filter(Boolean).join('\n');
            if (joined.length > descriptionText.length) {
              descriptionText = joined;
            }
          }
        }

        const metaRows = [];
        for (const pt of document.querySelectorAll('.kt-page-title')) {
          const sub = (pt.querySelector('.kt-page-title__subtitle')?.innerText || '').trim();
          const ttl = (pt.querySelector('.kt-page-title__title')?.innerText || '').trim();
          if (ttl && /مشاور\s*املاک|فعالیت\s*از/.test(sub)) {
            metaRows.push({ label: 'مشاور', value: ttl });
          }
        }
        const rowEls = Array.from(
          document.querySelectorAll('.kt-base-row, .kt-unexpandable-row')
        );
        for (const row of rowEls) {
          const labelEl =
            row.querySelector('.kt-base-row__title, .kt-unexpandable-row__title') ||
            row.firstElementChild;
          const valueEl =
            row.querySelector('.kt-base-row__end, .kt-unexpandable-row__value') ||
            (row.children.length > 1 ? row.lastElementChild : null);
          const label = (labelEl?.innerText || '').trim();
          const value = (valueEl && valueEl !== labelEl ? valueEl.innerText || '' : '').trim();
          if (label && value && label.length <= 40 && value.length <= 80) {
            metaRows.push({ label, value });
          }
        }

        return {
          title: (document.querySelector('h1')?.innerText || document.title || '').trim(),
          descriptionText,
          metaRows,
          bodyText: (document.body?.innerText || '').slice(0, 16000),
        };
      });

      return {
        challenge: false,
        needsLogin,
        rateLimited,
        debugReason,
        url: fullUrl,
        title: pageData.title,
        descriptionText: pageData.descriptionText || '',
        metaRows: pageData.metaRows || [],
        bodyText: pageData.bodyText,
        revealedPhone,
      };
    } finally {
      this.busy = false;
    }
  }
}

const divarSession = new DivarSessionClient();

module.exports = {
  divarSession,
};
