import { api, DemoBannerSync, DemoProductSync, escapeHtml, formatBdt } from './common.js';

const DEFAULT_BANNER_CFG = {
  imageUrl: '/assets/inara-cover-banner.jpg',
  badgeText: 'Featured Collection',
  headline: 'Every Ring Has a Story.',
  subtitle: 'Make your moments unforgettable with personalized name engravings, real fingerprint keepsake bands, and easy online ring sizing.',
  captionText: 'Custom Engravings · Fingerprint Keepsakes · Promise Rings'
};

const SAMPLE_PRESETS = [
  {
    title: 'Meher Royal Engraved Signet',
    subtitle: 'Hand-brushed signet band with precision inner & outer engraving',
    description: 'Crafted from skin-safe 316L surgical steel with 18K gold finish and custom milestone engraving.',
    material: '316L Stainless Steel · 18K Gold Vermeil',
    priceBdt: 1850,
    previousPriceBdt: 2200,
    imageUrl: '/images/catalog/name-engraved-rings.svg',
    categorySlug: 'name-engraved-rings',
    isCustomizable: true,
    allowEngravedName: true,
    allowSpecialDate: true,
    allowFingerprint: false,
    isBestSeller: true,
    isNewArrival: true
  },
  {
    title: 'Tara Minimalist Promise Band',
    subtitle: 'Sleek everyday promise band with hidden inner date engraving',
    description: 'Feather-light comfort-fit band designed for anniversaries, promises, and daily wear.',
    material: '925 Sterling Silver · Rhodium Plated',
    priceBdt: 1650,
    previousPriceBdt: 1950,
    imageUrl: '/images/catalog/promise-rings.svg',
    categorySlug: 'promise-rings',
    isCustomizable: true,
    allowEngravedName: true,
    allowSpecialDate: true,
    allowFingerprint: false,
    isBestSeller: false,
    isNewArrival: true
  },
  {
    title: 'Safa Custom Fingerprint Edition',
    subtitle: 'True ridge fingerprint etching on solid 925 sterling silver',
    description: 'Upload a clear thumbprint photo and receive a bespoke heirloom ring etched to exact detail.',
    material: '925 Sterling Silver · Comfort Fit',
    priceBdt: 2650,
    previousPriceBdt: 3100,
    imageUrl: '/images/catalog/fingerprint-rings.svg',
    categorySlug: 'fingerprint-rings',
    isCustomizable: true,
    allowEngravedName: true,
    allowSpecialDate: true,
    allowFingerprint: true,
    isBestSeller: true,
    isNewArrival: true
  }
];

const CATALOG_SVG_OPTIONS = [
  ['/images/catalog/minimalist-rings.svg', 'Minimalist Ring SVG'],
  ['/images/catalog/name-engraved-rings.svg', 'Name Engraved Ring SVG'],
  ['/images/catalog/fingerprint-rings.svg', 'Fingerprint Ring SVG'],
  ['/images/catalog/couple-rings.svg', 'Couple Rings SVG'],
  ['/images/catalog/promise-rings.svg', 'Promise Ring SVG'],
  ['/images/catalog/personalized-rings.svg', 'Personalized Ring SVG'],
  ['/images/catalog/adjustable-rings.svg', 'Adjustable Ring SVG'],
  ['/images/catalog/gift-rings.svg', 'Gift Ring Box SVG']
];

const US_SIZE_DIAMETERS = {
  '3': 14.05, '3.5': 14.45, '4': 14.86, '4.5': 15.27, '5': 15.70, '5.5': 16.10,
  '6': 16.51, '6.5': 16.92, '7': 17.35, '7.5': 17.75, '8': 18.19, '8.5': 18.59,
  '9': 18.89, '9.5': 19.41, '10': 19.84, '10.5': 20.24, '11': 20.68, '12': 21.49, '13': 22.33
};

const appEl = document.getElementById('adminApp');

const NAV_ITEMS = [
  { id: 'overview', label: 'Overview' },
  { id: 'banner', label: 'Homepage Banner' },
  { id: 'orders', label: 'Orders' },
  { id: 'products', label: 'Products' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'categories', label: 'Categories' },
  { id: 'coupons', label: 'Coupons' },
  { id: 'customers', label: 'Customers' },
  { id: 'reviews', label: 'Reviews' },
  { id: 'marketing', label: 'Meta Pixel & CAPI' },
  { id: 'settings', label: 'Store Settings' },
  { id: 'ring-sizer', label: 'Ring Size Guide' }
];

let currentUser = null;
let activeTab = 'overview';

function admToast(msg, isErr = false) {
  const div = document.createElement('div');
  div.style.cssText = `position:fixed;right:20px;bottom:20px;z-index:200;padding:11px 16px;border-radius:10px;background:${isErr ? '#b42318' : '#202223'};color:#fff;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,0.2);`;
  div.textContent = msg;
  document.body.appendChild(div);
  setTimeout(() => div.remove(), 3000);
}

function statusBadge(status) {
  const s = String(status || '');
  if (['Delivered', 'PAID', 'APPROVED', 'ACTIVE', 'RECORDED'].includes(s)) return `<span class="adm-badge ok">${escapeHtml(s)}</span>`;
  if (['Cancelled', 'FAILED', 'REJECTED', 'ARCHIVED'].includes(s)) return `<span class="adm-badge err">${escapeHtml(s)}</span>`;
  return `<span class="adm-badge warn">${escapeHtml(s)}</span>`;
}

async function bootAdmin() {
  const { user } = await api('/api/auth/me').catch(() => ({ user: null }));
  if (!user || !user.roles.some((r) => r === 'Super Admin' || r === 'Admin')) {
    currentUser = null;
    renderLogin();
    return;
  }
  currentUser = user;
  renderLayout();
}

function renderLogin() {
  appEl.innerHTML = `
    <div class="adm-login-wrap">
      <form id="admLoginForm" class="adm-login-card">
        <img src="/assets/inara-logo-transparent.png" alt="INARA" style="height:30px;margin-bottom:14px;" />
        <h1 style="margin:0 0 6px;font-size:22px;">Admin Portal Sign In</h1>
        <p style="margin:0 0 18px;font-size:13px;color:#6d7175;">Authenticated via <code>inara_auth.sqlite</code> with RBAC enforcement.</p>
        <div id="admLoginErr" style="display:none;margin-bottom:12px;padding:10px;border-radius:8px;background:#fef3f2;color:#b42318;font-size:13px;"></div>
        <div style="display:grid;gap:12px;">
          <div>
            <label style="display:block;font-size:12.5px;font-weight:600;margin-bottom:4px;">Email or Phone</label>
            <input id="admIdentifier" class="adm-input" value="admin@inara.rings" required />
          </div>
          <div>
            <label style="display:block;font-size:12.5px;font-weight:600;margin-bottom:4px;">Password</label>
            <input id="admPassword" type="password" class="adm-input" value="InaraAdmin2026!" required />
          </div>
          <button type="submit" class="adm-btn adm-btn-primary" style="width:100%;padding:10px;">Sign In to Admin</button>
        </div>
        <div style="margin-top:16px;padding:10px 12px;border-radius:8px;background:#f6f6f7;font-size:12px;color:#6d7175;">
          Super Admin: <code>admin@inara.rings</code> / <code>InaraAdmin2026!</code>
        </div>
        <div style="margin-top:14px;text-align:center;">
          <a href="/" style="font-size:12.5px;color:#f00020;font-weight:600;">&larr; Back to Home</a>
        </div>
      </form>
    </div>`;

  document.getElementById('admLoginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('admLoginErr');
    errEl.style.display = 'none';
    try {
      await api('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: document.getElementById('admIdentifier').value.trim(),
          password: document.getElementById('admPassword').value
        })
      });
      bootAdmin();
    } catch (err) {
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    }
  });
}

function renderLayout() {
  appEl.innerHTML = `
    <div class="adm-shell">
      <aside class="adm-sidebar">
        <div>
          <div class="adm-brand-head">
            <img src="/assets/inara-logo-transparent.png" alt="INARA" />
            <span class="adm-badge">SQLite</span>
          </div>
          <nav class="adm-nav" id="admNav">
            ${NAV_ITEMS.map((n) => `
              <button type="button" class="adm-nav-btn ${activeTab === n.id ? 'active' : ''}" data-tab="${n.id}">
                ${escapeHtml(n.label)}
              </button>
            `).join('')}
          </nav>
        </div>
        <div style="padding:12px;border-top:1px solid #e1e3e5;display:grid;gap:8px;">
          <div style="font-size:12px;color:#6d7175;">
            Signed in as <strong>${escapeHtml(currentUser.name)}</strong>
          </div>
          <div style="display:flex;gap:6px;">
            <a href="/" class="adm-btn" style="flex:1;">Storefront</a>
            <button type="button" id="admLogoutBtn" class="adm-btn">Logout</button>
          </div>
        </div>
      </aside>

      <div class="adm-main">
        <header class="adm-topbar">
          <h1 id="admPageTitle" style="margin:0;font-size:18px;font-weight:700;">Overview</h1>
          <div style="display:flex;gap:8px;align-items:center;">
            <a href="/" class="adm-btn">Home</a>
            <a href="/ring-size-guide.html" target="_blank" class="adm-btn adm-btn-primary">Ring Size Guide</a>
          </div>
        </header>
        <div class="adm-content" id="admContent">Loading...</div>
      </div>
    </div>`;

  document.getElementById('admNav').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (!btn) return;
    activeTab = btn.dataset.tab;
    document.querySelectorAll('#admNav .adm-nav-btn').forEach((b) => b.classList.toggle('active', b === btn));
    loadTab();
  });

  document.getElementById('admLogoutBtn').addEventListener('click', async () => {
    await api('/api/auth/logout', { method: 'POST' });
    bootAdmin();
  });

  loadTab();
}

async function loadTab() {
  const titleEl = document.getElementById('admPageTitle');
  const content = document.getElementById('admContent');
  titleEl.textContent = NAV_ITEMS.find((n) => n.id === activeTab)?.label || 'Admin';
  content.innerHTML = '<div class="adm-card">Loading...</div>';

  if (activeTab === 'overview') return renderOverview(content);
  if (activeTab === 'banner') return renderBannerTab(content);
  if (activeTab === 'orders') return renderOrders(content);
  if (activeTab === 'products') return renderProducts(content);
  if (activeTab === 'inventory') return renderInventory(content);
  if (activeTab === 'categories') return renderCategories(content);
  if (activeTab === 'coupons') return renderCoupons(content);
  if (activeTab === 'customers') return renderCustomers(content);
  if (activeTab === 'reviews') return renderReviews(content);
  if (activeTab === 'marketing') return renderMarketing(content);
  if (activeTab === 'settings') return renderSettings(content);
  if (activeTab === 'ring-sizer') return renderRingSizerTab(content);
}

async function renderOverview(content) {
  const data = await api('/api/admin/overview');
  const k = data.kpis;
  const maxRev = Math.max(1, ...data.series.map((s) => s.revenue));

  content.innerHTML = `
    <div class="adm-kpi-grid">
      <div class="adm-card"><div class="adm-kpi-label">Total Revenue</div><div class="adm-kpi-val" style="color:#f00020;">${formatBdt(k.totalRevenue)}</div></div>
      <div class="adm-card"><div class="adm-kpi-label">Total Orders</div><div class="adm-kpi-val">${k.totalOrders}</div></div>
      <div class="adm-card"><div class="adm-kpi-label">Open / Pending Orders</div><div class="adm-kpi-val">${k.pendingOrders}</div></div>
      <div class="adm-card"><div class="adm-kpi-label">Active Rings</div><div class="adm-kpi-val">${k.activeProducts}</div></div>
      <div class="adm-card"><div class="adm-kpi-label">Low Stock Sizes</div><div class="adm-kpi-val">${k.lowStockCount}</div></div>
      <div class="adm-card"><div class="adm-kpi-label">Customers / Newsletter</div><div class="adm-kpi-val">${k.customersCount} / ${k.newsletterCount}</div></div>
    </div>

    <div class="adm-card">
      <strong style="display:block;margin-bottom:12px;">Last 7 Days Revenue (SVG)</strong>
      <svg viewBox="0 0 700 160" style="width:100%;height:160px;background:#fafbfb;border-radius:8px;border:1px solid #eee;">
        ${data.series.map((s, idx) => {
          const barH = Math.round((s.revenue / maxRev) * 105);
          const x = 40 + idx * 94;
          const y = 125 - barH;
          return `
            <rect x="${x}" y="${y}" width="44" height="${Math.max(4, barH)}" rx="5" fill="#f00020" opacity="0.88" />
            <text x="${x + 22}" y="146" text-anchor="middle" font-size="11" fill="#6d7175">${escapeHtml(s.label)}</text>
            <text x="${x + 22}" y="${Math.max(14, y - 5)}" text-anchor="middle" font-size="10" fill="#202223">${s.revenue > 0 ? formatBdt(s.revenue) : '0'}</text>
          `;
        }).join('')}
      </svg>
    </div>

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px;">
      <div class="adm-card">
        <strong style="display:block;margin-bottom:10px;">Recent Orders</strong>
        ${data.recentOrders.length ? `
          <div class="adm-table-wrap"><table class="adm-table">
            <thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead>
            <tbody>
              ${data.recentOrders.map((o) => `<tr><td><strong>${escapeHtml(o.order_number)}</strong></td><td>${escapeHtml(o.customer_name)}</td><td>${formatBdt(o.total_amount_bdt)}</td><td>${statusBadge(o.order_status)}</td></tr>`).join('')}
            </tbody>
          </table></div>
        ` : '<p style="color:#6d7175;font-size:13px;">No orders yet. Place a test order from checkout!</p>'}
      </div>

      <div class="adm-card">
        <strong style="display:block;margin-bottom:10px;">Low Stock Alert (&le; threshold)</strong>
        ${data.lowStock.length ? `
          <div class="adm-table-wrap"><table class="adm-table">
            <thead><tr><th>Ring</th><th>Size</th><th>Stock</th></tr></thead>
            <tbody>
              ${data.lowStock.map((s) => `<tr><td>${escapeHtml(s.product_title)}</td><td>US ${escapeHtml(s.us_size)}</td><td>${statusBadge(String(s.stock_qty))}</td></tr>`).join('')}
            </tbody>
          </table></div>
        ` : '<p style="color:#6d7175;font-size:13px;">All active sizes are well stocked.</p>'}
      </div>
    </div>`;
}

async function renderOrders(content) {
  const { orders, stages } = await api('/api/admin/orders');
  content.innerHTML = `
    <div class="adm-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">
        <strong>All Orders (${orders.length})</strong>
        <input id="ordFilterQ" class="adm-input" style="max-width:260px;" placeholder="Filter Order ID / phone / name..." />
      </div>
      <div class="adm-table-wrap">
        <table class="adm-table" id="admOrdersTbl">
          <thead><tr><th>Order #</th><th>Customer</th><th>Method</th><th>Payment</th><th>Stage</th><th>Total</th><th>Action</th></tr></thead>
          <tbody>
            ${orders.map((o) => `
              <tr>
                <td><strong>${escapeHtml(o.order_number)}</strong></td>
                <td>${escapeHtml(o.customer_name)}<br><small style="color:#6d7175;">${escapeHtml(o.phone)}</small></td>
                <td>${escapeHtml(o.payment_method)}</td>
                <td>${statusBadge(o.payment_status)}</td>
                <td>${statusBadge(o.order_status)}</td>
                <td><strong>${formatBdt(o.total_amount_bdt)}</strong></td>
                <td><button type="button" class="adm-btn" data-open-order="${escapeHtml(o.id)}">Manage</button></td>
              </tr>
            `).join('') || '<tr><td colspan="7" style="color:#6d7175;">No orders yet.</td></tr>'}
          </tbody>
        </table>
      </div>
    </div>`;

  document.getElementById('ordFilterQ').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase();
    document.querySelectorAll('#admOrdersTbl tbody tr').forEach((tr) => {
      tr.style.display = tr.textContent.toLowerCase().includes(q) ? '' : 'none';
    });
  });

  content.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-open-order]');
    if (btn) openOrderModal(btn.dataset.openOrder, stages);
  });
}

async function openOrderModal(orderId, stages) {
  const data = await api(`/api/admin/orders/${encodeURIComponent(orderId)}`);
  const { order, items, history } = data;
  const modal = document.createElement('div');
  modal.className = 'adm-modal-backdrop';
  const waNum = String(order.phone || '').replace(/\D+/g, '');
  const waIntl = waNum.startsWith('88') ? waNum : `88${waNum}`;

  modal.innerHTML = `
    <div class="adm-modal">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
        <h2 style="margin:0;font-size:18px;">Order ${escapeHtml(order.order_number)}</h2>
        <div style="display:flex;gap:8px;">
          <a href="https://wa.me/${waIntl}" target="_blank" class="adm-btn">WhatsApp</a>
          <button type="button" class="adm-btn" onclick="window.print()">Print Invoice</button>
          <button type="button" class="adm-btn" id="ordModalClose">Close</button>
        </div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:16px;font-size:13px;">
        <div class="adm-card">
          <strong>Customer &amp; Delivery</strong>
          <div style="margin-top:6px;line-height:1.6;">
            ${escapeHtml(order.customer_name)} &middot; ${escapeHtml(order.phone)}<br>
            ${escapeHtml(order.delivery_address)}, ${escapeHtml(order.district)}<br>
            Total: <strong>${formatBdt(order.total_amount_bdt)}</strong> (Advance: ${formatBdt(order.advance_payable_bdt)})
          </div>
        </div>
        <div class="adm-card">
          <strong>Server-Side Payment Verification</strong>
          <div style="margin-top:6px;">Current: ${statusBadge(order.payment_status)} (${escapeHtml(order.payment_method)})</div>
          <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap;">
            <button type="button" class="adm-btn adm-btn-primary" data-vpay="PAID">Mark PAID</button>
            <button type="button" class="adm-btn" data-vpay="PARTIAL_PAID">Partial</button>
            <button type="button" class="adm-btn" data-vpay="FAILED">Failed</button>
          </div>
        </div>
      </div>

      <div class="adm-card" style="margin-bottom:16px;">
        <strong>Order Items &amp; Customizations</strong>
        <div style="display:grid;gap:8px;margin-top:10px;">
          ${items.map((it) => {
            let c = null; try { c = it.customization_data ? JSON.parse(it.customization_data) : null; } catch {}
            return `
              <div style="display:flex;gap:10px;align-items:center;padding:8px;border:1px solid #eee;border-radius:8px;font-size:13px;">
                <img src="${escapeHtml(it.image_path_snapshot || '/images/catalog/minimalist-rings.svg')}" style="width:44px;height:44px;border-radius:6px;object-fit:cover;" />
                <div style="flex:1;">
                  <strong>${escapeHtml(it.product_name_snapshot)}</strong> (US ${escapeHtml(it.selected_ring_size)}) &times; ${it.quantity}
                  ${c ? `<div style="font-size:12px;color:#555;">${escapeHtml(JSON.stringify(c))}</div>` : ''}
                  ${c?.fingerprintUrl ? `<img src="${escapeHtml(c.fingerprintUrl)}" style="width:54px;height:54px;border-radius:6px;margin-top:4px;border:1px solid #ccc;" />` : ''}
                </div>
                <strong>${formatBdt(it.line_total_bdt)}</strong>
              </div>`;
          }).join('')}
        </div>
      </div>

      <div class="adm-card">
        <strong>Fulfillment Stage &amp; Internal Notes</strong>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px;">
          <select id="ordStageSel" class="adm-select">
            ${stages.map((st) => `<option value="${escapeHtml(st)}" ${order.order_status === st ? 'selected' : ''}>${escapeHtml(st)}</option>`).join('')}
          </select>
          <input id="ordStageNote" class="adm-input" placeholder="Status update note..." />
        </div>
        <textarea id="ordIntNotes" rows="2" class="adm-textarea" style="margin-top:8px;" placeholder="Internal notes...">${escapeHtml(order.internal_notes || '')}</textarea>
        <div style="margin-top:10px;display:flex;justify-content:flex-end;">
          <button type="button" id="ordSaveStageBtn" class="adm-btn adm-btn-primary">Save Stage &amp; Notes</button>
        </div>
        <div style="margin-top:12px;font-size:12px;color:#6d7175;">
          ${history.map((h) => `<div>&bull; <strong>${escapeHtml(h.new_status)}</strong>: ${escapeHtml(h.note || '')} (${new Date(h.created_at).toLocaleString()})</div>`).join('')}
        </div>
      </div>
    </div>`;

  document.body.appendChild(modal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.id === 'ordModalClose') modal.remove();
  });

  modal.querySelectorAll('[data-vpay]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api(`/api/admin/orders/${encodeURIComponent(order.id)}/verify-payment`, {
        method: 'POST',
        body: JSON.stringify({ paymentStatus: btn.dataset.vpay })
      });
      admToast(`Payment updated to ${btn.dataset.vpay}`);
      modal.remove();
      loadTab();
    });
  });

  modal.querySelector('#ordSaveStageBtn').addEventListener('click', async () => {
    await api(`/api/admin/orders/${encodeURIComponent(order.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({
        orderStatus: modal.querySelector('#ordStageSel').value,
        note: modal.querySelector('#ordStageNote').value.trim(),
        internalNotes: modal.querySelector('#ordIntNotes').value
      })
    });
    admToast('Order updated.');
    modal.remove();
    loadTab();
  });
}

async function renderProducts(content) {
  const [{ products: serverProducts }, { categories }] = await Promise.all([
    api('/api/admin/products'),
    api('/api/admin/categories')
  ]);
  const prodMap = new Map(serverProducts.map((p) => [p.id, p]));
  for (const lp of DemoProductSync.getAll()) {
    if (!prodMap.has(lp.id)) prodMap.set(lp.id, lp);
  }
  const products = [...prodMap.values()];

  content.innerHTML = `
    <div class="adm-card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;flex-wrap:wrap;gap:10px;">
        <strong>Products (${products.length})</strong>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button type="button" id="admQuickSampleBtn" class="adm-btn">+ Quick Add Sample Ring</button>
          <button type="button" id="admNewProdBtn" class="adm-btn adm-btn-primary">+ Add Ring</button>
        </div>
      </div>
      <div class="adm-table-wrap">
        <table class="adm-table">
          <thead><tr><th>Product</th><th>Category</th><th>Price</th><th>Stock</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            ${products.map((p) => `
              <tr>
                <td>
                  <div style="display:flex;align-items:center;gap:10px;">
                    <img src="${escapeHtml(p.images?.[0]?.url || '/images/catalog/minimalist-rings.svg')}" style="width:40px;height:40px;border-radius:6px;object-fit:cover;" />
                    <div><strong>${escapeHtml(p.title)}</strong><br><small style="color:#6d7175;">${p.isCustomizable ? 'Customizable' : 'Standard'}</small></div>
                  </div>
                </td>
                <td>${escapeHtml(p.categoryName)}</td>
                <td><strong>${formatBdt(p.priceBdt)}</strong></td>
                <td>${p.totalStock}</td>
                <td>${statusBadge(p.productStatus)}</td>
                <td style="display:flex;gap:6px;flex-wrap:wrap;">
                  <a href="/product.html?slug=${encodeURIComponent(p.slug)}" target="_blank" class="adm-btn">View on Site</a>
                  <button type="button" class="adm-btn" data-edit-prod="${escapeHtml(p.id)}">Edit</button>
                  <button type="button" class="adm-btn" data-dup-prod="${escapeHtml(p.id)}">Duplicate</button>
                  <button type="button" class="adm-btn" data-arc-prod="${escapeHtml(p.id)}">Archive</button>
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    </div>`;

  document.getElementById('admNewProdBtn').addEventListener('click', () => openProductModal(null, categories));
  document.getElementById('admQuickSampleBtn').addEventListener('click', async () => {
    const preset = SAMPLE_PRESETS[products.length % SAMPLE_PRESETS.length];
    const cat = categories.find((c) => c.slug === preset.categorySlug) || categories[0];
    const sizes = ['6', '7', '8', '9'].map((sz) => ({
      usSize: sz,
      diameterMm: US_SIZE_DIAMETERS[sz] ?? null,
      stockQty: 10
    }));
    const res = await api('/api/admin/products', {
      method: 'POST',
      body: JSON.stringify({
        ...preset,
        categoryId: cat.id,
        productStatus: 'ACTIVE',
        sizes
      })
    });
    if (res.product) DemoProductSync.upsert(res.product);
    admToast(`Added sample ring "${preset.title}" — live on storefront!`);
    loadTab();
  });
  content.addEventListener('click', async (e) => {
    const editBtn = e.target.closest('[data-edit-prod]');
    if (editBtn) {
      const p = products.find((x) => x.id === editBtn.dataset.editProd);
      if (p) openProductModal(p, categories);
      return;
    }
    const dupBtn = e.target.closest('[data-dup-prod]');
    if (dupBtn) {
      await api(`/api/admin/products/${encodeURIComponent(dupBtn.dataset.dupProd)}/duplicate`, { method: 'POST' });
      admToast('Product duplicated as DRAFT.');
      loadTab();
      return;
    }
    const arcBtn = e.target.closest('[data-arc-prod]');
    if (arcBtn) {
      await api(`/api/admin/products/${encodeURIComponent(arcBtn.dataset.arcProd)}`, { method: 'DELETE' });
      DemoProductSync.remove(arcBtn.dataset.arcProd);
      admToast('Product archived.');
      loadTab();
    }
  });
}

function openProductModal(p, categories) {
  const modal = document.createElement('div');
  modal.className = 'adm-modal-backdrop';
  let imageUrl = p?.images?.[0]?.url || '/images/catalog/minimalist-rings.svg';
  let localDataUrl = null;
  const defaultSizesStr = p?.sizes?.length ? p.sizes.map((s) => s.usSize).join(', ') : '6, 7, 8, 9';

  modal.innerHTML = `
    <form class="adm-modal" id="prodEditForm" style="display:grid;gap:12px;">
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
        <h2 style="margin:0;font-size:18px;">${p ? 'Edit Product' : 'Create New Ring'}</h2>
        <div style="display:flex;gap:8px;align-items:center;">
          ${!p ? `
            <select id="pmPresetSel" class="adm-select" style="width:auto;font-size:12px;">
              <option value="">Fill Sample Preset...</option>
              ${SAMPLE_PRESETS.map((pr, i) => `<option value="${i}">${escapeHtml(pr.title)}</option>`).join('')}
            </select>` : ''}
          <button type="button" class="adm-btn" id="pmClose">Close</button>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div><label style="font-size:12px;font-weight:600;">Title *</label><input id="pmTitle" class="adm-input" required value="${escapeHtml(p?.title || '')}" /></div>
        <div><label style="font-size:12px;font-weight:600;">Category *</label><select id="pmCat" class="adm-select">${categories.map((c) => `<option value="${escapeHtml(c.id)}" ${p?.categoryId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`).join('')}</select></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;">
        <div><label style="font-size:12px;font-weight:600;">Price (BDT)</label><input id="pmPrice" type="number" class="adm-input" required value="${p?.priceBdt ?? 1650}" /></div>
        <div><label style="font-size:12px;font-weight:600;">Compare Price</label><input id="pmPrev" type="number" class="adm-input" value="${p?.previousPriceBdt ?? ''}" /></div>
        <div><label style="font-size:12px;font-weight:600;">Status</label><select id="pmStatus" class="adm-select"><option value="ACTIVE" ${(p?.productStatus ?? 'ACTIVE') === 'ACTIVE' ? 'selected' : ''}>ACTIVE</option><option value="DRAFT" ${p?.productStatus === 'DRAFT' ? 'selected' : ''}>DRAFT</option></select></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div><label style="font-size:12px;font-weight:600;">Material</label><input id="pmMat" class="adm-input" value="${escapeHtml(p?.material || '925 Sterling Silver')}" /></div>
        <div><label style="font-size:12px;font-weight:600;">US Sizes (comma separated)</label><input id="pmSizes" class="adm-input" value="${escapeHtml(defaultSizesStr)}" ${p ? 'disabled' : ''} /></div>
      </div>
      <div><label style="font-size:12px;font-weight:600;">Description</label><textarea id="pmDesc" rows="3" class="adm-textarea">${escapeHtml(p?.description || '')}</textarea></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
        <div>
          <label style="font-size:12px;font-weight:600;">Choose Official Ring Art</label>
          <select id="pmSvgSel" class="adm-select">
            ${CATALOG_SVG_OPTIONS.map(([u, label]) => `<option value="${u}" ${imageUrl === u ? 'selected' : ''}>${label}</option>`).join('')}
          </select>
        </div>
        <div>
          <label style="font-size:12px;font-weight:600;">Or Upload Image (JPG/PNG/WebP)</label>
          <input type="file" id="pmImgFile" accept=".jpg,.jpeg,.png,.webp" class="adm-input" />
        </div>
      </div>
      <small id="pmImgUrlLabel" style="color:#6d7175;">Image: ${escapeHtml(imageUrl)}</small>
      <div style="display:flex;flex-wrap:wrap;gap:14px;font-size:13px;">
        <label><input type="checkbox" id="pmCustom" ${p ? (p.isCustomizable ? 'checked' : '') : 'checked'} /> Customizable</label>
        <label><input type="checkbox" id="pmEng" ${p ? (p.allowEngravedName ? 'checked' : '') : 'checked'} /> Name Engraving</label>
        <label><input type="checkbox" id="pmDate" ${p ? (p.allowSpecialDate ? 'checked' : '') : 'checked'} /> Special Date</label>
        <label><input type="checkbox" id="pmFp" ${p?.allowFingerprint ? 'checked' : ''} /> Fingerprint Upload</label>
        <label><input type="checkbox" id="pmBest" ${p?.isBestSeller ? 'checked' : ''} /> Best Seller</label>
        <label><input type="checkbox" id="pmNew" ${p ? (p.isNewArrival ? 'checked' : '') : 'checked'} /> New Arrival</label>
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;">
        <button type="submit" class="adm-btn adm-btn-primary">${p ? 'Save Changes' : 'Create Product'}</button>
      </div>
    </form>`;

  document.body.appendChild(modal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.id === 'pmClose') modal.remove();
  });

  modal.querySelector('#pmPresetSel')?.addEventListener('change', (e) => {
    const idx = e.target.value;
    if (idx === '') return;
    const pr = SAMPLE_PRESETS[Number(idx)];
    if (!pr) return;
    modal.querySelector('#pmTitle').value = pr.title;
    modal.querySelector('#pmPrice').value = pr.priceBdt;
    modal.querySelector('#pmPrev').value = pr.previousPriceBdt || '';
    modal.querySelector('#pmMat').value = pr.material;
    modal.querySelector('#pmDesc').value = pr.description;
    modal.querySelector('#pmSvgSel').value = pr.imageUrl;
    imageUrl = pr.imageUrl;
    localDataUrl = null;
    modal.querySelector('#pmImgUrlLabel').textContent = `Image: ${imageUrl}`;
    const cat = categories.find((c) => c.slug === pr.categorySlug);
    if (cat) modal.querySelector('#pmCat').value = cat.id;
    modal.querySelector('#pmCustom').checked = pr.isCustomizable;
    modal.querySelector('#pmEng').checked = pr.allowEngravedName;
    modal.querySelector('#pmDate').checked = pr.allowSpecialDate;
    modal.querySelector('#pmFp').checked = pr.allowFingerprint;
    modal.querySelector('#pmBest').checked = pr.isBestSeller;
    modal.querySelector('#pmNew').checked = pr.isNewArrival;
  });

  modal.querySelector('#pmSvgSel').addEventListener('change', (e) => {
    imageUrl = e.target.value;
    localDataUrl = null;
    modal.querySelector('#pmImgUrlLabel').textContent = `Image: ${imageUrl}`;
  });

  modal.querySelector('#pmImgFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const dataBase64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(file); });
    const up = await api('/api/admin/uploads/product', { method: 'POST', body: JSON.stringify({ filename: file.name, dataBase64 }) });
    imageUrl = up.url;
    localDataUrl = up.dataUrl || null;
    modal.querySelector('#pmImgUrlLabel').textContent = `Uploaded: ${imageUrl}`;
  });

  modal.querySelector('#prodEditForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const rawSizes = modal.querySelector('#pmSizes').value.split(',').map((s) => s.trim()).filter(Boolean);
    const sizes = rawSizes.map((sz) => ({
      usSize: sz,
      diameterMm: US_SIZE_DIAMETERS[sz] ?? null,
      stockQty: 10
    }));
    const payload = {
      title: modal.querySelector('#pmTitle').value.trim(),
      categoryId: modal.querySelector('#pmCat').value,
      priceBdt: Number(modal.querySelector('#pmPrice').value),
      previousPriceBdt: modal.querySelector('#pmPrev').value ? Number(modal.querySelector('#pmPrev').value) : null,
      productStatus: modal.querySelector('#pmStatus').value,
      material: modal.querySelector('#pmMat').value.trim(),
      description: modal.querySelector('#pmDesc').value.trim(),
      imageUrl,
      isCustomizable: modal.querySelector('#pmCustom').checked,
      allowEngravedName: modal.querySelector('#pmEng').checked,
      allowSpecialDate: modal.querySelector('#pmDate').checked,
      allowFingerprint: modal.querySelector('#pmFp').checked,
      isBestSeller: modal.querySelector('#pmBest').checked,
      isNewArrival: modal.querySelector('#pmNew').checked,
      ...(!p ? { sizes } : {})
    };
    let res;
    if (p) res = await api(`/api/admin/products/${encodeURIComponent(p.id)}`, { method: 'PUT', body: JSON.stringify(payload) });
    else res = await api('/api/admin/products', { method: 'POST', body: JSON.stringify(payload) });
    if (res?.product) {
      const synced = structuredClone(res.product);
      if (localDataUrl && synced.images?.[0]) synced.images[0].url = localDataUrl;
      DemoProductSync.upsert(synced);
    }
    admToast(p ? 'Product updated.' : 'Product created — now visible on Storefront!');
    modal.remove();
    loadTab();
  });
}

async function renderInventory(content) {
  const { sizes, movements } = await api('/api/admin/inventory');
  content.innerHTML = `
    <div class="adm-card">
      <strong style="display:block;margin-bottom:12px;">Stock by Product &amp; US Size</strong>
      <div class="adm-table-wrap"><table class="adm-table">
        <thead><tr><th>Ring</th><th>Size</th><th>Stock</th><th>Adjust</th></tr></thead>
        <tbody>
          ${sizes.map((s) => `
            <tr>
              <td><strong>${escapeHtml(s.product_title)}</strong></td>
              <td>US ${escapeHtml(s.us_size)} (${s.diameter_mm || '—'} mm)</td>
              <td>${s.stock_qty <= s.low_stock_threshold ? statusBadge(String(s.stock_qty)) : `<strong>${s.stock_qty}</strong>`}</td>
              <td style="display:flex;gap:6px;">
                <button type="button" class="adm-btn" data-adj="${escapeHtml(s.id)}" data-delta="5">+5</button>
                <button type="button" class="adm-btn" data-adj="${escapeHtml(s.id)}" data-delta="-1">-1</button>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table></div>
    </div>
    <div class="adm-card">
      <strong style="display:block;margin-bottom:10px;">Recent Stock Ledger Movements</strong>
      <div class="adm-table-wrap"><table class="adm-table">
        <thead><tr><th>Product</th><th>Size</th><th>Change</th><th>Reason</th><th>Ref</th></tr></thead>
        <tbody>
          ${movements.map((m) => `<tr><td>${escapeHtml(m.product_title || m.product_id)}</td><td>US ${escapeHtml(m.size_label || '—')}</td><td><strong>${m.change_qty > 0 ? `+${m.change_qty}` : m.change_qty}</strong></td><td>${escapeHtml(m.reason)}</td><td>${escapeHtml(m.reference_id || '')}</td></tr>`).join('') || '<tr><td colspan="5" style="color:#6d7175;">No stock movements logged yet.</td></tr>'}
        </tbody>
      </table></div>
    </div>`;

  content.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-adj]');
    if (!btn) return;
    await api('/api/admin/inventory/adjust', {
      method: 'POST',
      body: JSON.stringify({ sizeId: btn.dataset.adj, changeQty: Number(btn.dataset.delta), reason: 'ADMIN_QUICK_ADJUST' })
    });
    admToast('Stock adjusted.');
    loadTab();
  });
}

async function renderCategories(content) {
  const { categories } = await api('/api/admin/categories');
  content.innerHTML = `
    <div class="adm-card">
      <form id="catAddForm" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
        <input id="catName" class="adm-input" style="max-width:240px;" required placeholder="New Category Name" />
        <input id="catDesc" class="adm-input" style="flex:1;min-width:200px;" placeholder="Description" />
        <button type="submit" class="adm-btn adm-btn-primary">Add Category</button>
      </form>
      <div class="adm-table-wrap"><table class="adm-table">
        <thead><tr><th>Name</th><th>Slug</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${categories.map((c) => `<tr><td><strong>${escapeHtml(c.name)}</strong></td><td>${escapeHtml(c.slug)}</td><td>${statusBadge(c.is_active ? 'ACTIVE' : 'ARCHIVED')}</td><td>${c.is_active ? `<button type="button" class="adm-btn" data-del-cat="${escapeHtml(c.id)}">Disable</button>` : ''}</td></tr>`).join('')}
        </tbody>
      </table></div>
    </div>`;
  document.getElementById('catAddForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await api('/api/admin/categories', { method: 'POST', body: JSON.stringify({ name: document.getElementById('catName').value, description: document.getElementById('catDesc').value }) });
    admToast('Category created.');
    loadTab();
  });
  content.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-del-cat]');
    if (btn) { await api(`/api/admin/categories/${encodeURIComponent(btn.dataset.delCat)}`, { method: 'DELETE' }); loadTab(); }
  });
}

async function renderCoupons(content) {
  const { coupons } = await api('/api/admin/coupons');
  content.innerHTML = `
    <div class="adm-card">
      <form id="cpnAddForm" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
        <input id="cpnCode" class="adm-input" style="max-width:160px;" required placeholder="CODE20" />
        <select id="cpnType" class="adm-select" style="max-width:130px;"><option value="PERCENT">Percent %</option><option value="FIXED">Fixed BDT</option></select>
        <input id="cpnVal" type="number" class="adm-input" style="max-width:110px;" required value="15" />
        <input id="cpnMin" type="number" class="adm-input" style="max-width:130px;" placeholder="Min order" value="1000" />
        <button type="submit" class="adm-btn adm-btn-primary">Create Coupon</button>
      </form>
      <div class="adm-table-wrap"><table class="adm-table">
        <thead><tr><th>Code</th><th>Discount</th><th>Min Order</th><th>Status</th><th>Toggle</th></tr></thead>
        <tbody>
          ${coupons.map((c) => `<tr><td><strong>${escapeHtml(c.code)}</strong></td><td>${c.discount_value}${c.discount_type === 'PERCENT' ? '%' : ' BDT'}</td><td>${formatBdt(c.min_order_bdt)}</td><td>${statusBadge(c.is_active ? 'ACTIVE' : 'ARCHIVED')}</td><td><button type="button" class="adm-btn" data-tog-cpn="${escapeHtml(c.id)}" data-next="${c.is_active ? 0 : 1}">${c.is_active ? 'Disable' : 'Enable'}</button></td></tr>`).join('')}
        </tbody>
      </table></div>
    </div>`;
  document.getElementById('cpnAddForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await api('/api/admin/coupons', { method: 'POST', body: JSON.stringify({ code: document.getElementById('cpnCode').value, discountType: document.getElementById('cpnType').value, discountValue: Number(document.getElementById('cpnVal').value), minOrderBdt: Number(document.getElementById('cpnMin').value) }) });
    admToast('Coupon saved.');
    loadTab();
  });
  content.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-tog-cpn]');
    if (btn) { await api(`/api/admin/coupons/${encodeURIComponent(btn.dataset.togCpn)}`, { method: 'PATCH', body: JSON.stringify({ isActive: btn.dataset.next === '1' }) }); loadTab(); }
  });
}

async function renderCustomers(content) {
  const { customers } = await api('/api/admin/customers');
  content.innerHTML = `
    <div class="adm-card">
      <strong style="display:block;margin-bottom:12px;">Customer Directory (Merged from inara_auth + inara_store)</strong>
      <div class="adm-table-wrap"><table class="adm-table">
        <thead><tr><th>Name</th><th>Phone</th><th>Email</th><th>Orders</th><th>Total Spent</th><th>Account</th></tr></thead>
        <tbody>
          ${customers.map((c) => `<tr><td><strong>${escapeHtml(c.name)}</strong></td><td>${escapeHtml(c.phone)}</td><td>${escapeHtml(c.email || '—')}</td><td>${c.ordersCount}</td><td>${formatBdt(c.totalSpentBdt)}</td><td>${c.registeredAccount ? statusBadge('ACTIVE') : '<span class="adm-badge">Guest</span>'}</td></tr>`).join('')}
        </tbody>
      </table></div>
    </div>`;
}

async function renderReviews(content) {
  const { reviews } = await api('/api/admin/reviews');
  content.innerHTML = `
    <div class="adm-card">
      <strong style="display:block;margin-bottom:12px;">Review Moderation (${reviews.length})</strong>
      <div class="adm-table-wrap"><table class="adm-table">
        <thead><tr><th>Product</th><th>Author</th><th>Rating</th><th>Review</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${reviews.map((r) => `
            <tr>
              <td>${escapeHtml(r.product_title || 'Ring')}</td>
              <td>${escapeHtml(r.author_name)}</td>
              <td>${r.rating}/5</td>
              <td>${escapeHtml(r.review_text)}</td>
              <td>${statusBadge(r.approval_status)}</td>
              <td style="display:flex;gap:6px;">
                <button type="button" class="adm-btn adm-btn-primary" data-rev="${escapeHtml(r.id)}" data-st="APPROVED">Approve</button>
                <button type="button" class="adm-btn" data-rev="${escapeHtml(r.id)}" data-st="REJECTED">Reject</button>
              </td>
            </tr>
          `).join('') || '<tr><td colspan="6" style="color:#6d7175;">No customer reviews submitted yet.</td></tr>'}
        </tbody>
      </table></div>
    </div>`;
  content.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-rev]');
    if (btn) { await api(`/api/admin/reviews/${encodeURIComponent(btn.dataset.rev)}`, { method: 'PATCH', body: JSON.stringify({ approvalStatus: btn.dataset.st, featured: btn.dataset.st === 'APPROVED' }) }); admToast(`Review ${btn.dataset.st}`); loadTab(); }
  });
}

async function renderMarketing(content) {
  const { config, logs } = await api('/api/admin/marketing');
  content.innerHTML = `
    <form id="mktForm" class="adm-card" style="display:grid;gap:14px;">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>Meta Pixel &amp; Conversions API Configuration</strong>
        <button type="button" id="mktTestBtn" class="adm-btn">Send Test Event</button>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div><label style="font-size:12px;font-weight:600;">Meta Pixel ID</label><input id="mktPixel" class="adm-input" value="${escapeHtml(config.pixelId)}" placeholder="e.g. 123456789012345" /></div>
        <div><label style="font-size:12px;font-weight:600;">Test Event Code</label><input id="mktTestCode" class="adm-input" value="${escapeHtml(config.testEventCode)}" placeholder="TEST12345" /></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div><label style="font-size:12px;font-weight:600;">CAPI Access Token ${config.hasCapiToken ? `(Saved: ${escapeHtml(config.capiTokenMasked)})` : ''}</label><input id="mktToken" type="password" class="adm-input" placeholder="Paste new token to update" /></div>
        <div><label style="font-size:12px;font-weight:600;">COD Purchase Trigger</label><select id="mktCod" class="adm-select"><option value="ORDER_CREATED" ${config.codPurchaseTrigger === 'ORDER_CREATED' ? 'selected' : ''}>On Order Created</option><option value="DELIVERED_OR_PAID" ${config.codPurchaseTrigger === 'DELIVERED_OR_PAID' ? 'selected' : ''}>Only When Paid / Delivered</option></select></div>
      </div>
      <label style="font-size:13px;"><input type="checkbox" id="mktCapiOn" ${config.capiEnabled ? 'checked' : ''} /> Enable Server-Side Conversions API Deduplication</label>
      <div><button type="submit" class="adm-btn adm-btn-primary">Save Marketing Settings</button></div>
    </form>

    <div class="adm-card">
      <strong style="display:block;margin-bottom:10px;">Meta Event Deduplication Logs (${logs.length})</strong>
      <div class="adm-table-wrap"><table class="adm-table">
        <thead><tr><th>Event</th><th>Event ID</th><th>Order #</th><th>Source</th><th>Status</th><th>Time</th></tr></thead>
        <tbody>
          ${logs.map((l) => `<tr><td><strong>${escapeHtml(l.event_name)}</strong></td><td><code>${escapeHtml(l.event_id)}</code></td><td>${escapeHtml(l.order_number || '—')}</td><td>${escapeHtml(l.source)}</td><td>${statusBadge(l.status)}</td><td>${new Date(l.created_at).toLocaleString()}</td></tr>`).join('') || '<tr><td colspan="6" style="color:#6d7175;">No events recorded yet.</td></tr>'}
        </tbody>
      </table></div>
    </div>`;

  document.getElementById('mktTestBtn').addEventListener('click', async () => {
    const res = await api('/api/admin/marketing/test-event', { method: 'POST' });
    admToast(`Test event logged: ${res.eventId}`);
    loadTab();
  });
  document.getElementById('mktForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await api('/api/admin/marketing', {
      method: 'PUT',
      body: JSON.stringify({
        pixelId: document.getElementById('mktPixel').value.trim(),
        testEventCode: document.getElementById('mktTestCode').value.trim(),
        capiAccessToken: document.getElementById('mktToken').value.trim() || undefined,
        capiEnabled: document.getElementById('mktCapiOn').checked,
        codPurchaseTrigger: document.getElementById('mktCod').value
      })
    });
    admToast('Meta Pixel & CAPI settings saved.');
    loadTab();
  });
}

async function renderSettings(content) {
  const { settings } = await api('/api/admin/settings');
  const contact = settings.brand_contact || {};
  const del = settings.delivery_charges || {};
  const adv = settings.advance_payment_rule || {};

  content.innerHTML = `
    <form id="admSetForm" class="adm-card" style="display:grid;gap:14px;">
      <strong>Storefront &amp; Delivery Settings</strong>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div><label style="font-size:12px;font-weight:600;">WhatsApp Number</label><input id="stWa" class="adm-input" value="${escapeHtml(contact.whatsapp || '01881990054')}" /></div>
        <div><label style="font-size:12px;font-weight:600;">Display Phone</label><input id="stPh" class="adm-input" value="${escapeHtml(contact.phone || '01881-990054')}" /></div>
      </div>
      <div><label style="font-size:12px;font-weight:600;">Store Address</label><input id="stAddr" class="adm-input" value="${escapeHtml(contact.address || '')}" /></div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr 1fr;gap:12px;">
        <div><label style="font-size:12px;font-weight:600;">Dhaka Delivery (BDT)</label><input id="stDhaka" type="number" class="adm-input" value="${del.dhakaBdt ?? 70}" /></div>
        <div><label style="font-size:12px;font-weight:600;">Outside Dhaka (BDT)</label><input id="stOut" type="number" class="adm-input" value="${del.outsideDhakaBdt ?? 130}" /></div>
        <div><label style="font-size:12px;font-weight:600;">Free Over (BDT)</label><input id="stFree" type="number" class="adm-input" value="${del.freeOverBdt ?? 5000}" /></div>
        <div><label style="font-size:12px;font-weight:600;">Custom Ring Advance</label><input id="stAdv" type="number" class="adm-input" value="${adv.amountBdt ?? 200}" /></div>
      </div>
      <div><button type="submit" class="adm-btn adm-btn-primary">Save Settings</button></div>
    </form>`;

  document.getElementById('admSetForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({
        brand_contact: {
          whatsapp: document.getElementById('stWa').value.trim(),
          phone: document.getElementById('stPh').value.trim(),
          address: document.getElementById('stAddr').value.trim()
        },
        delivery_charges: {
          dhakaBdt: Number(document.getElementById('stDhaka').value),
          outsideDhakaBdt: Number(document.getElementById('stOut').value),
          freeOverBdt: Number(document.getElementById('stFree').value)
        },
        advance_payment_rule: {
          enabled: true,
          mode: 'FIXED',
          amountBdt: Number(document.getElementById('stAdv').value),
          applyToCustomizableOnly: true
        }
      })
    });
    admToast('Store settings saved.');
  });
}

async function renderBannerTab(content) {
  const { settings } = await api('/api/admin/settings');
  const serverBanner = settings?.home_banner || {};
  const localBanner = DemoBannerSync.get() || {};
  const useLocal = String(localBanner.updatedAt || '') > String(serverBanner.updatedAt || '');
  const current = { ...DEFAULT_BANNER_CFG, ...(useLocal ? localBanner : serverBanner) };

  let imageUrl = current.imageUrl || DEFAULT_BANNER_CFG.imageUrl;
  let dataUrl = current.dataUrl || null;

  content.innerHTML = `
    <div style="display:grid;gap:16px;">
      <div class="adm-card" style="display:grid;gap:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;">
          <div>
            <strong style="font-size:16px;">Live Homepage Banner Preview (PC 3:1 Wide View)</strong>
            <div style="font-size:12.5px;color:#6d7175;">Recommended size: 1200×400 px or 1440×480 px (3:1 wide JPEG, PNG, or WebP under 5 MB).</div>
          </div>
          <a href="/" target="_blank" class="adm-btn">View Live Homepage</a>
        </div>

        <div style="border-radius:16px;overflow:hidden;border:1px solid #e1e3e5;background:#0b0b0b;">
          <div style="position:relative;width:100%;aspect-ratio:3/1;overflow:hidden;background:#0b0b0b;">
            <span id="bnPrevBadge" style="position:absolute;top:12px;left:12px;z-index:2;padding:5px 12px;border-radius:999px;background:rgba(17,17,17,0.82);border:1px solid rgba(255,255,255,0.2);color:#fff;font-size:11px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;">${escapeHtml(current.badgeText)}</span>
            <img id="bnPrevImg" src="${escapeHtml(imageUrl)}" alt="Banner Preview" style="width:100%;height:100%;object-fit:cover;display:block;" />
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;padding:10px 16px;background:#111;color:#fff;font-size:12.5px;">
            <span id="bnPrevCaption">${escapeHtml(current.captionText)}</span>
            <strong style="color:#f00020;">@inara.rings</strong>
          </div>
        </div>
      </div>

      <form id="admBannerForm" class="adm-card" style="display:grid;gap:14px;">
        <strong>Upload &amp; Customize Homepage Banner</strong>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:end;">
          <div>
            <label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px;">Upload Banner Image (JPEG / PNG / WebP)</label>
            <input type="file" id="bnFile" class="adm-input" accept="image/jpeg,image/png,image/webp" />
          </div>
          <div>
            <label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px;">Or Image URL</label>
            <div style="display:flex;gap:8px;">
              <input id="bnUrl" class="adm-input" value="${escapeHtml(imageUrl)}" placeholder="/assets/inara-cover-banner.jpg" />
              <button type="button" id="bnResetBtn" class="adm-btn">Reset Default</button>
            </div>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div>
            <label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px;">Highlight Badge</label>
            <input id="bnBadge" class="adm-input" value="${escapeHtml(current.badgeText)}" maxlength="40" />
          </div>
          <div>
            <label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px;">Bottom Caption Strip</label>
            <input id="bnCaption" class="adm-input" value="${escapeHtml(current.captionText)}" maxlength="120" />
          </div>
        </div>

        <div>
          <label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px;">Headline</label>
          <input id="bnHeadline" class="adm-input" value="${escapeHtml(current.headline)}" maxlength="100" />
        </div>

        <div>
          <label style="font-size:12px;font-weight:600;display:block;margin-bottom:4px;">Subtitle</label>
          <textarea id="bnSubtitle" class="adm-input" rows="2" maxlength="260">${escapeHtml(current.subtitle)}</textarea>
        </div>

        <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
          <button type="submit" class="adm-btn adm-btn-primary">Save Homepage Banner</button>
          <span id="bnUploadStatus" style="font-size:12px;color:#6d7175;"></span>
        </div>
      </form>
    </div>`;

  const prevImg = document.getElementById('bnPrevImg');
  const prevBadge = document.getElementById('bnPrevBadge');
  const prevCaption = document.getElementById('bnPrevCaption');
  const urlInput = document.getElementById('bnUrl');
  const statusEl = document.getElementById('bnUploadStatus');

  prevImg.onerror = () => {
    if (dataUrl && prevImg.src !== dataUrl) prevImg.src = dataUrl;
  };

  document.getElementById('bnBadge').addEventListener('input', (e) => {
    prevBadge.textContent = e.target.value || DEFAULT_BANNER_CFG.badgeText;
  });
  document.getElementById('bnCaption').addEventListener('input', (e) => {
    prevCaption.textContent = e.target.value || DEFAULT_BANNER_CFG.captionText;
  });
  urlInput.addEventListener('input', (e) => {
    imageUrl = e.target.value.trim() || DEFAULT_BANNER_CFG.imageUrl;
    dataUrl = null;
    prevImg.src = imageUrl;
  });

  document.getElementById('bnFile').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    statusEl.textContent = 'Uploading banner image...';
    try {
      const dataBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error('Could not read file.'));
        reader.readAsDataURL(file);
      });
      const up = await api('/api/admin/uploads/banner', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, dataBase64 })
      });
      imageUrl = up.url;
      dataUrl = up.dataUrl || null;
      urlInput.value = imageUrl;
      prevImg.src = dataUrl || imageUrl;
      statusEl.textContent = `Uploaded: ${file.name}. Click "Save Homepage Banner" to publish.`;
      admToast('Banner image uploaded! Click Save Homepage Banner to publish.');
    } catch (err) {
      statusEl.textContent = '';
      admToast(err.message, true);
    }
  });

  document.getElementById('bnResetBtn').addEventListener('click', () => {
    imageUrl = DEFAULT_BANNER_CFG.imageUrl;
    dataUrl = null;
    urlInput.value = imageUrl;
    document.getElementById('bnBadge').value = DEFAULT_BANNER_CFG.badgeText;
    document.getElementById('bnHeadline').value = DEFAULT_BANNER_CFG.headline;
    document.getElementById('bnSubtitle').value = DEFAULT_BANNER_CFG.subtitle;
    document.getElementById('bnCaption').value = DEFAULT_BANNER_CFG.captionText;
    prevImg.src = imageUrl;
    prevBadge.textContent = DEFAULT_BANNER_CFG.badgeText;
    prevCaption.textContent = DEFAULT_BANNER_CFG.captionText;
    statusEl.textContent = 'Reset to default banner. Click "Save Homepage Banner" to apply.';
  });

  document.getElementById('admBannerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      imageUrl: urlInput.value.trim() || DEFAULT_BANNER_CFG.imageUrl,
      dataUrl,
      badgeText: document.getElementById('bnBadge').value.trim() || DEFAULT_BANNER_CFG.badgeText,
      headline: document.getElementById('bnHeadline').value.trim() || DEFAULT_BANNER_CFG.headline,
      subtitle: document.getElementById('bnSubtitle').value.trim() || DEFAULT_BANNER_CFG.subtitle,
      captionText: document.getElementById('bnCaption').value.trim() || DEFAULT_BANNER_CFG.captionText,
      updatedAt: new Date().toISOString()
    };
    await api('/api/admin/settings', {
      method: 'PUT',
      body: JSON.stringify({ home_banner: payload })
    });
    DemoBannerSync.save(payload);
    statusEl.textContent = 'Saved and published to homepage!';
    admToast('Homepage banner updated! Open Home to see it live.');
  });
}

function renderRingSizerTab(content) {
  content.innerHTML = `
    <div class="adm-card" style="display:grid;gap:14px;">
      <h2 style="margin:0;font-size:18px;">INARA Ring Size Guide &amp; Screen Sizer</h2>
      <p style="margin:0;color:#6d7175;font-size:13.5px;">
        Customers can find their US ring size using the step-by-step Ring Size Guide or the interactive on-screen sizer (with ATM/bank card calibration).
      </p>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <a href="/ring-size-guide.html" target="_blank" class="adm-btn adm-btn-primary">Open Ring Size Guide</a>
        <a href="/ring-sizer/index.html" target="_blank" class="adm-btn">Open Screen Ring Sizer</a>
        <a href="/product.html?slug=noor-custom-name-band" target="_blank" class="adm-btn">Test Product Size Handoff</a>
      </div>
    </div>`;
}

bootAdmin();

