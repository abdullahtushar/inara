import {
  api,
  bindProductCardEvents,
  DemoProductSync,
  escapeHtml,
  getBootstrap,
  renderProductCardHtml,
  renderShell
} from './common.js';

async function initShop() {
  const params = new URLSearchParams(window.location.search);
  let activeCategory = params.get('category') || '';
  let customizable = params.get('customizable') === 'true';
  let sort = params.get('sort') || 'featured';
  let q = params.get('q') || '';

  await renderShell(customizable ? 'custom' : 'shop');
  const boot = await getBootstrap();

  const searchEl = document.getElementById('shopSearch');
  const sortEl = document.getElementById('shopSort');
  const customEl = document.getElementById('shopCustomOnly');
  const pillsEl = document.getElementById('shopCategoryPills');
  const gridEl = document.getElementById('shopProductsGrid');
  const metaEl = document.getElementById('shopMeta');

  searchEl.value = q;
  sortEl.value = sort;
  customEl.checked = customizable;

  function renderCategoryPills() {
    const cats = [{ slug: '', name: 'All Rings' }, ...(boot.categories || [])];
    pillsEl.innerHTML = cats
      .map(
        (c) => `<button type="button" class="chip-btn ${activeCategory === c.slug ? 'active' : ''}" data-cat="${escapeHtml(c.slug)}">${escapeHtml(c.name)}</button>`
      )
      .join('');
  }

  let currentProducts = [];
  async function loadProducts() {
    const qs = new URLSearchParams();
    if (activeCategory) qs.set('category', activeCategory);
    if (customizable) qs.set('customizable', 'true');
    if (sort) qs.set('sort', sort);
    if (q) qs.set('q', q);
    const { products: serverProducts } = await api(`/api/products?${qs.toString()}`);
    const products = DemoProductSync.mergeList(serverProducts, {
      category: activeCategory,
      customizable,
      sort,
      q
    });
    currentProducts = products;
    metaEl.textContent = `Showing ${products.length} ring${products.length === 1 ? '' : 's'}`;
    gridEl.innerHTML = products.length
      ? products.map(renderProductCardHtml).join('')
      : '<div style="grid-column:1/-1;padding:36px;text-align:center;border:1px solid #eee;border-radius:14px;">No rings match your filters. <a href="/shop.html" style="color:#F00020;font-weight:600;">Reset filters</a></div>';
  }

  bindProductCardEvents(gridEl, []);
  // Re-bind via delegation using currentProducts closure
  gridEl.addEventListener('click', (e) => {
    const wishBtn = e.target.closest('[data-wish-toggle]');
    if (wishBtn) {
      const p = currentProducts.find((x) => x.id === wishBtn.dataset.wishToggle);
      if (p) {
        import('./common.js').then(({ Store }) => {
          const added = Store.toggleWishlist(p);
          wishBtn.classList.toggle('active', added);
        });
      }
      return;
    }
    const qvBtn = e.target.closest('[data-quick-view]');
    if (qvBtn) {
      const p = currentProducts.find((x) => x.slug === qvBtn.dataset.quickView);
      if (p) import('./common.js').then(({ openQuickView }) => openQuickView(p));
    }
  });

  pillsEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cat]');
    if (!btn) return;
    activeCategory = btn.dataset.cat || '';
    renderCategoryPills();
    loadProducts();
  });

  let timer = null;
  searchEl.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      q = searchEl.value.trim();
      loadProducts();
    }, 200);
  });
  sortEl.addEventListener('change', () => {
    sort = sortEl.value;
    loadProducts();
  });
  customEl.addEventListener('change', () => {
    customizable = customEl.checked;
    loadProducts();
  });

  renderCategoryPills();
  await loadProducts();
}

initShop();

