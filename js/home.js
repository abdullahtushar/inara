import {
  api,
  bindProductCardEvents,
  DemoBannerSync,
  DemoProductSync,
  escapeHtml,
  getBootstrap,
  renderProductCardHtml,
  renderShell,
  showToast
} from './common.js';
import { calculateRingSize } from '../ring-sizer/ring-engine.js';

const DEFAULT_BANNER = {
  imageUrl: '/assets/inara-cover-banner.jpg',
  badgeText: 'Featured Collection',
  headline: 'Every Ring Has a Story.',
  subtitle: 'Make your moments unforgettable with personalized name engravings, real fingerprint keepsake bands, and easy online ring sizing.',
  captionText: 'Custom Engravings · Fingerprint Keepsakes · Promise Rings'
};

function applyHeroBanner(boot) {
  const serverBanner = boot.settings?.home_banner;
  const localBanner = DemoBannerSync.get();
  let active = DEFAULT_BANNER;

  if (serverBanner && localBanner) {
    const sTime = String(serverBanner.updatedAt || '');
    const lTime = String(localBanner.updatedAt || '');
    active = { ...DEFAULT_BANNER, ...(lTime > sTime ? localBanner : serverBanner) };
  } else if (serverBanner) {
    active = { ...DEFAULT_BANNER, ...serverBanner };
  } else if (localBanner) {
    active = { ...DEFAULT_BANNER, ...localBanner };
  }

  const imgEl = document.getElementById('heroBannerImg');
  if (imgEl) {
    const targetSrc = active.imageUrl || DEFAULT_BANNER.imageUrl;
    imgEl.onerror = () => {
      if (active.dataUrl && imgEl.src !== active.dataUrl) {
        imgEl.src = active.dataUrl;
      } else if (!imgEl.src.endsWith(DEFAULT_BANNER.imageUrl)) {
        imgEl.src = DEFAULT_BANNER.imageUrl;
      }
    };
    imgEl.src = targetSrc;
  }

  const badgeEl = document.getElementById('heroBannerBadge');
  if (badgeEl) badgeEl.textContent = active.badgeText || DEFAULT_BANNER.badgeText;

  const capEl = document.getElementById('heroBannerCaption');
  if (capEl) capEl.textContent = active.captionText || DEFAULT_BANNER.captionText;

  const headEl = document.getElementById('heroBannerHeadline');
  if (headEl) headEl.textContent = active.headline || DEFAULT_BANNER.headline;

  const subEl = document.getElementById('heroBannerSubtitle');
  if (subEl) subEl.textContent = active.subtitle || DEFAULT_BANNER.subtitle;

  const handleEl = document.getElementById('heroSocialHandle');
  if (handleEl) handleEl.textContent = boot.settings?.social_links?.handle || '@inara.rings';
}

async function initHome() {
  await renderShell('home');
  const boot = await getBootstrap();
  applyHeroBanner(boot);

  const trust = boot.settings?.trust_indicators || [];
  const trustGrid = document.getElementById('trustGrid');
  if (trustGrid) {
    trustGrid.innerHTML = trust
      .map(
        (t) => `
      <div class="trust-item">
        <span class="trust-icon">&#10022;</span>
        <div>
          <strong>${escapeHtml(t.title)}</strong>
          <span>${escapeHtml(t.subtitle)}</span>
        </div>
      </div>`
      )
      .join('');
  }

  const catGrid = document.getElementById('categoriesGrid');
  if (catGrid) {
    catGrid.innerHTML = (boot.categories || [])
      .map(
        (c) => `
      <a href="/shop.html?category=${encodeURIComponent(c.slug)}" class="category-card">
        <div class="category-thumb">
          <img src="${escapeHtml(c.imageUrl || '/images/catalog/minimalist-rings.svg')}" alt="${escapeHtml(c.name)}" loading="lazy" />
        </div>
        <div class="category-body">
          <strong>${escapeHtml(c.name)}</strong>
          <span style="color:#F00020;font-weight:700;">&rarr;</span>
        </div>
      </a>`
      )
      .join('');
  }

  const [{ products: bestRaw }, { products: newestRaw }, { reviews }] = await Promise.all([
    api('/api/products?bestSeller=1&sort=newest'),
    api('/api/products?newArrival=1&sort=newest'),
    api('/api/reviews/approved')
  ]);

  const best = DemoProductSync.mergeList(bestRaw, { bestSeller: true, sort: 'newest' });
  const newest = DemoProductSync.mergeList(newestRaw, { newArrival: true, sort: 'newest' });

  const bestGrid = document.getElementById('bestSellersGrid');
  if (bestGrid) {
    const list = best.slice(0, 4);
    bestGrid.innerHTML = list.map(renderProductCardHtml).join('');
    bindProductCardEvents(bestGrid, list);
  }

  const newGrid = document.getElementById('newArrivalsGrid');
  if (newGrid) {
    const list = newest.slice(0, 4);
    newGrid.innerHTML = list.map(renderProductCardHtml).join('');
    bindProductCardEvents(newGrid, list);
  }

  const revWrap = document.getElementById('homeReviewsWrap');
  if (revWrap) {
    if (reviews && reviews.length > 0) {
      revWrap.innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px;">
          ${reviews
            .map(
              (r) => `
            <div style="background:#fff;border:1px solid #eee;border-radius:14px;padding:20px;">
              <div style="color:#F00020;font-size:13px;margin-bottom:8px;">${'&#9733;'.repeat(Math.max(1, Math.min(5, r.rating)))}</div>
              <p style="margin:0 0 12px;font-size:14px;line-height:1.6;">${escapeHtml(r.review_text)}</p>
              <div style="font-size:12px;color:#777;">
                <strong>${escapeHtml(r.author_name)}</strong>
                ${r.verified_purchase ? ' &middot; Verified Purchase' : ''}
                ${r.product_name ? ` &middot; ${escapeHtml(r.product_name)}` : ''}
              </div>
            </div>`
            )
            .join('')}
        </div>`;
    } else {
      revWrap.innerHTML = `
        <div style="background:#ffffff;border:1px solid #eeeeee;border-radius:14px;padding:28px;text-align:center;">
          <p style="margin:0 0 6px;font-weight:600;">Customer reviews appear here once verified orders are rated and approved.</p>
          <p style="margin:0;font-size:13px;color:#777;">INARA publishes genuine feedback from verified customers only.</p>
        </div>`;
    }
  }

  // Inline Ring Engine Quick Check using verbatim ring-engine.js
  const typeEl = document.getElementById('homeEngType');
  const unitEl = document.getElementById('homeEngUnit');
  const inputEl = document.getElementById('homeEngInput');
  const outEl = document.getElementById('homeEngOut');
  function updateQuickEngine() {
    if (!outEl) return;
    const res = calculateRingSize(inputEl.value, typeEl.value, unitEl.value);
    if (!res.ok) {
      outEl.innerHTML = `<span style="color:#fca5a5;font-size:13px;">${escapeHtml(res.message)}</span>`;
      return;
    }
    outEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;">
        <div>
          <span style="font-size:11px;text-transform:uppercase;letter-spacing:0.08em;color:#aaa;">Your Ring Size</span>
          <div style="font-size:26px;font-weight:700;color:#F00020;">US ${res.size}</div>
        </div>
        <div style="text-align:right;font-size:12.5px;color:#d4d4d4;">
          <div>Diameter: <strong>${res.diameter.toFixed(2)} mm</strong></div>
          <div>Circumference: <strong>${res.circumference.toFixed(2)} mm</strong></div>
        </div>
      </div>`;
  }
  [typeEl, unitEl, inputEl].forEach((el) => el?.addEventListener('input', updateQuickEngine));
  updateQuickEngine();

  document.getElementById('newsletterForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const emailInput = document.getElementById('newsletterEmail');
    try {
      await api('/api/newsletter', {
        method: 'POST',
        body: JSON.stringify({ email: emailInput.value })
      });
      showToast('Subscribed to INARA Letters!');
      emailInput.value = '';
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

initHome();

