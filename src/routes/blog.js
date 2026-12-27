const express = require('express');
const { requireRole } = require('../auth');
const { seoBlogService } = require('../services/seoBlogService');

const router = express.Router();

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getBaseUrl(req) {
  const envUrl = process.env.PUBLIC_BASE_URL;
  if (envUrl) return envUrl.replace(/\/+$/, '');
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.get('host') || 'nowcabin.ir';
  return `${proto}://${host}`.replace(/\/+$/, '');
}

router.get('/api/blog/posts', (_req, res) => {
  const posts = seoBlogService.listPublishedPosts(50).map((p) => ({
    id: p.id,
    slug: p.slug,
    title: p.title,
    focusKeyword: p.focus_keyword,
    excerpt: p.excerpt,
    coverImage: p.cover_image,
    readingTimeMin: p.reading_time_min,
    publishedDate: p.published_date,
    publishedAt: p.published_at,
  }));
  res.json({ ok: true, posts });
});

router.post('/api/blog/generate-now', requireRole('admin'), async (_req, res) => {
  try {
    const result = await seoBlogService.generateAndPublishDailyArticle({ force: true });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message || 'خطا در تولید مقاله' });
  }
});

router.get('/robots.txt', (req, res) => {
  const baseUrl = getBaseUrl(req);
  res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${baseUrl}/sitemap.xml\n`);
});

router.get('/sitemap.xml', (req, res) => {
  const baseUrl = getBaseUrl(req);
  const posts = seoBlogService.listPublishedPosts(200);
  const staticUrls = [
    { loc: `${baseUrl}/`, priority: '1.0', changefreq: 'daily' },
    { loc: `${baseUrl}/changes.html`, priority: '0.9', changefreq: 'weekly' },
    { loc: `${baseUrl}/blog`, priority: '0.9', changefreq: 'daily' },
  ];

  const postUrls = posts.map((p) => ({
    loc: `${baseUrl}/blog/${encodeURIComponent(p.slug)}`,
    lastmod: (p.updated_at || p.published_at || '').slice(0, 10) || new Date().toISOString().slice(0, 10),
    priority: '0.8',
    changefreq: 'monthly',
  }));

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${[...staticUrls, ...postUrls]
  .map(
    (u) => `  <url>
    <loc>${escapeHtml(u.loc)}</loc>
    ${u.lastmod ? `<lastmod>${escapeHtml(u.lastmod)}</lastmod>` : ''}
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;

  res.type('application/xml').send(xml);
});

router.get(['/blog', '/blog.html'], (req, res) => {
  const baseUrl = getBaseUrl(req);
  const posts = seoBlogService.listPublishedPosts(50);

  const cardsHtml = posts
    .map(
      (p) => `
      <article class="card" style="overflow: hidden; display: flex; flex-direction: column;">
        <a href="/blog/${escapeHtml(p.slug)}" style="display: block;">
          <img src="${escapeHtml(p.cover_image || '/assets/after-1.jpg')}" alt="${escapeHtml(p.title)}" style="width: 100%; height: 210px; object-fit: cover;" loading="lazy" />
        </a>
        <div style="padding: 18px; flex: 1; display: flex; flex-direction: column;">
          <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 10px; font-size: 0.78rem; color: var(--text-secondary);">
            <span class="badge badge-approved">${escapeHtml(p.focus_keyword || 'بازسازی کابینت')}</span>
            <span>${escapeHtml(p.published_date || '')} • ${p.reading_time_min || 5} دقیقه</span>
          </div>
          <h2 style="font-size: 1.08rem; font-weight: 800; line-height: 1.6; margin-bottom: 8px;">
            <a href="/blog/${escapeHtml(p.slug)}" style="color: inherit; text-decoration: none;">${escapeHtml(p.title)}</a>
          </h2>
          <p style="font-size: 0.88rem; color: var(--text-secondary); line-height: 1.75; margin-bottom: 14px; flex: 1;">
            ${escapeHtml(p.excerpt)}
          </p>
          <a href="/blog/${escapeHtml(p.slug)}" class="btn btn-outline btn-sm" style="align-self: flex-start;">مطالعه مقاله کامل</a>
        </div>
      </article>`
    )
    .join('\n');

  res.send(`<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>مجله تخصصی بازسازی کابینت و دکوراسیون آشپزخانه | نوکابین</title>
  <meta name="description" content="مقالات تخصصی سئو شده درباره بازسازی کابینت بدون تعویض، رنگ پلی‌اورتان، کاهش هزینه نوسازی آشپزخانه و راهنمای نگهداری کابینت در تهران." />
  <link rel="canonical" href="${escapeHtml(baseUrl)}/blog" />
  <link rel="icon" type="image/png" href="/assets/favicon.png" />
  <link rel="stylesheet" href="/css/styles.css?v=20261223" />
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="brand">
        <img src="/assets/logo.png" alt="لوگوی نوکابین" class="brand-logo" />
        <div class="brand-text">
          <span class="brand-title">نوکابین</span>
          <span class="brand-sub">بازسازی کابینت بدون تعویض</span>
        </div>
      </a>
      <ul class="nav-links">
        <li><a href="/">صفحه اصلی</a></li>
        <li><a href="/changes.html">مشاهده تغییرات واقعی</a></li>
        <li><a href="/blog" class="active">مجله و مقالات</a></li>
        <li><a href="/#inspection">بازدید رایگان</a></li>
      </ul>
      <div class="header-actions">
        <a href="/panel.html" class="btn btn-primary btn-sm">پنل کاربری</a>
      </div>
    </div>
  </header>

  <main style="padding: 40px 0 70px;">
    <div class="container">
      <div class="section-header" style="margin-bottom: 32px;">
        <span class="hero-kicker">مجله تخصصی نوکابین</span>
        <h1>مقالات و راهنمای جامع بازسازی کابینت</h1>
        <p>هر روز صبح یک مقاله تخصصی درباره نوسازی کابینت بدون تعویض، رنگ پلی‌اورتان و کاهش هزینه‌های آشپزخانه</p>
      </div>
      <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 22px;">
        ${cardsHtml || '<p>در حال آماده‌سازی مقالات...</p>'}
      </div>
    </div>
  </main>
</body>
</html>`);
});

router.get('/blog/:slug', (req, res) => {
  const post = seoBlogService.getPostBySlug(req.params.slug);
  if (!post) {
    return res.status(404).send('مقاله مورد نظر یافت نشد.');
  }

  const baseUrl = getBaseUrl(req);
  const canonicalUrl = `${baseUrl}/blog/${encodeURIComponent(post.slug)}`;
  let keywords = [];
  let faq = [];
  try {
    keywords = JSON.parse(post.keywords_json || '[]');
  } catch {}
  try {
    faq = JSON.parse(post.faq_json || '[]');
  } catch {}

  const articleSchema = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: post.title,
    description: post.meta_description || post.excerpt,
    image: `${baseUrl}${post.cover_image || '/assets/after-1.jpg'}`,
    datePublished: post.published_at,
    dateModified: post.updated_at || post.published_at,
    author: { '@type': 'Organization', name: 'نوکابین', url: baseUrl },
    publisher: {
      '@type': 'Organization',
      name: 'نوکابین',
      logo: { '@type': 'ImageObject', url: `${baseUrl}/assets/logo.png` },
    },
    mainEntityOfPage: canonicalUrl,
  };

  const faqSchema =
    faq.length > 0
      ? {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: faq.map((item) => ({
            '@type': 'Question',
            name: item.question,
            acceptedAnswer: { '@type': 'Answer', text: item.answer },
          })),
        }
      : null;

  const faqHtml =
    faq.length > 0
      ? `<section style="margin-top: 32px; padding-top: 24px; border-top: 1px solid var(--border-light);">
          <h2 style="font-size: 1.25rem; font-weight: 800; margin-bottom: 14px;">سوالات متداول</h2>
          ${faq
            .map(
              (f) => `<div style="margin-bottom: 14px; background: var(--bg-soft, #faf7f2); padding: 14px; border-radius: 10px;">
                <h3 style="font-size: 1rem; font-weight: 800; margin-bottom: 6px;">${escapeHtml(f.question)}</h3>
                <p style="font-size: 0.92rem; line-height: 1.8; margin: 0;">${escapeHtml(f.answer)}</p>
              </div>`
            )
            .join('')}
        </section>`
      : '';

  res.send(`<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(post.meta_title || post.title)}</title>
  <meta name="description" content="${escapeHtml(post.meta_description || post.excerpt)}" />
  <meta name="keywords" content="${escapeHtml([post.focus_keyword, ...keywords].filter(Boolean).join(', '))}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />
  <meta property="og:type" content="article" />
  <meta property="og:title" content="${escapeHtml(post.meta_title || post.title)}" />
  <meta property="og:description" content="${escapeHtml(post.meta_description || post.excerpt)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta property="og:image" content="${escapeHtml(baseUrl + (post.cover_image || '/assets/after-1.jpg'))}" />
  <meta name="twitter:card" content="summary_large_image" />
  <link rel="icon" type="image/png" href="/assets/favicon.png" />
  <link rel="stylesheet" href="/css/styles.css?v=20261223" />
  <script type="application/ld+json">${JSON.stringify(articleSchema)}</script>
  ${faqSchema ? `<script type="application/ld+json">${JSON.stringify(faqSchema)}</script>` : ''}
  <style>
    .blog-content .blog-figure { margin: 22px 0; text-align: center; }
    .blog-content .blog-figure img, .blog-content img { width: 100%; max-height: 380px; object-fit: cover; border-radius: 12px; display: block; margin: 0 auto; }
    .blog-content .blog-figure figcaption { font-size: 0.84rem; color: var(--text-secondary); margin-top: 8px; }
  </style>
</head>
<body>
  <header class="site-header">
    <div class="container header-inner">
      <a href="/" class="brand">
        <img src="/assets/logo.png" alt="لوگوی نوکابین" class="brand-logo" />
        <div class="brand-text">
          <span class="brand-title">نوکابین</span>
          <span class="brand-sub">بازسازی کابینت بدون تعویض</span>
        </div>
      </a>
      <ul class="nav-links">
        <li><a href="/">صفحه اصلی</a></li>
        <li><a href="/changes.html">مشاهده تغییرات واقعی</a></li>
        <li><a href="/blog" class="active">مجله و مقالات</a></li>
        <li><a href="/#inspection">بازدید رایگان</a></li>
      </ul>
      <div class="header-actions">
        <a href="/panel.html" class="btn btn-primary btn-sm">پنل کاربری</a>
      </div>
    </div>
  </header>

  <main style="padding: 36px 0 70px;">
    <div class="container" style="max-width: 860px;">
      <nav style="font-size: 0.84rem; color: var(--text-secondary); margin-bottom: 16px;">
        <a href="/">خانه</a> / <a href="/blog">مجله نوکابین</a> / <span>${escapeHtml(post.title)}</span>
      </nav>
      <article class="card" style="padding: 28px;">
        <div style="display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin-bottom: 12px; font-size: 0.82rem; color: var(--text-secondary);">
          <span class="badge badge-approved">${escapeHtml(post.focus_keyword)}</span>
          <span>تاریخ انتشار: ${escapeHtml(post.published_date || '')}</span>
          <span>زمان مطالعه: ${post.reading_time_min || 5} دقیقه</span>
        </div>
        <h1 style="font-size: 1.65rem; font-weight: 900; line-height: 1.5; margin-bottom: 18px;">${escapeHtml(post.title)}</h1>
        <img src="${escapeHtml(post.cover_image || '/assets/after-1.jpg')}" alt="${escapeHtml(post.title)}" style="width: 100%; max-height: 400px; object-fit: cover; border-radius: 12px; margin-bottom: 24px;" />
        <div class="blog-content" style="line-height: 2; font-size: 1rem;">
          ${post.content_html}
        </div>
        ${faqHtml}
        <div style="margin-top: 32px; padding: 20px; border-radius: 12px; background: linear-gradient(135deg, #1f2937, #111827); color: #fff; text-align: center;">
          <h3 style="font-size: 1.15rem; font-weight: 800; margin-bottom: 8px;">آماده نوسازی کابینت‌های خود با یک‌دهم هزینه هستید؟</h3>
          <p style="font-size: 0.9rem; opacity: 0.9; margin-bottom: 14px;">درخواست بازدید و کارشناسی رایگان خود را همین حالا ثبت کنید.</p>
          <a href="/#inspection" class="btn btn-gold">درخواست بازدید رایگان</a>
        </div>
      </article>
    </div>
  </main>
</body>
</html>`);
});

module.exports = router;
