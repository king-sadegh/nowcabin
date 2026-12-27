const { db } = require('../db');
const config = require('../config');

const SEO_TOPICS = [
  {
    slugPrefix: 'cabinet-renovation-without-replacement',
    focusKeyword: 'بازسازی کابینت بدون تعویض',
    keywords: ['بازسازی کابینت', 'نوسازی کابینت قدیمی', 'رنگ پلی اورتان کابینت', 'کاهش هزینه بازسازی آشپزخانه'],
    title: 'بازسازی کابینت بدون تعویض؛ چطور با یک‌دهم هزینه آشپزخانه را نو کنیم؟',
    coverImage: '/assets/after-1.jpg',
  },
  {
    slugPrefix: 'polyurethane-cabinet-paint-guide',
    focusKeyword: 'رنگ پلی اورتان کابینت',
    keywords: ['رنگ آمیزی کابینت', 'مزایای رنگ پلی اورتان', 'ضد آب کردن کابینت', 'نوکابین'],
    title: 'رنگ پلی‌اورتان کابینت چیست و چرا بهترین انتخاب برای نوسازی آشپزخانه است؟',
    coverImage: '/assets/after-2.jpg',
  },
  {
    slugPrefix: 'cabinet-renovation-vs-replacement-cost',
    focusKeyword: 'هزینه بازسازی کابینت در مقابل تعویض',
    keywords: ['قیمت بازسازی کابینت', 'هزینه تعویض کابینت ۱۴۰۵', 'بازسازی اقتصادی آشپزخانه', 'نوکابین'],
    title: 'مقایسه واقعی هزینه بازسازی کابینت در مقابل تعویض کامل (۷۰ میلیون در برابر ۷۰۰ میلیون)',
    coverImage: '/assets/after-3.jpg',
  },
  {
    slugPrefix: 'mdf-cabinet-painting-and-repair',
    focusKeyword: 'رنگ آمیزی کابینت ام دی اف',
    keywords: ['ترمیم کابینت MDF', 'رنگ کردن کابینت قدیمی', 'بتونه کاری کابینت', 'نوسازی بدون تخریب'],
    title: 'آیا کابینت ام‌دی‌اف قدیمی را می‌توان رنگ کرد؟ راهنمای کامل ترمیم و رنگ‌آمیزی',
    coverImage: '/assets/after-1.jpg',
  },
  {
    slugPrefix: 'membrane-and-highgloss-cabinet-renovation',
    focusKeyword: 'بازسازی کابینت ممبران و هایگلاس',
    keywords: ['ترمیم روکش ممبران', 'تغییر رنگ هایگلاس', 'رنگ پلی اورتان', 'بازسازی کابینت تهران'],
    title: 'بازسازی کابینت ممبران و هایگلاس آسیب‌دیده بدون نیاز به تعویض بدنه',
    coverImage: '/assets/after-2.jpg',
  },
  {
    slugPrefix: 'best-cabinet-colors-for-small-kitchens',
    focusKeyword: 'بهترین رنگ کابینت برای آشپزخانه کوچک',
    keywords: ['رنگ کابینت سفید صدفی', 'کابینت طوسی روشن', 'بزرگتر نشان دادن آشپزخانه', 'رنگ پلی اورتان ساتن'],
    title: 'بهترین رنگ کابینت برای آشپزخانه‌های کوچک و کم‌نور؛ از سفید صدفی تا بژ کشمیری',
    coverImage: '/assets/after-3.jpg',
  },
  {
    slugPrefix: 'cabinet-renovation-in-15-days-tehran',
    focusKeyword: 'بازسازی سریع کابینت در تهران',
    keywords: ['نوسازی کابینت در ۱۵ روز', 'بازسازی بدون کثیف کاری', 'بازدید رایگان کابینت', 'نوکابین تهران'],
    title: 'چگونه آشپزخانه شما در ۱۵ روز کاری بدون تخریب و گردوخاک نوسازی می‌شود؟',
    coverImage: '/assets/after-1.jpg',
  },
  {
    slugPrefix: 'how-to-care-for-polyurethane-cabinets',
    focusKeyword: 'نگهداری از کابینت رنگ پلی اورتان',
    keywords: ['تمیز کردن کابینت رنگ شده', 'طول عمر رنگ پلی اورتان', 'مقاومت در برابر رطوبت', 'کابینت نو'],
    title: 'اصول نگهداری و تمیز کردن کابینت‌های رنگ‌شده با پلی‌اورتان برای ماندگاری طولانی',
    coverImage: '/assets/after-2.jpg',
  },
];

function getTehranDateAndHour() {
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

function buildFallbackSeoArticle(topic, dateStr) {
  const fk = topic.focusKeyword;
  const metaTitle = `${topic.title.slice(0, 52)} | نوکابین`;
  const metaDescription = `راهنمای جامع ${fk} با رنگ پلی‌اورتان؛ صرفه‌جویی ۹۰ درصدی در هزینه (۷۰ میلیون به جای ۷۰۰ میلیون) و تحویل ۱۵ روزه در تهران توسط تیم تخصصی نوکابین.`;

  const contentHtml = `
    <p>اگر کابینت‌های آشپزخانه شما از نظر بدنه و اسکلت سالم هستند اما ظاهر آن‌ها قدیمی، زرد یا خط‌وخشی شده، <strong>${fk}</strong> هوشمندانه‌ترین و اقتصادی‌ترین راهکار پیش روی شماست. در سال‌های اخیر با افزایش شدید قیمت متریال و دستمزد کابینت‌سازی، تعویض کامل کابینت هزینه‌ای بالای ۶۰۰ تا ۷۰۰ میلیون تومان دارد؛ در حالی که با خدمات تخصصی <a href="/">نوکابین</a> می‌توانید همان کیفیت و زیبایی را با حدود یک‌دهم هزینه تجربه کنید.</p>

    <h2>چرا ${fk} بهترین جایگزین تعویض کامل است؟</h2>
    <p>بسیاری از مالکان تصور می‌کنند برای تغییر دکوراسیون آشپزخانه حتماً باید تمام کابینت‌ها را تخریب و تعویض کنند. اما در عمل بیش از ۸۰ درصد کابینت‌های نصب‌شده در تهران دارای بدنه سالم هستند و تنها درب‌ها و نمای بیرونی آن‌ها نیاز به نوسازی دارد.</p>
    <ul>
      <li><strong>صرفه‌جویی چشمگیر در هزینه:</strong> پرداخت حدود ۷۰ میلیون تومان به‌جای ۷۰۰ میلیون تومان برای تعویض کامل.</li>
      <li><strong>تحویل سریع در ۱۵ روز کاری:</strong> بدون هفته‌ها معطلی و تعطیلی آشپزخانه.</li>
      <li><strong>بدون تخریب و گردوخاک:</strong> حفظ کامل کاشی، صفحه کابینت، لوله‌ها و تجهیزات آشپزخانه.</li>
      <li><strong>تنوع نامحدود رنگ:</strong> امکان انتخاب رنگ‌های مدرن مثل سفید صدفی، طوسی سنگی، بژ کشمیری و سبز زیتونی.</li>
    </ul>

    <h2>نقش رنگ پلی‌اورتان صنعتی در دوام و زیبایی کابینت</h2>
    <p>در مجموعه نوکابین از پوشش‌های چندلایه <strong>رنگ پلی‌اورتان</strong> استفاده می‌شود. این رنگ پس از زیرسازی، سمباده‌زنی و بتونه‌کاری دقیق، یک لایه یکپارچه، ضدآب و مقاوم در برابر بخار، چربی و خط‌وخش روی سطح ایجاد می‌کند. برخلاف رنگ‌های ساختمانی معمولی، پلی‌اورتان با گذشت زمان زرد نمی‌شود و شست‌وشوی آن با دستمال مرطوب بسیار آسان است.</p>

    <figure class="blog-figure">
      <img src="/assets/after-2.jpg" alt="${fk} — نمونه بازسازی شده با رنگ پلی‌اورتان نوکابین" loading="lazy" />
      <figcaption>نمونه واقعی ${fk} با پوشش چندلایه رنگ پلی‌اورتان</figcaption>
    </figure>

    <h3>مقایسه بازسازی تخصصی نوکابین با تعویض کامل</h3>
    <table>
      <thead>
        <tr>
          <th>معیار مقایسه</th>
          <th>بازسازی تخصصی نوکابین</th>
          <th>تعویض کامل کابینت</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>هزینه تقریبی</td>
          <td>حدود ۶۵ تا ۸۵ میلیون تومان</td>
          <td>۵۰۰ تا ۸۰۰ میلیون تومان</td>
        </tr>
        <tr>
          <td>زمان اجرا</td>
          <td>۱۵ روز کاری</td>
          <td>۳۰ تا ۶۰ روز کاری</td>
        </tr>
        <tr>
          <td>تخریب و کثیف‌کاری</td>
          <td>ندارد</td>
          <td>بسیار زیاد</td>
        </tr>
      </tbody>
    </table>

    <h2>مراحل اجرای ${fk} در نوکابین چگونه است؟</h2>
    <ol>
      <li><strong>بازدید و کارشناسی رایگان در محل:</strong> کارشناسان ما وضعیت بدنه، لولاها و سطح کابینت را بررسی می‌کنند. برای ثبت درخواست کافی است به بخش <a href="/#inspection">بازدید رایگان</a> مراجعه کنید.</li>
      <li><strong>انتخاب رنگ در استودیو هوش مصنوعی:</strong> پیش از شروع کار می‌توانید ترکیب رنگ دلخواه را در <a href="/#ai-studio">استودیو طراحی نوکابین</a> و همچنین نمونه‌کارهای واقعی را در <a href="/changes.html">گالری تغییرات واقعی</a> مشاهده کنید.</li>
      <li><strong>زیرسازی، بتونه‌کاری و اجرای رنگ پلی‌اورتان:</strong> رفع کامل زدگی‌ها و اجرای پوشش نهایی با کیفیت کارخانه‌ای.</li>
      <li><strong>نصب مجدد و تنظیم یراق‌آلات:</strong> رگلاژ دقیق درب‌ها و تحویل آشپزخانه نوسازی‌شده.</li>
    </ol>

    <figure class="blog-figure">
      <img src="/assets/after-3.jpg" alt="نوسازی و تغییر رنگ کابینت آشپزخانه در ۱۵ روز کاری — نوکابین" loading="lazy" />
      <figcaption>نتیجه نهایی نوسازی کابینت بدون تخریب و تعویض در ۱۵ روز کاری</figcaption>
    </figure>

    <h2>جمع‌بندی و دریافت مشاوره رایگان</h2>
    <p>با انتخاب <strong>${fk}</strong> هم در بودجه خانواده صرفه‌جویی می‌کنید و هم در کوتاه‌ترین زمان صاحب آشپزخانه‌ای مدرن و بادوام می‌شوید. همین حالا از طریق <a href="/#inspection">فرم درخواست بازدید رایگان</a> یا تماس با کارشناسان نوکابین اقدام کنید.</p>
  `.trim();

  const faq = [
    {
      question: `هزینه ${fk} چقدر است؟`,
      answer: 'به طور میانگین هزینه بازسازی کامل با رنگ پلی‌اورتان حدود ۷۰ میلیون تومان است که نزدیک به یک‌دهم هزینه تعویض کامل کابینت محاسبه می‌شود.',
    },
    {
      question: 'مدت زمان تحویل پروژه چند روز است؟',
      answer: 'فرآیند کامل زیرسازی، رنگ‌آمیزی و نصب مجدد توسط تیم نوکابین در ۱۵ روز کاری انجام می‌شود.',
    },
    {
      question: 'آیا رنگ پلی‌اورتان در برابر آب و بخار آشپزخانه مقاوم است؟',
      answer: 'بله، رنگ پلی‌اورتان صنعتی کاملاً ضدآب، مقاوم در برابر رطوبت، چربی و تغییر رنگ بوده و به راحتی قابل تمیز کردن است.',
    },
  ];

  return {
    slug: `${topic.slugPrefix}-${dateStr}`,
    title: topic.title,
    metaTitle,
    metaDescription,
    focusKeyword: fk,
    keywords: topic.keywords,
    excerpt: `راهنمای تخصصی ${fk} با رنگ پلی‌اورتان، کاهش ۹۰٪ هزینه‌ها و تحویل ۱۵ روزه در تهران.`,
    contentHtml,
    faq,
    coverImage: topic.coverImage,
    readingTimeMin: 5,
  };
}

async function generateWithGemini(topic, dateStr) {
  const apiKey = process.env.GEMINI_API_KEY || config.GEMINI_API_KEY;
  if (!apiKey) return null;

  try {
    const { GoogleGenAI } = require('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const prompt = `
شما یک متخصص ارشد سئو و تولید محتوای فارسی در حوزه دکوراسیون و بازسازی کابینت آشپزخانه هستید.
برای سایت «نوکابین» (nowcabin.ir) که خدمات تخصصی «بازسازی و نوسازی کابینت قدیمی بدون تعویض با رنگ پلی‌اورتان، با یک‌دهم هزینه تعویض (حدود ۷۰ میلیون به جای ۷۰۰ میلیون) و تحویل در ۱۵ روز کاری» در تهران ارائه می‌دهد، یک مقاله کاملاً سئو شده بنویس.

موضوع امروز: ${topic.title}
کلمه کلیدی اصلی (Focus Keyword): ${topic.focusKeyword}
کلمات کلیدی فرعی: ${topic.keywords.join('، ')}

خروجی را دقیقاً به صورت JSON معتبر با ساختار زیر برگردان (بدون هیچ متن اضافه‌ای بیرون از JSON):
{
  "title": "عنوان جذاب و سئو شده شامل کلمه کلیدی اصلی",
  "metaTitle": "عنوان متا بین 50 تا 60 کاراکتر",
  "metaDescription": "توضیحات متا جذاب بین 140 تا 160 کاراکتر شامل کلمه کلیدی اصلی",
  "excerpt": "خلاصه دو خطی مقاله",
  "readingTimeMin": 6,
  "contentHtml": "متن کامل مقاله حداقل 700 کلمه با تگ‌های HTML استاندارد شامل <h2>، <h3>، <p>، <ul>، <li>، <strong>، جدول مقایسه و لینک‌سازی داخلی به /#inspection و /changes.html و /#ai-studio",
  "faq": [
    {"question": "سوال متداول اول", "answer": "پاسخ دقیق اول"},
    {"question": "سوال متداول دوم", "answer": "پاسخ دقیق دوم"},
    {"question": "سوال متداول سوم", "answer": "پاسخ دقیق سوم"}
  ]
}
`.trim();

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: { responseMimeType: 'application/json' },
    });

    const rawText = response?.text || '';
    const parsed = JSON.parse(rawText);
    if (!parsed.title || !parsed.contentHtml) return null;

    return {
      slug: `${topic.slugPrefix}-${dateStr}`,
      title: String(parsed.title).trim(),
      metaTitle: String(parsed.metaTitle || parsed.title).slice(0, 70).trim(),
      metaDescription: String(parsed.metaDescription || parsed.excerpt || '').slice(0, 170).trim(),
      focusKeyword: topic.focusKeyword,
      keywords: topic.keywords,
      excerpt: String(parsed.excerpt || '').trim(),
      contentHtml: String(parsed.contentHtml).trim(),
      faq: Array.isArray(parsed.faq) ? parsed.faq : [],
      coverImage: topic.coverImage,
      readingTimeMin: Number(parsed.readingTimeMin) || 5,
    };
  } catch (err) {
    console.warn('[SEO Blog] Gemini generation fallback:', err.message);
    return null;
  }
}

class SeoBlogService {
  constructor() {
    this.timer = null;
  }

  init() {
    // Ensure at least one article exists on startup
    const countRow = db.prepare('SELECT COUNT(*) AS c FROM blog_posts').get();
    if (!countRow || countRow.c === 0) {
      this.generateAndPublishDailyArticle({ force: true }).catch((err) => {
        console.error('[SEO Blog] Initial article error:', err.message);
      });
    }

    // Check every 30 minutes; publish daily article at or after 08:00 AM Tehran time
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => {
      const { hour } = getTehranDateAndHour();
      if (hour >= 8) {
        this.generateAndPublishDailyArticle({ force: false }).catch((err) => {
          console.error('[SEO Blog] Daily scheduler error:', err.message);
        });
      }
    }, 30 * 60 * 1000);
  }

  async generateAndPublishDailyArticle({ force = false } = {}) {
    const { dateStr } = getTehranDateAndHour();

    if (!force) {
      const existingToday = db
        .prepare("SELECT id FROM blog_posts WHERE published_date = ? AND status = 'published' LIMIT 1")
        .get(dateStr);
      if (existingToday) {
        return { skipped: true, reason: 'already_published_today', id: existingToday.id };
      }
    }

    const totalCount = db.prepare('SELECT COUNT(*) AS c FROM blog_posts').get()?.c || 0;
    const topic = SEO_TOPICS[totalCount % SEO_TOPICS.length];

    let article = await generateWithGemini(topic, dateStr);
    if (!article) {
      article = buildFallbackSeoArticle(topic, dateStr);
    }

    // Ensure unique slug if force-generating multiple articles on the same day
    let finalSlug = article.slug;
    const slugExists = db.prepare('SELECT id FROM blog_posts WHERE slug = ?').get(finalSlug);
    if (slugExists) {
      finalSlug = `${article.slug}-${Date.now().toString().slice(-4)}`;
    }

    const info = db
      .prepare(`
        INSERT INTO blog_posts (
          slug, title, meta_title, meta_description, focus_keyword, keywords_json,
          excerpt, content_html, faq_json, cover_image, reading_time_min, status, published_date
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)
      `)
      .run(
        finalSlug,
        article.title,
        article.metaTitle,
        article.metaDescription,
        article.focusKeyword,
        JSON.stringify(article.keywords || []),
        article.excerpt,
        article.contentHtml,
        JSON.stringify(article.faq || []),
        article.coverImage || '/assets/after-1.jpg',
        article.readingTimeMin || 5,
        dateStr
      );

    console.log(`[SEO Blog] Published daily article #${info.lastInsertRowid}: ${article.title} (${finalSlug})`);
    return { ok: true, id: Number(info.lastInsertRowid), slug: finalSlug, title: article.title };
  }

  listPublishedPosts(limit = 50) {
    return db
      .prepare("SELECT * FROM blog_posts WHERE status = 'published' ORDER BY id DESC LIMIT ?")
      .all(limit);
  }

  getPostBySlug(slug) {
    return db
      .prepare("SELECT * FROM blog_posts WHERE slug = ? AND status = 'published' LIMIT 1")
      .get(slug);
  }
}

const seoBlogService = new SeoBlogService();

module.exports = {
  seoBlogService,
};
