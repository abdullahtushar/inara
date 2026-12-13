import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const SEED_URL = new URL('../data/seed-catalog.json', import.meta.url);

function resolveSeedPath() {
  const candidates = [
    SEED_URL,
    path.join(ROOT_DIR, 'data', 'seed-catalog.json'),
    path.join(process.cwd(), 'data', 'seed-catalog.json')
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {}
  }
  return null;
}

const IS_EPHEMERAL = Boolean(process.env.VERCEL || process.env.INARA_EPHEMERAL_FS);
const DEFAULT_DATA_DIR = IS_EPHEMERAL
  ? path.join(os.tmpdir(), 'inara-data')
  : path.join(ROOT_DIR, 'data');

const SESSION_COOKIE = 'inara_session';

const ORDER_STAGES = [
  'Order Received',
  'Confirmed',
  'In Production',
  'Engraving / Crafting',
  'Quality Check',
  'Ready to Ship',
  'Shipped',
  'Delivered',
  'Cancelled'
];

let _dbs = null;

function getDbs() {
  if (_dbs) return _dbs;

  const authPath = process.env.INARA_AUTH_DB || path.join(DEFAULT_DATA_DIR, 'inara_auth.sqlite');
  const storePath = process.env.INARA_STORE_DB || path.join(DEFAULT_DATA_DIR, 'inara_store.sqlite');

  fs.mkdirSync(path.dirname(authPath), { recursive: true });
  fs.mkdirSync(path.dirname(storePath), { recursive: true });

  const authDb = new DatabaseSync(authPath);
  const storeDb = new DatabaseSync(storePath);
  authDb.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  storeDb.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  initDatabases(authDb, storeDb);
  _dbs = { authDb, storeDb };
  return _dbs;
}

function nowIso() {
  return new Date().toISOString();
}

function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

function hashPassword(password) {
  const iterations = 100000;
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('hex');
  return `pbkdf2_sha256$${iterations}$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number(parts[1]);
  const salt = parts[2];
  const expected = parts[3];
  if (!Number.isFinite(iterations) || iterations < 1000 || !salt || !expected) return false;
  const actual = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('hex');
  const aBuf = Buffer.from(actual, 'hex');
  const bBuf = Buffer.from(expected, 'hex');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

function sha256Hex(val) {
  return crypto.createHash('sha256').update(String(val)).digest('hex');
}

function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D+/g, '');
  return digits.length > 11 ? digits.slice(-11) : digits;
}

function slugify(str) {
  return (
    String(str || '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || `ring-${Date.now()}`
  );
}

function initDatabases(authDb, storeDb) {
  authDb.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      phone TEXT UNIQUE,
      password_hash TEXT NOT NULL,
      account_status TEXT NOT NULL DEFAULT 'ACTIVE',
      created_at TEXT NOT NULL,
      last_login_at TEXT
    );
    CREATE TABLE IF NOT EXISTS roles (
      id TEXT PRIMARY KEY,
      role_name TEXT UNIQUE NOT NULL
    );
    CREATE TABLE IF NOT EXISTS user_roles (
      user_id TEXT NOT NULL,
      role_id TEXT NOT NULL,
      PRIMARY KEY (user_id, role_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS login_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS login_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      identifier TEXT NOT NULL,
      ip_address TEXT,
      status TEXT NOT NULL,
      attempted_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS security_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT,
      event_type TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      details TEXT,
      created_at TEXT NOT NULL
    );
  `);

  storeDb.exec(`
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      description TEXT,
      image_url TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1
    );
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      subtitle TEXT,
      description TEXT NOT NULL,
      material TEXT NOT NULL,
      delivery_info TEXT NOT NULL,
      price_bdt REAL NOT NULL,
      previous_price_bdt REAL,
      discount_percent INTEGER,
      is_customizable INTEGER NOT NULL DEFAULT 0,
      allow_engraved_name INTEGER NOT NULL DEFAULT 0,
      allow_special_date INTEGER NOT NULL DEFAULT 0,
      allow_short_message INTEGER NOT NULL DEFAULT 0,
      allow_fingerprint INTEGER NOT NULL DEFAULT 0,
      allow_reference_image INTEGER NOT NULL DEFAULT 0,
      allow_additional_notes INTEGER NOT NULL DEFAULT 1,
      allow_backorder INTEGER NOT NULL DEFAULT 0,
      low_stock_threshold INTEGER NOT NULL DEFAULT 5,
      product_status TEXT NOT NULL DEFAULT 'ACTIVE',
      is_best_seller INTEGER NOT NULL DEFAULT 0,
      is_new_arrival INTEGER NOT NULL DEFAULT 0,
      category_id TEXT NOT NULL,
      total_stock INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (category_id) REFERENCES categories(id)
    );
    CREATE TABLE IF NOT EXISTS product_images (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      url TEXT NOT NULL,
      alt_text TEXT,
      sort_order INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS product_sizes (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      us_size TEXT NOT NULL,
      diameter_mm REAL,
      stock_qty INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS product_variants (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      name TEXT NOT NULL,
      sku TEXT NOT NULL,
      price_delta_bdt REAL NOT NULL DEFAULT 0,
      stock_qty INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      order_number TEXT UNIQUE NOT NULL,
      idempotency_key TEXT UNIQUE,
      auth_user_id TEXT,
      customer_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      alt_phone TEXT,
      email TEXT,
      district TEXT NOT NULL,
      city_area TEXT,
      delivery_address TEXT NOT NULL,
      order_notes TEXT,
      internal_notes TEXT,
      coupon_code TEXT,
      subtotal_bdt REAL NOT NULL,
      delivery_charge_bdt REAL NOT NULL,
      discount_amount_bdt REAL NOT NULL DEFAULT 0,
      total_amount_bdt REAL NOT NULL,
      advance_payable_bdt REAL NOT NULL DEFAULT 0,
      remaining_payable_bdt REAL NOT NULL,
      payment_method TEXT NOT NULL,
      payment_status TEXT NOT NULL,
      order_status TEXT NOT NULL,
      purchase_event_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS order_items (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      product_id TEXT NOT NULL,
      variant_id TEXT,
      variant_name TEXT,
      product_name_snapshot TEXT NOT NULL,
      product_slug_snapshot TEXT NOT NULL,
      image_path_snapshot TEXT,
      quantity INTEGER NOT NULL,
      selected_ring_size TEXT NOT NULL,
      selected_diameter_mm REAL,
      unit_price_bdt REAL NOT NULL,
      line_total_bdt REAL NOT NULL,
      customization_data TEXT,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS order_status_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_id TEXT NOT NULL,
      previous_status TEXT,
      new_status TEXT NOT NULL,
      note TEXT,
      changed_by_auth_user_id TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      payment_method TEXT NOT NULL,
      transaction_id TEXT,
      gateway_val_id TEXT,
      amount_bdt REAL NOT NULL,
      payment_status TEXT NOT NULL,
      verified_server_side INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS inventory_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id TEXT NOT NULL,
      size_label TEXT,
      change_qty INTEGER NOT NULL,
      reason TEXT NOT NULL,
      reference_id TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS coupons (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      discount_type TEXT NOT NULL,
      discount_value REAL NOT NULL,
      min_order_bdt REAL NOT NULL DEFAULT 0,
      max_discount_bdt REAL,
      is_active INTEGER NOT NULL DEFAULT 1,
      expires_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL,
      auth_user_id TEXT,
      author_name TEXT NOT NULL,
      rating INTEGER NOT NULL,
      review_text TEXT NOT NULL,
      verified_purchase INTEGER NOT NULL DEFAULT 0,
      approval_status TEXT NOT NULL DEFAULT 'PENDING',
      featured INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS newsletter_subscribers (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS site_settings (
      key TEXT PRIMARY KEY,
      value_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS marketing_config (
      id TEXT PRIMARY KEY,
      pixel_id TEXT,
      capi_enabled INTEGER NOT NULL DEFAULT 0,
      capi_access_token TEXT,
      test_event_code TEXT,
      cod_purchase_trigger TEXT NOT NULL DEFAULT 'ORDER_CREATED',
      track_pageview INTEGER NOT NULL DEFAULT 1,
      track_viewcontent INTEGER NOT NULL DEFAULT 1,
      track_search INTEGER NOT NULL DEFAULT 1,
      track_addtowishlist INTEGER NOT NULL DEFAULT 1,
      track_addtocart INTEGER NOT NULL DEFAULT 1,
      track_initiatecheckout INTEGER NOT NULL DEFAULT 1,
      track_addpaymentinfo INTEGER NOT NULL DEFAULT 1,
      track_purchase INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS meta_event_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_name TEXT NOT NULL,
      event_id TEXT NOT NULL,
      order_number TEXT,
      source TEXT NOT NULL,
      status TEXT NOT NULL,
      payload_summary TEXT,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS customization_uploads (
      id TEXT PRIMARY KEY,
      file_path TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS uploaded_media (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      data_base64 TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  seedDataIfEmpty(authDb, storeDb);
}

function seedDataIfEmpty(authDb, storeDb) {
  for (const r of ['Super Admin', 'Admin', 'Customer']) {
    authDb.prepare('INSERT OR IGNORE INTO roles (id, role_name) VALUES (?, ?)').run(uid('role'), r);
  }

  const adminCount = authDb.prepare('SELECT COUNT(*) as n FROM users').get().n;
  if (adminCount === 0) {
    const adminId = 'usr_super_admin_inara';
    authDb.prepare(
      'INSERT INTO users (id, name, email, phone, password_hash, account_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(adminId, 'INARA Super Admin', 'admin@inara.rings', '01881990054', hashPassword('InaraAdmin2026!'), 'ACTIVE', nowIso());
    const saRole = authDb.prepare('SELECT id FROM roles WHERE role_name = ?').get('Super Admin');
    if (saRole) {
      authDb.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)').run(adminId, saRole.id);
    }
  }

  const catCount = storeDb.prepare('SELECT COUNT(*) as n FROM categories').get().n;
  const seedPath = catCount === 0 ? resolveSeedPath() : null;
  if (catCount === 0 && seedPath) {
    const seed = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
    const fixAssetPath = (u) => (u ? '/' + String(u).replace(/^\/+/, '') : '');
    const ts = nowIso();

    const insCat = storeDb.prepare(
      'INSERT OR IGNORE INTO categories (id, name, slug, description, image_url, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const c of seed.categories || []) {
      insCat.run(c.id, c.name, c.slug, c.description || '', fixAssetPath(c.imageUrl), c.sortOrder ?? 0, c.isActive ?? 1);
    }

    const sizesByProd = new Map();
    for (const s of seed.sizes || []) {
      if (!sizesByProd.has(s.productId)) sizesByProd.set(s.productId, []);
      sizesByProd.get(s.productId).push(s);
    }

    const insProd = storeDb.prepare(`
      INSERT OR IGNORE INTO products (
        id, title, slug, subtitle, description, material, delivery_info, price_bdt, previous_price_bdt,
        discount_percent, is_customizable, allow_engraved_name, allow_special_date, allow_short_message,
        allow_fingerprint, allow_reference_image, allow_additional_notes, allow_backorder, low_stock_threshold,
        product_status, is_best_seller, is_new_arrival, category_id, total_stock, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 5, 'ACTIVE', ?, ?, ?, ?, ?, ?)
    `);
    for (const p of seed.products || []) {
      const pSizes = sizesByProd.get(p.id) || [];
      const totalStock = pSizes.reduce((acc, s) => acc + Number(s.stockQty || 0), 0);
      insProd.run(
        p.id, p.title, p.slug, p.subtitle, p.description, p.material, p.deliveryInfo,
        p.priceBdt, p.previousPriceBdt, p.discountPercent,
        p.isCustomizable ? 1 : 0, p.allowEngravedName ? 1 : 0, p.allowSpecialDate ? 1 : 0,
        p.allowShortMessage ? 1 : 0, p.allowFingerprint ? 1 : 0, p.allowReferenceImage ? 1 : 0,
        p.allowAdditionalNotes ? 1 : 0, p.isBestSeller ? 1 : 0, p.isNewArrival ? 1 : 0,
        p.categoryId, totalStock, ts, ts
      );
    }

    const insImg = storeDb.prepare(
      'INSERT OR IGNORE INTO product_images (id, product_id, url, alt_text, sort_order) VALUES (?, ?, ?, ?, ?)'
    );
    for (const img of seed.images || []) {
      insImg.run(img.id, img.productId, fixAssetPath(img.url), img.altText || '', img.sortOrder ?? 1);
    }

    const insSize = storeDb.prepare(
      'INSERT OR IGNORE INTO product_sizes (id, product_id, us_size, diameter_mm, stock_qty, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const s of seed.sizes || []) {
      insSize.run(s.id, s.productId, s.usSize, s.diameterMm ?? null, s.stockQty ?? 0, s.sortOrder ?? 0);
    }

    const insVar = storeDb.prepare(
      'INSERT OR IGNORE INTO product_variants (id, product_id, name, sku, price_delta_bdt, stock_qty, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const v of seed.variants || []) {
      insVar.run(v.id, v.productId, v.name, v.sku, v.priceDeltaBdt ?? 0, v.stockQty ?? 0, v.isActive ?? 1);
    }

    const insSet = storeDb.prepare(
      'INSERT OR IGNORE INTO site_settings (key, value_json, updated_at) VALUES (?, ?, ?)'
    );
    for (const st of seed.settings || []) {
      insSet.run(st.key, st.valueJson, ts);
    }
  }

  if (storeDb.prepare('SELECT COUNT(*) as n FROM coupons').get().n === 0) {
    storeDb.prepare(
      'INSERT INTO coupons (id, code, discount_type, discount_value, min_order_bdt, max_discount_bdt, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
    ).run('cpn_inara10', 'INARA10', 'PERCENT', 10, 1000, 500, nowIso());
  }

  if (storeDb.prepare('SELECT COUNT(*) as n FROM marketing_config').get().n === 0) {
    storeDb.prepare(
      'INSERT INTO marketing_config (id, pixel_id, capi_enabled, capi_access_token, test_event_code, cod_purchase_trigger, updated_at) VALUES (?, ?, 0, ?, ?, ?, ?)'
    ).run('default', '', '', '', 'ORDER_CREATED', nowIso());
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return out;
}

function getClientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.trim()) return fwd.split(',')[0].trim();
  return req.socket?.remoteAddress || '127.0.0.1';
}

function getSessionUser(authDb, req) {
  const cookies = parseCookies(req);
  const rawToken = cookies[SESSION_COOKIE];
  if (!rawToken) return null;
  const tokenHash = sha256Hex(rawToken);
  const session = authDb.prepare(
    'SELECT * FROM login_sessions WHERE token_hash = ? AND revoked_at IS NULL'
  ).get(tokenHash);
  if (!session) return null;
  if (new Date(session.expires_at).getTime() <= Date.now()) return null;

  const user = authDb.prepare('SELECT * FROM users WHERE id = ?').get(session.user_id);
  if (!user || user.account_status !== 'ACTIVE') return null;

  const roles = authDb.prepare(
    'SELECT r.role_name FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ?'
  ).all(user.id).map((r) => r.role_name);

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    accountStatus: user.account_status,
    roles,
    sessionId: session.id
  };
}

function isAdminUser(user) {
  return Boolean(user && user.roles.some((r) => r === 'Super Admin' || r === 'Admin'));
}

function writeSecurityLog(authDb, userId, eventType, req, details = null) {
  authDb.prepare(
    'INSERT INTO security_logs (user_id, event_type, ip_address, user_agent, details, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(userId || null, eventType, getClientIp(req), String(req.headers['user-agent'] || '').slice(0, 250), details, nowIso());
}

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

async function readJsonBody(req, maxBytes = 8 * 1024 * 1024) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) throw new Error('Payload too large');
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  if (!raw.trim()) return {};
  return JSON.parse(raw);
}

function getSettingsMap(storeDb) {
  const rows = storeDb.prepare('SELECT key, value_json FROM site_settings').all();
  const out = {};
  for (const r of rows) {
    try {
      out[r.key] = JSON.parse(r.value_json);
    } catch {
      out[r.key] = r.value_json;
    }
  }
  return out;
}

function serializeProducts(storeDb, rows) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const placeholders = ids.map(() => '?').join(',');
  const cats = new Map(storeDb.prepare('SELECT * FROM categories').all().map((c) => [c.id, c]));
  const imgsByProd = new Map();
  for (const img of storeDb.prepare(`SELECT * FROM product_images WHERE product_id IN (${placeholders}) ORDER BY sort_order ASC`).all(...ids)) {
    if (!imgsByProd.has(img.product_id)) imgsByProd.set(img.product_id, []);
    imgsByProd.get(img.product_id).push({ id: img.id, url: img.url, altText: img.alt_text || '' });
  }
  const sizesByProd = new Map();
  for (const s of storeDb.prepare(`SELECT * FROM product_sizes WHERE product_id IN (${placeholders}) ORDER BY sort_order ASC`).all(...ids)) {
    if (!sizesByProd.has(s.product_id)) sizesByProd.set(s.product_id, []);
    sizesByProd.get(s.product_id).push({
      id: s.id,
      usSize: s.us_size,
      diameterMm: s.diameter_mm !== null ? Number(s.diameter_mm) : null,
      stockQty: Number(s.stock_qty)
    });
  }
  const varsByProd = new Map();
  for (const v of storeDb.prepare(`SELECT * FROM product_variants WHERE product_id IN (${placeholders}) AND is_active = 1`).all(...ids)) {
    if (!varsByProd.has(v.product_id)) varsByProd.set(v.product_id, []);
    varsByProd.get(v.product_id).push({
      id: v.id,
      name: v.name,
      sku: v.sku,
      priceDeltaBdt: Number(v.price_delta_bdt),
      stockQty: Number(v.stock_qty)
    });
  }

  return rows.map((p) => {
    const cat = cats.get(p.category_id);
    const sizes = sizesByProd.get(p.id) || [];
    const totalStock = sizes.length ? sizes.reduce((a, b) => a + b.stockQty, 0) : Number(p.total_stock || 0);
    return {
      id: p.id,
      title: p.title,
      slug: p.slug,
      subtitle: p.subtitle,
      description: p.description,
      material: p.material,
      deliveryInfo: p.delivery_info,
      priceBdt: Number(p.price_bdt),
      previousPriceBdt: p.previous_price_bdt !== null ? Number(p.previous_price_bdt) : null,
      discountPercent: p.discount_percent !== null ? Number(p.discount_percent) : null,
      isCustomizable: Boolean(p.is_customizable),
      allowEngravedName: Boolean(p.allow_engraved_name),
      allowSpecialDate: Boolean(p.allow_special_date),
      allowShortMessage: Boolean(p.allow_short_message),
      allowFingerprint: Boolean(p.allow_fingerprint),
      allowReferenceImage: Boolean(p.allow_reference_image),
      allowAdditionalNotes: Boolean(p.allow_additional_notes),
      allowBackorder: Boolean(p.allow_backorder),
      lowStockThreshold: Number(p.low_stock_threshold ?? 5),
      productStatus: p.product_status,
      isBestSeller: Boolean(p.is_best_seller),
      isNewArrival: Boolean(p.is_new_arrival),
      categoryId: p.category_id,
      categoryName: cat?.name || 'Rings',
      categorySlug: cat?.slug || '',
      images: imgsByProd.get(p.id) || [],
      sizes,
      variants: varsByProd.get(p.id) || [],
      totalStock,
      createdAt: p.created_at
    };
  });
}

function detectImageExt(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: '.jpg', mime: 'image/jpeg' };
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { ext: '.png', mime: 'image/png' };
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { ext: '.webp', mime: 'image/webp' };
  return null;
}

function storeUploadedMedia(storeDb, kind, dataBase64, originalName) {
  const cleanB64 = String(dataBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!cleanB64) return { ok: false, error: 'Missing image data.' };
  const buf = Buffer.from(cleanB64, 'base64');
  if (buf.length === 0 || buf.length > 5 * 1024 * 1024) {
    return { ok: false, error: 'Image must be non-empty and under 5 MB.' };
  }
  const detected = detectImageExt(buf);
  if (!detected) {
    return { ok: false, error: 'Only valid JPEG, PNG, or WebP images are allowed.' };
  }
  const id = uid('med');
  const normB64 = buf.toString('base64');
  const cleanName = String(originalName || `image${detected.ext}`).slice(0, 180);
  storeDb.prepare(
    'INSERT INTO uploaded_media (id, kind, original_name, mime_type, data_base64, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, kind, cleanName, detected.mime, normB64, buf.length, nowIso());

  const dataUrlLimit = kind === 'banner' ? 900 * 1024 : 450 * 1024;
  return {
    ok: true,
    id,
    url: `/api/media/${id}`,
    dataUrl: buf.length <= dataUrlLimit ? `data:${detected.mime};base64,${normB64}` : null,
    originalName: cleanName,
    mime: detected.mime,
    sizeBytes: buf.length
  };
}

function getMarketingRow(storeDb) {
  return storeDb.prepare('SELECT * FROM marketing_config WHERE id = ?').get('default');
}

function logMetaEvent(storeDb, eventName, eventId, orderNumber, source, status, summaryObj) {
  storeDb.prepare(
    'INSERT INTO meta_event_logs (event_name, event_id, order_number, source, status, payload_summary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(eventName, eventId, orderNumber || null, source, status, JSON.stringify(summaryObj || {}), nowIso());
}

export async function handleApiRequest(req, res) {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    if (url.searchParams.get('__blocked') === '1') {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      return res.end('Forbidden');
    }

    let pathname = url.pathname;
    if (
      (pathname === '/api/index' || pathname === '/api/index.mjs' || pathname === '/api') &&
      url.searchParams.has('__path')
    ) {
      const forwarded = String(url.searchParams.get('__path') || '').replace(/^\/+/, '');
      pathname = `/api/${forwarded}`;
    }
    url.searchParams.delete('__path');

    const method = req.method || 'GET';

    // Block private paths if rewritten through Vercel or requested directly
    if (
      pathname.startsWith('/data/') ||
      pathname.startsWith('/tests/') ||
      pathname.startsWith('/lib/') ||
      pathname === '/api/index' ||
      pathname === '/api/index.mjs'
    ) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      return res.end('Forbidden');
    }

    const { authDb, storeDb } = getDbs();

    if (pathname === '/api/health' && method === 'GET') {
      const authOk = authDb.prepare('SELECT 1 as ok').get().ok === 1;
      const storeOk = storeDb.prepare('SELECT 1 as ok').get().ok === 1;
      return sendJson(res, 200, {
        ok: authOk && storeOk,
        runtime: process.env.VERCEL ? 'vercel-node' : 'node',
        ephemeral: IS_EPHEMERAL,
        db: 'sqlite-dual'
      });
    }

    if (pathname.startsWith('/api/media/') && method === 'GET') {
      const id = decodeURIComponent(pathname.slice('/api/media/'.length));
      const row = storeDb.prepare('SELECT mime_type, data_base64 FROM uploaded_media WHERE id = ?').get(id);
      if (!row) return sendJson(res, 404, { error: 'Media not found.' });
      const buf = Buffer.from(row.data_base64, 'base64');
      res.writeHead(200, {
        'Content-Type': row.mime_type || 'application/octet-stream',
        'Content-Length': buf.length,
        'Cache-Control': 'public, max-age=86400'
      });
      return res.end(buf);
    }

    if (pathname === '/api/store/bootstrap' && method === 'GET') {
      const settings = getSettingsMap(storeDb);
      const categories = storeDb.prepare('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC').all();
      const mkt = getMarketingRow(storeDb);
      return sendJson(res, 200, {
        settings,
        categories: categories.map((c) => ({
          id: c.id,
          name: c.name,
          slug: c.slug,
          description: c.description,
          imageUrl: c.image_url,
          sortOrder: c.sort_order
        })),
        marketing: mkt
          ? {
              pixelId: mkt.pixel_id || '',
              codPurchaseTrigger: mkt.cod_purchase_trigger,
              events: {
                PageView: Boolean(mkt.track_pageview),
                ViewContent: Boolean(mkt.track_viewcontent),
                Search: Boolean(mkt.track_search),
                AddToWishlist: Boolean(mkt.track_addtowishlist),
                AddToCart: Boolean(mkt.track_addtocart),
                InitiateCheckout: Boolean(mkt.track_initiatecheckout),
                AddPaymentInfo: Boolean(mkt.track_addpaymentinfo),
                Purchase: Boolean(mkt.track_purchase)
              }
            }
          : null
      });
    }

    if (pathname === '/api/products' && method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const category = (url.searchParams.get('category') || '').trim();
      const customizable = url.searchParams.get('customizable') === 'true';
      const bestSeller = url.searchParams.get('bestSeller') === '1';
      const newArrival = url.searchParams.get('newArrival') === '1';
      const sort = url.searchParams.get('sort') || 'featured';

      let sql = "SELECT p.* FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.product_status = 'ACTIVE'";
      const params = [];
      if (category) {
        sql += ' AND c.slug = ?';
        params.push(category);
      }
      if (customizable) sql += ' AND p.is_customizable = 1';
      if (bestSeller) sql += ' AND p.is_best_seller = 1';
      if (newArrival) sql += ' AND p.is_new_arrival = 1';
      if (q) {
        sql += " AND (LOWER(p.title) LIKE ? OR LOWER(COALESCE(p.subtitle, '')) LIKE ? OR LOWER(p.material) LIKE ?)";
        params.push(`%${q}%`, `%${q}%`, `%${q}%`);
      }

      if (sort === 'price-asc') sql += ' ORDER BY p.price_bdt ASC';
      else if (sort === 'price-desc') sql += ' ORDER BY p.price_bdt DESC';
      else if (sort === 'newest') sql += ' ORDER BY p.created_at DESC';
      else if (sort === 'best-selling') sql += ' ORDER BY p.is_best_seller DESC, p.created_at DESC';
      else sql += ' ORDER BY p.created_at DESC, p.is_best_seller DESC';

      const rows = storeDb.prepare(sql).all(...params);
      return sendJson(res, 200, { products: serializeProducts(storeDb, rows) });
    }

    if (pathname.startsWith('/api/products/') && method === 'GET') {
      const slug = decodeURIComponent(pathname.slice('/api/products/'.length));
      const row = storeDb.prepare("SELECT * FROM products WHERE slug = ? AND product_status = 'ACTIVE'").get(slug);
      if (!row) return sendJson(res, 404, { error: 'Product not found.' });
      const [product] = serializeProducts(storeDb, [row]);
      const reviews = storeDb.prepare(
        "SELECT id, author_name, rating, review_text, verified_purchase, created_at FROM reviews WHERE product_id = ? AND approval_status = 'APPROVED' ORDER BY featured DESC, created_at DESC"
      ).all(row.id);
      return sendJson(res, 200, { product, reviews });
    }

    if (pathname === '/api/reviews/approved' && method === 'GET') {
      const rows = storeDb.prepare(`
        SELECT r.id, r.author_name, r.rating, r.review_text, r.verified_purchase, r.created_at, p.title as product_name, p.slug as product_slug
        FROM reviews r
        LEFT JOIN products p ON p.id = r.product_id
        WHERE r.approval_status = 'APPROVED'
        ORDER BY r.featured DESC, r.created_at DESC
        LIMIT 6
      `).all();
      return sendJson(res, 200, { reviews: rows });
    }

    if (pathname === '/api/reviews' && method === 'POST') {
      const body = await readJsonBody(req).catch(() => null);
      if (!body) return sendJson(res, 400, { error: 'Invalid JSON.' });
      const user = getSessionUser(authDb, req);
      const productId = String(body.productId || '').trim();
      const authorName = String(body.authorName || user?.name || '').trim();
      const rating = Number(body.rating);
      const reviewText = String(body.reviewText || '').trim();
      const orderNumber = String(body.orderNumber || '').trim();
      const phone = normalizePhone(body.phone || user?.phone || '');

      if (!productId || !authorName || !(rating >= 1 && rating <= 5) || reviewText.length < 5) {
        return sendJson(res, 400, { error: 'Product, name, rating (1-5), and review text are required.' });
      }
      const product = storeDb.prepare('SELECT id FROM products WHERE id = ?').get(productId);
      if (!product) return sendJson(res, 404, { error: 'Product not found.' });

      let verifiedPurchase = 0;
      if (orderNumber && phone) {
        const ord = storeDb.prepare('SELECT id, phone FROM orders WHERE order_number = ?').get(orderNumber);
        if (ord && normalizePhone(ord.phone) === phone) verifiedPurchase = 1;
      } else if (user) {
        const hasOrder = storeDb.prepare(
          'SELECT o.id FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.auth_user_id = ? AND oi.product_id = ? LIMIT 1'
        ).get(user.id, productId);
        if (hasOrder) verifiedPurchase = 1;
      }

      if (!user && !verifiedPurchase) {
        return sendJson(res, 401, { error: 'Sign in or provide a valid Order ID & phone number to submit a review.' });
      }

      const id = uid('rev');
      storeDb.prepare(
        "INSERT INTO reviews (id, product_id, auth_user_id, author_name, rating, review_text, verified_purchase, approval_status, featured, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)"
      ).run(id, productId, user?.id || null, authorName.slice(0, 120), Math.round(rating), reviewText.slice(0, 1000), verifiedPurchase, nowIso());
      return sendJson(res, 201, { ok: true, id, approvalStatus: 'PENDING' });
    }

    if (pathname === '/api/uploads/customization' && method === 'POST') {
      const body = await readJsonBody(req).catch(() => null);
      if (!body) return sendJson(res, 400, { error: 'Invalid upload payload.' });
      const saved = storeUploadedMedia(storeDb, 'customization', body.dataBase64, body.filename);
      if (!saved.ok) return sendJson(res, 400, { error: saved.error });
      storeDb.prepare(
        'INSERT INTO customization_uploads (id, file_path, original_name, mime_type, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(saved.id, saved.url, saved.originalName, saved.mime, saved.sizeBytes, nowIso());
      return sendJson(res, 201, {
        ok: true,
        id: saved.id,
        url: saved.url,
        dataUrl: saved.dataUrl,
        originalName: saved.originalName,
        sizeBytes: saved.sizeBytes
      });
    }

    if (pathname === '/api/newsletter' && method === 'POST') {
      const body = await readJsonBody(req).catch(() => null);
      const email = String(body?.email || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return sendJson(res, 400, { error: 'Please enter a valid email address.' });
      }
      storeDb.prepare('INSERT OR IGNORE INTO newsletter_subscribers (id, email, created_at) VALUES (?, ?, ?)').run(uid('sub'), email, nowIso());
      return sendJson(res, 201, { ok: true, message: 'Subscribed to INARA Letters.' });
    }

    if (pathname === '/api/coupons/validate' && method === 'POST') {
      const body = await readJsonBody(req).catch(() => null);
      const code = String(body?.code || '').trim().toUpperCase();
      const subtotal = Number(body?.subtotal || 0);
      if (!code) return sendJson(res, 400, { error: 'Enter a coupon code.' });
      const cpn = storeDb.prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1').get(code);
      if (!cpn) return sendJson(res, 404, { error: 'Coupon code is invalid or inactive.' });
      if (cpn.expires_at && new Date(cpn.expires_at).getTime() < Date.now()) {
        return sendJson(res, 400, { error: 'Coupon code has expired.' });
      }
      if (subtotal < Number(cpn.min_order_bdt || 0)) {
        return sendJson(res, 400, { error: `Minimum order ৳${cpn.min_order_bdt} required for ${cpn.code}.` });
      }
      let discount =
        cpn.discount_type === 'PERCENT'
          ? Math.round((subtotal * Number(cpn.discount_value)) / 100)
          : Number(cpn.discount_value);
      if (cpn.max_discount_bdt !== null && cpn.max_discount_bdt !== undefined) {
        discount = Math.min(discount, Number(cpn.max_discount_bdt));
      }
      discount = Math.max(0, Math.min(subtotal, discount));
      return sendJson(res, 200, { ok: true, code: cpn.code, discountAmount: discount, discountType: cpn.discount_type, discountValue: Number(cpn.discount_value) });
    }

    if (pathname === '/api/orders' && method === 'POST') {
      const idempKey = String(req.headers['idempotency-key'] || '').trim().slice(0, 128) || null;
      if (idempKey) {
        const existing = storeDb.prepare('SELECT * FROM orders WHERE idempotency_key = ?').get(idempKey);
        if (existing) {
          return sendJson(res, 200, {
            ok: true,
            idempotentReplay: true,
            orderId: existing.id,
            orderNumber: existing.order_number,
            totalAmount: Number(existing.total_amount_bdt),
            deliveryCharge: Number(existing.delivery_charge_bdt),
            discountAmount: Number(existing.discount_amount_bdt),
            advancePayable: Number(existing.advance_payable_bdt),
            remainingPayable: Number(existing.remaining_payable_bdt),
            purchaseEventId: existing.purchase_event_id
          });
        }
      }

      const body = await readJsonBody(req).catch(() => null);
      if (!body || !Array.isArray(body.items) || body.items.length === 0) {
        return sendJson(res, 400, { error: 'Order items are required.' });
      }
      const customerName = String(body.customerName || '').trim();
      const phone = String(body.phone || '').trim();
      const email = String(body.email || '').trim() || null;
      const district = String(body.district || 'Dhaka').trim();
      const cityArea = String(body.cityArea || '').trim() || null;
      const deliveryAddress = String(body.deliveryAddress || '').trim();
      const orderNotes = String(body.orderNotes || '').trim() || null;
      const paymentMethod = ['COD', 'BKASH', 'NAGAD', 'SSLCOMMERZ'].includes(body.paymentMethod) ? body.paymentMethod : 'COD';
      const transactionId = String(body.transactionId || '').trim() || null;
      const couponCode = String(body.couponCode || '').trim().toUpperCase() || null;

      if (customerName.length < 2 || normalizePhone(phone).length < 8 || deliveryAddress.length < 5) {
        return sendJson(res, 400, { error: 'Please provide valid name, phone number, and delivery address.' });
      }

      const settings = getSettingsMap(storeDb);
      const deliveryCfg = settings.delivery_charges || { dhakaBdt: 70, outsideDhakaBdt: 130, freeOverBdt: 5000 };
      const advanceCfg = settings.advance_payment_rule || { enabled: true, amountBdt: 200, applyToCustomizableOnly: true };

      const sessionUser = getSessionUser(authDb, req);
      let subtotal = 0;
      let hasCustom = false;
      const prepared = [];

      for (const item of body.items) {
        const qty = Math.max(1, Math.min(20, Math.floor(Number(item.quantity || 1))));
        const prod = storeDb.prepare("SELECT * FROM products WHERE id = ? AND product_status = 'ACTIVE'").get(String(item.productId || ''));
        if (!prod) return sendJson(res, 400, { error: 'One or more products are unavailable.' });
        const sizeRow = storeDb.prepare('SELECT * FROM product_sizes WHERE product_id = ? AND us_size = ?').get(prod.id, String(item.usSize || ''));
        if (!prod.allow_backorder) {
          if (sizeRow && Number(sizeRow.stock_qty) < qty) {
            return sendJson(res, 409, { error: `Insufficient stock for ${prod.title} (Size ${item.usSize}). Available: ${sizeRow.stock_qty}.` });
          }
          if (!sizeRow && Number(prod.total_stock) < qty) {
            return sendJson(res, 409, { error: `Insufficient stock for ${prod.title}.` });
          }
        }
        let variant = null;
        if (item.variantName) {
          variant = storeDb.prepare('SELECT * FROM product_variants WHERE product_id = ? AND name = ? AND is_active = 1').get(prod.id, String(item.variantName));
        }
        const img = storeDb.prepare('SELECT url FROM product_images WHERE product_id = ? ORDER BY sort_order ASC LIMIT 1').get(prod.id);
        const unitPrice = Number(prod.price_bdt) + Number(variant?.price_delta_bdt || 0);
        const lineTotal = unitPrice * qty;
        subtotal += lineTotal;
        if (prod.is_customizable) hasCustom = true;
        prepared.push({
          prod,
          sizeRow,
          variant,
          imgUrl: img?.url || '/images/catalog/minimalist-rings.svg',
          qty,
          usSize: String(item.usSize || sizeRow?.us_size || 'Adjustable'),
          diameterMm: sizeRow?.diameter_mm ?? (item.diameterMm ? Number(item.diameterMm) : null),
          unitPrice,
          lineTotal,
          customization: item.customization && typeof item.customization === 'object' ? JSON.stringify(item.customization) : null
        });
      }

      let discountAmount = 0;
      let appliedCoupon = null;
      if (couponCode) {
        const cpn = storeDb.prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1').get(couponCode);
        if (cpn && subtotal >= Number(cpn.min_order_bdt || 0)) {
          discountAmount =
            cpn.discount_type === 'PERCENT'
              ? Math.round((subtotal * Number(cpn.discount_value)) / 100)
              : Number(cpn.discount_value);
          if (cpn.max_discount_bdt !== null && cpn.max_discount_bdt !== undefined) {
            discountAmount = Math.min(discountAmount, Number(cpn.max_discount_bdt));
          }
          discountAmount = Math.max(0, Math.min(subtotal, discountAmount));
          appliedCoupon = cpn.code;
        }
      }

      const afterDiscount = Math.max(0, subtotal - discountAmount);
      const deliveryCharge =
        afterDiscount >= Number(deliveryCfg.freeOverBdt ?? 5000)
          ? 0
          : district === 'Dhaka'
            ? Number(deliveryCfg.dhakaBdt ?? 70)
            : Number(deliveryCfg.outsideDhakaBdt ?? 130);
      const totalAmount = afterDiscount + deliveryCharge;
      const advancePayable =
        advanceCfg.enabled && (!advanceCfg.applyToCustomizableOnly || hasCustom)
          ? Math.min(totalAmount, Number(advanceCfg.amountBdt ?? 200))
          : 0;
      const remainingPayable = Math.max(0, totalAmount - advancePayable);

      const orderId = uid('ord');
      const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
      const orderNumber = `INR-${datePart}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const purchaseEventId = `ORDER_${orderNumber}_PURCHASE`;
      const paymentStatus = paymentMethod === 'COD' ? 'UNPAID' : 'PENDING_VERIFICATION';
      const ts = nowIso();

      storeDb.exec('BEGIN');
      try {
        storeDb.prepare(`
          INSERT INTO orders (
            id, order_number, idempotency_key, auth_user_id, customer_name, phone, email,
            district, city_area, delivery_address, order_notes, coupon_code,
            subtotal_bdt, delivery_charge_bdt, discount_amount_bdt, total_amount_bdt,
            advance_payable_bdt, remaining_payable_bdt, payment_method, payment_status,
            order_status, purchase_event_id, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Order Received', ?, ?, ?)
        `).run(
          orderId, orderNumber, idempKey, sessionUser?.id || null, customerName, phone, email,
          district, cityArea, deliveryAddress, orderNotes, appliedCoupon,
          subtotal, deliveryCharge, discountAmount, totalAmount,
          advancePayable, remainingPayable, paymentMethod, paymentStatus,
          purchaseEventId, ts, ts
        );

        for (const item of prepared) {
          storeDb.prepare(`
            INSERT INTO order_items (
              id, order_id, product_id, variant_id, variant_name, product_name_snapshot,
              product_slug_snapshot, image_path_snapshot, quantity, selected_ring_size,
              selected_diameter_mm, unit_price_bdt, line_total_bdt, customization_data
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(
            uid('oi'), orderId, item.prod.id, item.variant?.id || null, item.variant?.name || null,
            item.prod.title, item.prod.slug, item.imgUrl, item.qty, item.usSize,
            item.diameterMm, item.unitPrice, item.lineTotal, item.customization
          );

          if (item.sizeRow) {
            storeDb.prepare('UPDATE product_sizes SET stock_qty = MAX(0, stock_qty - ?) WHERE id = ?').run(item.qty, item.sizeRow.id);
          }
          storeDb.prepare('UPDATE products SET total_stock = MAX(0, total_stock - ?), updated_at = ? WHERE id = ?').run(item.qty, ts, item.prod.id);
          storeDb.prepare(
            'INSERT INTO inventory_movements (product_id, size_label, change_qty, reason, reference_id, created_at) VALUES (?, ?, ?, ?, ?, ?)'
          ).run(item.prod.id, item.usSize, -item.qty, 'ORDER_DEDUCTION', orderNumber, ts);
        }

        storeDb.prepare(
          'INSERT INTO order_status_history (order_id, previous_status, new_status, note, changed_by_auth_user_id, created_at) VALUES (?, NULL, ?, ?, ?, ?)'
        ).run(orderId, 'Order Received', `Order created (${paymentMethod})`, sessionUser?.id || null, ts);

        storeDb.prepare(
          'INSERT INTO payments (id, order_id, payment_method, transaction_id, amount_bdt, payment_status, verified_server_side, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)'
        ).run(uid('pay'), orderId, paymentMethod, transactionId, totalAmount, paymentStatus, ts, ts);

        const mkt = getMarketingRow(storeDb);
        const shouldFirePurchase = Boolean(mkt?.track_purchase) && paymentMethod === 'COD' && mkt?.cod_purchase_trigger === 'ORDER_CREATED';
        if (shouldFirePurchase) {
          logMetaEvent(storeDb, 'Purchase', purchaseEventId, orderNumber, 'SERVER_CAPI_SIMULATED', 'RECORDED', { value: totalAmount, currency: 'BDT', paymentMethod });
        }

        storeDb.exec('COMMIT');

        return sendJson(res, 201, {
          ok: true,
          orderId,
          orderNumber,
          totalAmount,
          deliveryCharge,
          discountAmount,
          advancePayable,
          remainingPayable,
          purchaseEventId,
          shouldFireBrowserPurchase: shouldFirePurchase
        });
      } catch (err) {
        storeDb.exec('ROLLBACK');
        throw err;
      }
    }

    if (pathname === '/api/orders/track' && method === 'GET') {
      const orderNumber = String(url.searchParams.get('orderNumber') || '').trim().toUpperCase();
      const phone = normalizePhone(url.searchParams.get('phone') || '');
      if (!orderNumber || phone.length < 6) {
        return sendJson(res, 400, { error: 'Order number and phone number are required.' });
      }
      const order = storeDb.prepare('SELECT * FROM orders WHERE UPPER(order_number) = ?').get(orderNumber);
      if (!order || normalizePhone(order.phone) !== phone) {
        return sendJson(res, 404, { error: 'No matching order found for that Order ID and phone number.' });
      }
      const items = storeDb.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
      const history = storeDb.prepare('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id ASC').all(order.id);
      const payment = storeDb.prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC LIMIT 1').get(order.id);
      return sendJson(res, 200, { order, items, history, payment, stages: ORDER_STAGES });
    }

    if (pathname === '/api/tracking/event' && method === 'POST') {
      const body = await readJsonBody(req).catch(() => null);
      const eventName = String(body?.eventName || '').trim();
      const eventId = String(body?.eventId || uid('evt')).trim();
      const orderNumber = body?.orderNumber ? String(body.orderNumber) : null;
      if (!eventName) return sendJson(res, 400, { error: 'eventName required.' });
      const existing = storeDb.prepare('SELECT id FROM meta_event_logs WHERE event_id = ?').get(eventId);
      if (existing) {
        return sendJson(res, 200, { ok: true, deduplicated: true, eventId });
      }
      logMetaEvent(storeDb, eventName, eventId, orderNumber, 'BROWSER_AND_SERVER', 'RECORDED', body?.customData || {});
      return sendJson(res, 201, { ok: true, deduplicated: false, eventId });
    }

    // --- AUTH ---
    if (pathname === '/api/auth/register' && method === 'POST') {
      const body = await readJsonBody(req).catch(() => null);
      const name = String(body?.name || '').trim();
      const email = String(body?.email || '').trim().toLowerCase() || null;
      const phone = String(body?.phone || '').trim() || null;
      const password = String(body?.password || '');
      if (name.length < 2 || (!email && !phone) || password.length < 6) {
        return sendJson(res, 400, { error: 'Name, email or phone, and password (6+ chars) are required.' });
      }
      if (email && authDb.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
        return sendJson(res, 409, { error: 'An account with this email already exists.' });
      }
      if (phone && authDb.prepare('SELECT id FROM users WHERE phone = ?').get(phone)) {
        return sendJson(res, 409, { error: 'An account with this phone already exists.' });
      }
      const userId = uid('usr');
      const ts = nowIso();
      authDb.prepare(
        'INSERT INTO users (id, name, email, phone, password_hash, account_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).run(userId, name, email, phone, hashPassword(password), 'ACTIVE', ts);
      const custRole = authDb.prepare('SELECT id FROM roles WHERE role_name = ?').get('Customer');
      if (custRole) authDb.prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)').run(userId, custRole.id);

      const rawToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
      authDb.prepare(
        'INSERT INTO login_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(uid('ses'), userId, sha256Hex(rawToken), expiresAt, ts);
      writeSecurityLog(authDb, userId, 'REGISTER_SUCCESS', req);

      return sendJson(
        res,
        201,
        { ok: true, user: { id: userId, name, email, phone, roles: ['Customer'] } },
        { 'Set-Cookie': `${SESSION_COOKIE}=${rawToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}` }
      );
    }

    if (pathname === '/api/auth/login' && method === 'POST') {
      const body = await readJsonBody(req).catch(() => null);
      const identifier = String(body?.identifier || '').trim();
      const password = String(body?.password || '');
      if (!identifier || !password) return sendJson(res, 400, { error: 'Identifier and password are required.' });

      const cutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      const recentFails = authDb.prepare(
        "SELECT COUNT(*) as n FROM login_attempts WHERE identifier = ? AND status = 'FAILED' AND attempted_at >= ?"
      ).get(identifier.toLowerCase(), cutoff).n;
      if (recentFails >= 5) {
        return sendJson(res, 429, { error: 'Too many failed attempts. Please try again in 15 minutes.' });
      }

      const user = authDb.prepare('SELECT * FROM users WHERE LOWER(email) = ? OR phone = ?').get(identifier.toLowerCase(), identifier);
      const ip = getClientIp(req);
      if (!user || !verifyPassword(password, user.password_hash)) {
        authDb.prepare('INSERT INTO login_attempts (identifier, ip_address, status, attempted_at) VALUES (?, ?, ?, ?)').run(
          identifier.toLowerCase(), ip, 'FAILED', nowIso()
        );
        writeSecurityLog(authDb, user?.id || null, 'LOGIN_FAILED', req, identifier);
        return sendJson(res, 401, { error: 'Invalid credentials.' });
      }
      if (user.account_status !== 'ACTIVE') {
        return sendJson(res, 403, { error: 'Account is deactivated.' });
      }

      const ts = nowIso();
      authDb.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(ts, user.id);
      authDb.prepare('INSERT INTO login_attempts (identifier, ip_address, status, attempted_at) VALUES (?, ?, ?, ?)').run(
        identifier.toLowerCase(), ip, 'SUCCESS', ts
      );
      const rawToken = crypto.randomBytes(32).toString('hex');
      const expiresAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
      authDb.prepare(
        'INSERT INTO login_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(uid('ses'), user.id, sha256Hex(rawToken), expiresAt, ts);

      const roles = authDb.prepare(
        'SELECT r.role_name FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ?'
      ).all(user.id).map((r) => r.role_name);
      writeSecurityLog(authDb, user.id, 'LOGIN_SUCCESS', req);

      return sendJson(
        res,
        200,
        { ok: true, user: { id: user.id, name: user.name, email: user.email, phone: user.phone, roles } },
        { 'Set-Cookie': `${SESSION_COOKIE}=${rawToken}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${7 * 24 * 3600}` }
      );
    }

    if (pathname === '/api/auth/logout' && method === 'POST') {
      const user = getSessionUser(authDb, req);
      if (user) {
        authDb.prepare('UPDATE login_sessions SET revoked_at = ? WHERE id = ?').run(nowIso(), user.sessionId);
        writeSecurityLog(authDb, user.id, 'LOGOUT', req);
      }
      return sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0` }
      );
    }

    if (pathname === '/api/auth/me' && method === 'GET') {
      const user = getSessionUser(authDb, req);
      return sendJson(res, 200, {
        user: user ? { id: user.id, name: user.name, email: user.email, phone: user.phone, roles: user.roles } : null
      });
    }

    if (pathname === '/api/account/orders' && method === 'GET') {
      const user = getSessionUser(authDb, req);
      if (!user) return sendJson(res, 401, { error: 'Authentication required.' });
      const normPhone = normalizePhone(user.phone || '');
      const allOrders = storeDb.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
      const matched = allOrders.filter((o) => o.auth_user_id === user.id || (normPhone && normalizePhone(o.phone) === normPhone));
      const withItems = matched.map((o) => ({
        ...o,
        items: storeDb.prepare('SELECT * FROM order_items WHERE order_id = ?').all(o.id)
      }));
      return sendJson(res, 200, { orders: withItems });
    }

    // --- ADMIN ROUTES ---
    if (pathname.startsWith('/api/admin')) {
      const user = getSessionUser(authDb, req);
      if (!user) return sendJson(res, 401, { error: 'Admin sign-in required.' });
      if (!isAdminUser(user)) return sendJson(res, 403, { error: 'Admin permission required.' });

      if (pathname === '/api/admin/overview' && method === 'GET') {
        const orders = storeDb.prepare('SELECT * FROM orders ORDER BY created_at DESC').all();
        const nonCancelled = orders.filter((o) => o.order_status !== 'Cancelled');
        const totalRevenue = nonCancelled.reduce((s, o) => s + Number(o.total_amount_bdt || 0), 0);
        const pendingOrders = orders.filter((o) => !['Delivered', 'Cancelled'].includes(o.order_status)).length;
        const activeProducts = storeDb.prepare("SELECT COUNT(*) as n FROM products WHERE product_status = 'ACTIVE'").get().n;
        const lowStockSizes = storeDb.prepare(`
          SELECT ps.*, p.title as product_title, p.low_stock_threshold
          FROM product_sizes ps
          JOIN products p ON p.id = ps.product_id
          WHERE p.product_status = 'ACTIVE' AND ps.stock_qty <= p.low_stock_threshold
          ORDER BY ps.stock_qty ASC
          LIMIT 12
        `).all();
        const newsletterCount = storeDb.prepare('SELECT COUNT(*) as n FROM newsletter_subscribers').get().n;
        const customerUsersCount = authDb.prepare('SELECT COUNT(*) as n FROM users').get().n;
        const uniquePhones = new Set(orders.map((o) => normalizePhone(o.phone)).filter(Boolean));

        const series = [];
        for (let i = 6; i >= 0; i--) {
          const d = new Date(Date.now() - i * 86400000);
          const dayKey = d.toISOString().slice(0, 10);
          const dayOrders = nonCancelled.filter((o) => String(o.created_at).startsWith(dayKey));
          series.push({
            date: dayKey,
            label: dayKey.slice(5),
            orders: dayOrders.length,
            revenue: dayOrders.reduce((s, o) => s + Number(o.total_amount_bdt || 0), 0)
          });
        }

        return sendJson(res, 200, {
          kpis: {
            totalRevenue,
            totalOrders: orders.length,
            pendingOrders,
            activeProducts,
            lowStockCount: lowStockSizes.length,
            customersCount: Math.max(uniquePhones.size, customerUsersCount),
            newsletterCount
          },
          series,
          recentOrders: orders.slice(0, 8),
          lowStock: lowStockSizes
        });
      }

      if (pathname === '/api/admin/orders' && method === 'GET') {
        const status = url.searchParams.get('status') || '';
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        let sql = 'SELECT * FROM orders WHERE 1=1';
        const params = [];
        if (status) {
          sql += ' AND order_status = ?';
          params.push(status);
        }
        if (q) {
          sql += ' AND (LOWER(order_number) LIKE ? OR LOWER(customer_name) LIKE ? OR phone LIKE ?)';
          params.push(`%${q}%`, `%${q}%`, `%${q}%`);
        }
        sql += ' ORDER BY created_at DESC';
        const orders = storeDb.prepare(sql).all(...params);
        return sendJson(res, 200, { orders, stages: ORDER_STAGES });
      }

      if (pathname.match(/^\/api\/admin\/orders\/[^/]+$/) && method === 'GET') {
        const id = pathname.split('/').pop();
        const order = storeDb.prepare('SELECT * FROM orders WHERE id = ?').get(id);
        if (!order) return sendJson(res, 404, { error: 'Order not found.' });
        const items = storeDb.prepare('SELECT * FROM order_items WHERE order_id = ?').all(order.id);
        const history = storeDb.prepare('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id ASC').all(order.id);
        const payments = storeDb.prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC').all(order.id);
        return sendJson(res, 200, { order, items, history, payments, stages: ORDER_STAGES });
      }

      if (pathname.match(/^\/api\/admin\/orders\/[^/]+$/) && method === 'PATCH') {
        const id = pathname.split('/').pop();
        const body = await readJsonBody(req).catch(() => null);
        const order = storeDb.prepare('SELECT * FROM orders WHERE id = ?').get(id);
        if (!order) return sendJson(res, 404, { error: 'Order not found.' });

        const newStatus = body?.orderStatus && ORDER_STAGES.includes(body.orderStatus) ? body.orderStatus : order.order_status;
        const internalNotes = body?.internalNotes !== undefined ? String(body.internalNotes) : order.internal_notes;
        const note = String(body?.note || '').trim();
        const ts = nowIso();

        storeDb.prepare('UPDATE orders SET order_status = ?, internal_notes = ?, updated_at = ? WHERE id = ?').run(
          newStatus, internalNotes, ts, id
        );
        if (newStatus !== order.order_status || note) {
          storeDb.prepare(
            'INSERT INTO order_status_history (order_id, previous_status, new_status, note, changed_by_auth_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)'
          ).run(id, order.order_status, newStatus, note || `Status updated to ${newStatus}`, user.id, ts);
        }
        return sendJson(res, 200, { ok: true });
      }

      if (pathname.match(/^\/api\/admin\/orders\/[^/]+\/verify-payment$/) && method === 'POST') {
        const parts = pathname.split('/');
        const id = parts[parts.length - 2];
        const body = await readJsonBody(req).catch(() => null);
        const paymentStatus = ['PAID', 'PARTIAL_PAID', 'FAILED', 'REFUNDED'].includes(body?.paymentStatus)
          ? body.paymentStatus
          : null;
        if (!paymentStatus) return sendJson(res, 400, { error: 'Invalid paymentStatus.' });
        const order = storeDb.prepare('SELECT * FROM orders WHERE id = ?').get(id);
        if (!order) return sendJson(res, 404, { error: 'Order not found.' });

        const verified = paymentStatus === 'PAID' ? 1 : 0;
        const newOrderStatus = verified && order.order_status === 'Order Received' ? 'Confirmed' : order.order_status;
        const txId = String(body?.transactionId || '').trim() || null;
        const ts = nowIso();

        storeDb.prepare('UPDATE orders SET payment_status = ?, order_status = ?, updated_at = ? WHERE id = ?').run(
          paymentStatus, newOrderStatus, ts, id
        );
        const pay = storeDb.prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC LIMIT 1').get(id);
        if (pay) {
          storeDb.prepare('UPDATE payments SET payment_status = ?, verified_server_side = ?, transaction_id = COALESCE(?, transaction_id), updated_at = ? WHERE id = ?').run(
            paymentStatus, verified, txId, ts, pay.id
          );
        }
        storeDb.prepare(
          'INSERT INTO order_status_history (order_id, previous_status, new_status, note, changed_by_auth_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        ).run(id, order.order_status, newOrderStatus, `Payment verified server-side as ${paymentStatus}${txId ? ` (${txId})` : ''}`, user.id, ts);

        writeSecurityLog(authDb, user.id, `PAYMENT_VERIFIED_${paymentStatus}_${order.order_number}`, req);

        if (verified) {
          const eventId = order.purchase_event_id || `ORDER_${order.order_number}_PURCHASE`;
          const already = storeDb.prepare('SELECT id FROM meta_event_logs WHERE event_id = ?').get(eventId);
          if (!already) {
            logMetaEvent(storeDb, 'Purchase', eventId, order.order_number, 'SERVER_CAPI_SIMULATED', 'RECORDED', {
              value: Number(order.total_amount_bdt),
              currency: 'BDT',
              verified: true
            });
          }
        }
        return sendJson(res, 200, { ok: true, paymentStatus, verifiedServerSide: Boolean(verified), orderStatus: newOrderStatus });
      }

      if (pathname === '/api/admin/products' && method === 'GET') {
        const rows = storeDb.prepare('SELECT * FROM products ORDER BY created_at DESC').all();
        return sendJson(res, 200, { products: serializeProducts(storeDb, rows) });
      }

      if (pathname === '/api/admin/products' && method === 'POST') {
        const body = await readJsonBody(req).catch(() => null);
        if (!body || !body.title || !body.categoryId) {
          return sendJson(res, 400, { error: 'Title and categoryId are required.' });
        }
        const id = uid('prd');
        let slug = slugify(body.slug || body.title);
        if (storeDb.prepare('SELECT id FROM products WHERE slug = ?').get(slug)) slug = `${slug}-${Date.now().toString().slice(-4)}`;
        const ts = nowIso();
        const sizes = Array.isArray(body.sizes) && body.sizes.length ? body.sizes : [
          { usSize: '6', diameterMm: 16.51, stockQty: 10 },
          { usSize: '7', diameterMm: 17.35, stockQty: 12 },
          { usSize: '8', diameterMm: 18.19, stockQty: 10 },
          { usSize: '9', diameterMm: 18.89, stockQty: 10 }
        ];
        const totalStock = sizes.reduce((a, b) => a + Number(b.stockQty || 0), 0);

        storeDb.prepare(`
          INSERT INTO products (
            id, title, slug, subtitle, description, material, delivery_info, price_bdt, previous_price_bdt,
            discount_percent, is_customizable, allow_engraved_name, allow_special_date, allow_short_message,
            allow_fingerprint, allow_reference_image, allow_additional_notes, allow_backorder, low_stock_threshold,
            product_status, is_best_seller, is_new_arrival, category_id, total_stock, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id, String(body.title).trim(), slug, body.subtitle || null, String(body.description || 'Crafted by INARA.'),
          String(body.material || '925 Sterling Silver'), String(body.deliveryInfo || 'Delivered within 2-5 business days across Bangladesh'),
          Number(body.priceBdt || 1500), body.previousPriceBdt ? Number(body.previousPriceBdt) : null,
          body.discountPercent ? Number(body.discountPercent) : null,
          body.isCustomizable ? 1 : 0, body.allowEngravedName ? 1 : 0, body.allowSpecialDate ? 1 : 0,
          body.allowShortMessage ? 1 : 0, body.allowFingerprint ? 1 : 0, body.allowReferenceImage ? 1 : 0,
          body.allowAdditionalNotes !== false ? 1 : 0, body.allowBackorder ? 1 : 0, Number(body.lowStockThreshold || 5),
          body.productStatus || 'ACTIVE', body.isBestSeller ? 1 : 0, body.isNewArrival !== false ? 1 : 0,
          body.categoryId, totalStock, ts, ts
        );

        const imgUrl = body.imageUrl || '/images/catalog/minimalist-rings.svg';
        storeDb.prepare('INSERT INTO product_images (id, product_id, url, alt_text, sort_order) VALUES (?, ?, ?, ?, 1)').run(
          uid('img'), id, imgUrl, String(body.title)
        );
        sizes.forEach((s, idx) => {
          storeDb.prepare('INSERT INTO product_sizes (id, product_id, us_size, diameter_mm, stock_qty, sort_order) VALUES (?, ?, ?, ?, ?, ?)').run(
            uid('sz'), id, String(s.usSize), s.diameterMm ?? null, Number(s.stockQty || 0), idx + 1
          );
        });
        const variants = Array.isArray(body.variants) && body.variants.length ? body.variants : [
          { name: 'Polished Silver', sku: `INR-${Date.now().toString().slice(-4)}`, priceDeltaBdt: 0, stockQty: totalStock }
        ];
        for (const v of variants) {
          storeDb.prepare('INSERT INTO product_variants (id, product_id, name, sku, price_delta_bdt, stock_qty, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)').run(
            uid('var'), id, String(v.name), String(v.sku || 'INR-SKU'), Number(v.priceDeltaBdt || 0), Number(v.stockQty || 10)
          );
        }

        const createdRow = storeDb.prepare('SELECT * FROM products WHERE id = ?').get(id);
        const [product] = serializeProducts(storeDb, [createdRow]);
        return sendJson(res, 201, { ok: true, id, slug, product });
      }

      if (pathname.match(/^\/api\/admin\/products\/[^/]+$/) && method === 'PUT') {
        const id = pathname.split('/').pop();
        const existing = storeDb.prepare('SELECT * FROM products WHERE id = ?').get(id);
        if (!existing) return sendJson(res, 404, { error: 'Product not found.' });
        const body = await readJsonBody(req).catch(() => null);
        if (!body) return sendJson(res, 400, { error: 'Invalid JSON.' });
        const ts = nowIso();
        storeDb.prepare(`
          UPDATE products SET
            title = ?, subtitle = ?, description = ?, material = ?, price_bdt = ?, previous_price_bdt = ?,
            discount_percent = ?, is_customizable = ?, allow_engraved_name = ?, allow_special_date = ?,
            allow_short_message = ?, allow_fingerprint = ?, allow_reference_image = ?, allow_backorder = ?,
            product_status = ?, is_best_seller = ?, is_new_arrival = ?, category_id = ?, updated_at = ?
          WHERE id = ?
        `).run(
          String(body.title ?? existing.title),
          body.subtitle !== undefined ? body.subtitle : existing.subtitle,
          String(body.description ?? existing.description),
          String(body.material ?? existing.material),
          Number(body.priceBdt ?? existing.price_bdt),
          body.previousPriceBdt !== undefined ? (body.previousPriceBdt ? Number(body.previousPriceBdt) : null) : existing.previous_price_bdt,
          body.discountPercent !== undefined ? (body.discountPercent ? Number(body.discountPercent) : null) : existing.discount_percent,
          body.isCustomizable !== undefined ? (body.isCustomizable ? 1 : 0) : existing.is_customizable,
          body.allowEngravedName !== undefined ? (body.allowEngravedName ? 1 : 0) : existing.allow_engraved_name,
          body.allowSpecialDate !== undefined ? (body.allowSpecialDate ? 1 : 0) : existing.allow_special_date,
          body.allowShortMessage !== undefined ? (body.allowShortMessage ? 1 : 0) : existing.allow_short_message,
          body.allowFingerprint !== undefined ? (body.allowFingerprint ? 1 : 0) : existing.allow_fingerprint,
          body.allowReferenceImage !== undefined ? (body.allowReferenceImage ? 1 : 0) : existing.allow_reference_image,
          body.allowBackorder !== undefined ? (body.allowBackorder ? 1 : 0) : existing.allow_backorder,
          String(body.productStatus ?? existing.product_status),
          body.isBestSeller !== undefined ? (body.isBestSeller ? 1 : 0) : existing.is_best_seller,
          body.isNewArrival !== undefined ? (body.isNewArrival ? 1 : 0) : existing.is_new_arrival,
          String(body.categoryId ?? existing.category_id),
          ts,
          id
        );
        if (body.imageUrl) {
          const firstImg = storeDb.prepare('SELECT id FROM product_images WHERE product_id = ? ORDER BY sort_order ASC LIMIT 1').get(id);
          if (firstImg) storeDb.prepare('UPDATE product_images SET url = ? WHERE id = ?').run(String(body.imageUrl), firstImg.id);
          else storeDb.prepare('INSERT INTO product_images (id, product_id, url, alt_text, sort_order) VALUES (?, ?, ?, ?, 1)').run(uid('img'), id, String(body.imageUrl), String(body.title ?? existing.title));
        }
        const updatedRow = storeDb.prepare('SELECT * FROM products WHERE id = ?').get(id);
        const [product] = serializeProducts(storeDb, [updatedRow]);
        return sendJson(res, 200, { ok: true, product });
      }

      if (pathname.match(/^\/api\/admin\/products\/[^/]+\/duplicate$/) && method === 'POST') {
        const parts = pathname.split('/');
        const id = parts[parts.length - 2];
        const src = storeDb.prepare('SELECT * FROM products WHERE id = ?').get(id);
        if (!src) return sendJson(res, 404, { error: 'Product not found.' });
        const newId = uid('prd');
        const newSlug = `${src.slug}-copy-${Date.now().toString().slice(-4)}`;
        const ts = nowIso();
        storeDb.prepare(`
          INSERT INTO products (
            id, title, slug, subtitle, description, material, delivery_info, price_bdt, previous_price_bdt,
            discount_percent, is_customizable, allow_engraved_name, allow_special_date, allow_short_message,
            allow_fingerprint, allow_reference_image, allow_additional_notes, allow_backorder, low_stock_threshold,
            product_status, is_best_seller, is_new_arrival, category_id, total_stock, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?)
        `).run(
          newId, `${src.title} (Copy)`, newSlug, src.subtitle, src.description, src.material, src.delivery_info,
          src.price_bdt, src.previous_price_bdt, src.discount_percent, src.is_customizable, src.allow_engraved_name,
          src.allow_special_date, src.allow_short_message, src.allow_fingerprint, src.allow_reference_image,
          src.allow_additional_notes, src.allow_backorder, src.low_stock_threshold, src.is_best_seller,
          src.is_new_arrival, src.category_id, src.total_stock, ts, ts
        );
        for (const img of storeDb.prepare('SELECT * FROM product_images WHERE product_id = ?').all(id)) {
          storeDb.prepare('INSERT INTO product_images (id, product_id, url, alt_text, sort_order) VALUES (?, ?, ?, ?, ?)').run(uid('img'), newId, img.url, img.alt_text, img.sort_order);
        }
        for (const sz of storeDb.prepare('SELECT * FROM product_sizes WHERE product_id = ?').all(id)) {
          storeDb.prepare('INSERT INTO product_sizes (id, product_id, us_size, diameter_mm, stock_qty, sort_order) VALUES (?, ?, ?, ?, ?, ?)').run(uid('sz'), newId, sz.us_size, sz.diameter_mm, sz.stock_qty, sz.sort_order);
        }
        for (const v of storeDb.prepare('SELECT * FROM product_variants WHERE product_id = ?').all(id)) {
          storeDb.prepare('INSERT INTO product_variants (id, product_id, name, sku, price_delta_bdt, stock_qty, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)').run(uid('var'), newId, v.name, `${v.sku}-CP`, v.price_delta_bdt, v.stock_qty, v.is_active);
        }
        return sendJson(res, 201, { ok: true, id: newId });
      }

      if (pathname.match(/^\/api\/admin\/products\/[^/]+$/) && method === 'DELETE') {
        const id = pathname.split('/').pop();
        storeDb.prepare("UPDATE products SET product_status = 'ARCHIVED', updated_at = ? WHERE id = ?").run(nowIso(), id);
        return sendJson(res, 200, { ok: true });
      }

      if ((pathname === '/api/admin/uploads/product' || pathname === '/api/admin/uploads/banner') && method === 'POST') {
        const body = await readJsonBody(req).catch(() => null);
        if (!body) return sendJson(res, 400, { error: 'Invalid upload payload.' });
        const kind = pathname.endsWith('/banner') ? 'banner' : 'product';
        const saved = storeUploadedMedia(storeDb, kind, body.dataBase64, body.filename);
        if (!saved.ok) return sendJson(res, 400, { error: saved.error });
        return sendJson(res, 201, {
          ok: true,
          id: saved.id,
          url: saved.url,
          dataUrl: saved.dataUrl,
          originalName: saved.originalName,
          sizeBytes: saved.sizeBytes
        });
      }

      if (pathname === '/api/admin/inventory' && method === 'GET') {
        const sizes = storeDb.prepare(`
          SELECT ps.*, p.title as product_title, p.slug as product_slug, p.allow_backorder, p.low_stock_threshold
          FROM product_sizes ps
          JOIN products p ON p.id = ps.product_id
          WHERE p.product_status != 'ARCHIVED'
          ORDER BY ps.stock_qty ASC, p.title ASC
        `).all();
        const movements = storeDb.prepare(`
          SELECT m.*, p.title as product_title
          FROM inventory_movements m
          LEFT JOIN products p ON p.id = m.product_id
          ORDER BY m.id DESC
          LIMIT 30
        `).all();
        return sendJson(res, 200, { sizes, movements });
      }

      if (pathname === '/api/admin/inventory/adjust' && method === 'POST') {
        const body = await readJsonBody(req).catch(() => null);
        const sizeId = String(body?.sizeId || '');
        const changeQty = Math.trunc(Number(body?.changeQty || 0));
        const reason = String(body?.reason || 'MANUAL_ADJUSTMENT').slice(0, 120);
        if (!sizeId || changeQty === 0) return sendJson(res, 400, { error: 'sizeId and non-zero changeQty required.' });
        const sz = storeDb.prepare('SELECT * FROM product_sizes WHERE id = ?').get(sizeId);
        if (!sz) return sendJson(res, 404, { error: 'Size record not found.' });
        const newQty = Math.max(0, Number(sz.stock_qty) + changeQty);
        const delta = newQty - Number(sz.stock_qty);
        const ts = nowIso();
        storeDb.prepare('UPDATE product_sizes SET stock_qty = ? WHERE id = ?').run(newQty, sizeId);
        const total = storeDb.prepare('SELECT SUM(stock_qty) as n FROM product_sizes WHERE product_id = ?').get(sz.product_id).n || 0;
        storeDb.prepare('UPDATE products SET total_stock = ?, updated_at = ? WHERE id = ?').run(total, ts, sz.product_id);
        storeDb.prepare('INSERT INTO inventory_movements (product_id, size_label, change_qty, reason, reference_id, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
          sz.product_id, sz.us_size, delta, reason, user.id, ts
        );
        return sendJson(res, 200, { ok: true, newQty, totalStock: total });
      }

      if (pathname === '/api/admin/categories' && method === 'GET') {
        const categories = storeDb.prepare('SELECT * FROM categories ORDER BY sort_order ASC').all();
        return sendJson(res, 200, { categories });
      }

      if (pathname === '/api/admin/categories' && method === 'POST') {
        const body = await readJsonBody(req).catch(() => null);
        const name = String(body?.name || '').trim();
        if (!name) return sendJson(res, 400, { error: 'Category name required.' });
        const id = uid('cat');
        const slug = slugify(body?.slug || name);
        storeDb.prepare('INSERT INTO categories (id, name, slug, description, image_url, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)').run(
          id, name, slug, String(body?.description || ''), String(body?.imageUrl || '/images/catalog/minimalist-rings.svg'), Number(body?.sortOrder || 9)
        );
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname.match(/^\/api\/admin\/categories\/[^/]+$/) && method === 'DELETE') {
        const id = pathname.split('/').pop();
        storeDb.prepare('UPDATE categories SET is_active = 0 WHERE id = ?').run(id);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/admin/coupons' && method === 'GET') {
        return sendJson(res, 200, { coupons: storeDb.prepare('SELECT * FROM coupons ORDER BY created_at DESC').all() });
      }

      if (pathname === '/api/admin/coupons' && method === 'POST') {
        const body = await readJsonBody(req).catch(() => null);
        const code = String(body?.code || '').trim().toUpperCase();
        if (!code) return sendJson(res, 400, { error: 'Coupon code required.' });
        const id = uid('cpn');
        storeDb.prepare(
          'INSERT INTO coupons (id, code, discount_type, discount_value, min_order_bdt, max_discount_bdt, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
        ).run(
          id, code, body?.discountType === 'FIXED' ? 'FIXED' : 'PERCENT',
          Number(body?.discountValue || 10), Number(body?.minOrderBdt || 0),
          body?.maxDiscountBdt ? Number(body.maxDiscountBdt) : null, nowIso()
        );
        return sendJson(res, 201, { ok: true, id });
      }

      if (pathname.match(/^\/api\/admin\/coupons\/[^/]+$/) && method === 'PATCH') {
        const id = pathname.split('/').pop();
        const body = await readJsonBody(req).catch(() => null);
        storeDb.prepare('UPDATE coupons SET is_active = ? WHERE id = ?').run(body?.isActive ? 1 : 0, id);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/admin/customers' && method === 'GET') {
        const authUsers = authDb.prepare('SELECT id, name, email, phone, account_status, created_at, last_login_at FROM users ORDER BY created_at DESC').all();
        const orders = storeDb.prepare('SELECT auth_user_id, customer_name, phone, email, district, total_amount_bdt, order_status, created_at FROM orders').all();
        const map = new Map();
        for (const o of orders) {
          const key = normalizePhone(o.phone) || o.email || o.customer_name;
          if (!map.has(key)) {
            map.set(key, {
              key,
              name: o.customer_name,
              phone: o.phone,
              email: o.email,
              district: o.district,
              ordersCount: 0,
              totalSpentBdt: 0,
              lastOrderAt: o.created_at,
              registeredAccount: false
            });
          }
          const entry = map.get(key);
          entry.ordersCount += 1;
          if (o.order_status !== 'Cancelled') entry.totalSpentBdt += Number(o.total_amount_bdt || 0);
          if (o.created_at > entry.lastOrderAt) entry.lastOrderAt = o.created_at;
        }
        for (const u of authUsers) {
          const key = normalizePhone(u.phone || '') || u.email || u.id;
          if (!map.has(key)) {
            map.set(key, {
              key,
              name: u.name,
              phone: u.phone || '—',
              email: u.email || '—',
              district: '—',
              ordersCount: 0,
              totalSpentBdt: 0,
              lastOrderAt: null,
              registeredAccount: true
            });
          } else {
            map.get(key).registeredAccount = true;
          }
        }
        return sendJson(res, 200, { customers: [...map.values()] });
      }

      if (pathname === '/api/admin/reviews' && method === 'GET') {
        const reviews = storeDb.prepare(`
          SELECT r.*, p.title as product_title
          FROM reviews r LEFT JOIN products p ON p.id = r.product_id
          ORDER BY r.created_at DESC
        `).all();
        return sendJson(res, 200, { reviews });
      }

      if (pathname.match(/^\/api\/admin\/reviews\/[^/]+$/) && method === 'PATCH') {
        const id = pathname.split('/').pop();
        const body = await readJsonBody(req).catch(() => null);
        const status = ['APPROVED', 'REJECTED', 'PENDING'].includes(body?.approvalStatus) ? body.approvalStatus : null;
        if (!status) return sendJson(res, 400, { error: 'Invalid approvalStatus.' });
        storeDb.prepare('UPDATE reviews SET approval_status = ?, featured = ? WHERE id = ?').run(status, body?.featured ? 1 : 0, id);
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/admin/marketing' && method === 'GET') {
        const mkt = getMarketingRow(storeDb);
        const logs = storeDb.prepare('SELECT * FROM meta_event_logs ORDER BY id DESC LIMIT 40').all();
        const token = mkt?.capi_access_token || '';
        return sendJson(res, 200, {
          config: {
            pixelId: mkt?.pixel_id || '',
            capiEnabled: Boolean(mkt?.capi_enabled),
            hasCapiToken: Boolean(token),
            capiTokenMasked: token ? `${token.slice(0, 4)}••••${token.slice(-4)}` : '',
            testEventCode: mkt?.test_event_code || '',
            codPurchaseTrigger: mkt?.cod_purchase_trigger || 'ORDER_CREATED',
            trackPageview: Boolean(mkt?.track_pageview),
            trackViewcontent: Boolean(mkt?.track_viewcontent),
            trackSearch: Boolean(mkt?.track_search),
            trackAddtowishlist: Boolean(mkt?.track_addtowishlist),
            trackAddtocart: Boolean(mkt?.track_addtocart),
            trackInitiatecheckout: Boolean(mkt?.track_initiatecheckout),
            trackAddpaymentinfo: Boolean(mkt?.track_addpaymentinfo),
            trackPurchase: Boolean(mkt?.track_purchase)
          },
          logs
        });
      }

      if (pathname === '/api/admin/marketing' && method === 'PUT') {
        const body = await readJsonBody(req).catch(() => null);
        const existing = getMarketingRow(storeDb);
        const newToken = body?.capiAccessToken ? String(body.capiAccessToken).trim() : (existing?.capi_access_token || '');
        storeDb.prepare(`
          UPDATE marketing_config SET
            pixel_id = ?, capi_enabled = ?, capi_access_token = ?, test_event_code = ?,
            cod_purchase_trigger = ?, track_pageview = ?, track_viewcontent = ?, track_search = ?,
            track_addtowishlist = ?, track_addtocart = ?, track_initiatecheckout = ?,
            track_addpaymentinfo = ?, track_purchase = ?, updated_at = ?
          WHERE id = 'default'
        `).run(
          String(body?.pixelId ?? existing?.pixel_id ?? '').trim(),
          body?.capiEnabled ? 1 : 0,
          newToken,
          String(body?.testEventCode ?? existing?.test_event_code ?? '').trim(),
          body?.codPurchaseTrigger === 'DELIVERED_OR_PAID' ? 'DELIVERED_OR_PAID' : 'ORDER_CREATED',
          body?.trackPageview !== false ? 1 : 0,
          body?.trackViewcontent !== false ? 1 : 0,
          body?.trackSearch !== false ? 1 : 0,
          body?.trackAddtowishlist !== false ? 1 : 0,
          body?.trackAddtocart !== false ? 1 : 0,
          body?.trackInitiatecheckout !== false ? 1 : 0,
          body?.trackAddpaymentinfo !== false ? 1 : 0,
          body?.trackPurchase !== false ? 1 : 0,
          nowIso()
        );
        return sendJson(res, 200, { ok: true });
      }

      if (pathname === '/api/admin/marketing/test-event' && method === 'POST') {
        const eventId = `TEST_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
        logMetaEvent(storeDb, 'PageView', eventId, null, 'ADMIN_TEST', 'RECORDED', { test: true });
        return sendJson(res, 200, { ok: true, eventId });
      }

      if (pathname === '/api/admin/settings' && method === 'GET') {
        return sendJson(res, 200, { settings: getSettingsMap(storeDb) });
      }

      if (pathname === '/api/admin/settings' && method === 'PUT') {
        const body = await readJsonBody(req).catch(() => null);
        if (!body || typeof body !== 'object') return sendJson(res, 400, { error: 'Invalid settings object.' });
        const ts = nowIso();
        const stmt = storeDb.prepare(
          'INSERT INTO site_settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at'
        );
        for (const [k, v] of Object.entries(body)) {
          stmt.run(String(k), JSON.stringify(v), ts);
        }
        return sendJson(res, 200, { ok: true });
      }
    }

    return sendJson(res, 404, { error: 'API endpoint not found.' });
  } catch (err) {
    console.error('Backend API error:', err);
    if (!res.headersSent) return sendJson(res, 500, { error: 'Internal server error.' });
  }
}
