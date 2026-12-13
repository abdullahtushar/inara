<?php
declare(strict_types=1);

/**
 * INARA — Pure PHP 8+ Dual-SQLite Backend
 * Mirrors server.mjs API endpoints & schemas with zero Composer dependencies.
 */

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
    'Cancelled',
];

$ROOT_DIR = __DIR__;
$DATA_DIR = $ROOT_DIR . '/data';
$UPLOADS_PRODUCTS_DIR = $ROOT_DIR . '/uploads/products';
$UPLOADS_CUSTOM_DIR = $ROOT_DIR . '/uploads/customizations';
$SEED_PATH = $DATA_DIR . '/seed-catalog.json';

foreach ([$DATA_DIR, $UPLOADS_PRODUCTS_DIR, $UPLOADS_CUSTOM_DIR] as $dir) {
    if (!is_dir($dir)) {
        mkdir($dir, 0775, true);
    }
}

$authDbPath = getenv('INARA_AUTH_DB') ?: ($DATA_DIR . '/inara_auth.sqlite');
$storeDbPath = getenv('INARA_STORE_DB') ?: ($DATA_DIR . '/inara_store.sqlite');

$authDb = new PDO('sqlite:' . $authDbPath, null, null, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);
$storeDb = new PDO('sqlite:' . $storeDbPath, null, null, [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
]);

$authDb->exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
$storeDb->exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

function now_iso(): string {
    return gmdate('Y-m-d\TH:i:s.') . sprintf('%03d', (int)((microtime(true) - floor(microtime(true))) * 1000)) . 'Z';
}

function uid(string $prefix = 'id'): string {
    return $prefix . '_' . bin2hex(random_bytes(8));
}

function hash_password(string $password): string {
    $iterations = 100000;
    $salt = bin2hex(random_bytes(16));
    $hash = hash_pbkdf2('sha256', $password, $salt, $iterations, 64, false);
    return "pbkdf2_sha256\${$iterations}\${$salt}\${$hash}";
}

function verify_password(string $password, ?string $stored): bool {
    if (!$stored) return false;
    $parts = explode('$', $stored);
    if (count($parts) !== 4 || $parts[0] !== 'pbkdf2_sha256') return false;
    $iterations = (int)$parts[1];
    $salt = $parts[2];
    $expected = $parts[3];
    if ($iterations < 1000 || !$salt || !$expected) return false;
    $actual = hash_pbkdf2('sha256', $password, $salt, $iterations, 64, false);
    return hash_equals($expected, $actual);
}

function normalize_phone(?string $phone): string {
    $digits = preg_replace('/\D+/', '', (string)$phone);
    if (strlen($digits) > 11) {
        return substr($digits, -11);
    }
    return $digits;
}

function slugify(string $str): string {
    $s = strtolower(trim($str));
    $s = preg_replace('/[^a-z0-9]+/', '-', $s);
    $s = trim((string)$s, '-');
    return $s !== '' ? $s : ('ring-' . time());
}

function init_databases(PDO $authDb, PDO $storeDb, string $seedPath): void {
    $authDb->exec("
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
    ");

    $storeDb->exec("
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
    ");

    foreach (['Super Admin', 'Admin', 'Customer'] as $r) {
        $stmt = $authDb->prepare('INSERT OR IGNORE INTO roles (id, role_name) VALUES (?, ?)');
        $stmt->execute([uid('role'), $r]);
    }

    $adminCount = (int)$authDb->query('SELECT COUNT(*) FROM users')->fetchColumn();
    if ($adminCount === 0) {
        $adminId = 'usr_super_admin_inara';
        $authDb->prepare('INSERT INTO users (id, name, email, phone, password_hash, account_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
            ->execute([$adminId, 'INARA Super Admin', 'admin@inara.rings', '01881990054', hash_password('InaraAdmin2026!'), 'ACTIVE', now_iso()]);
        $saRole = $authDb->query("SELECT id FROM roles WHERE role_name = 'Super Admin'")->fetchColumn();
        if ($saRole) {
            $authDb->prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)')->execute([$adminId, $saRole]);
        }
    }

    $catCount = (int)$storeDb->query('SELECT COUNT(*) FROM categories')->fetchColumn();
    if ($catCount === 0 && file_exists($seedPath)) {
        $seed = json_decode((string)file_get_contents($seedPath), true) ?: [];
        $ts = now_iso();
        $insCat = $storeDb->prepare('INSERT OR IGNORE INTO categories (id, name, slug, description, image_url, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)');
        foreach ($seed['categories'] ?? [] as $c) {
            $img = '/' . ltrim((string)($c['imageUrl'] ?? ''), '/');
            $insCat->execute([$c['id'], $c['name'], $c['slug'], $c['description'] ?? '', $img, $c['sortOrder'] ?? 0, $c['isActive'] ?? 1]);
        }
        $sizesByProd = [];
        foreach ($seed['sizes'] ?? [] as $s) {
            $sizesByProd[$s['productId']][] = $s;
        }
        $insProd = $storeDb->prepare("
            INSERT OR IGNORE INTO products (
                id, title, slug, subtitle, description, material, delivery_info, price_bdt, previous_price_bdt,
                discount_percent, is_customizable, allow_engraved_name, allow_special_date, allow_short_message,
                allow_fingerprint, allow_reference_image, allow_additional_notes, allow_backorder, low_stock_threshold,
                product_status, is_best_seller, is_new_arrival, category_id, total_stock, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 5, 'ACTIVE', ?, ?, ?, ?, ?, ?)
        ");
        foreach ($seed['products'] ?? [] as $p) {
            $pSizes = $sizesByProd[$p['id']] ?? [];
            $tot = 0;
            foreach ($pSizes as $ps) $tot += (int)($ps['stockQty'] ?? 0);
            $insProd->execute([
                $p['id'], $p['title'], $p['slug'], $p['subtitle'], $p['description'], $p['material'], $p['deliveryInfo'],
                $p['priceBdt'], $p['previousPriceBdt'], $p['discountPercent'],
                !empty($p['isCustomizable']) ? 1 : 0, !empty($p['allowEngravedName']) ? 1 : 0, !empty($p['allowSpecialDate']) ? 1 : 0,
                !empty($p['allowShortMessage']) ? 1 : 0, !empty($p['allowFingerprint']) ? 1 : 0, !empty($p['allowReferenceImage']) ? 1 : 0,
                !empty($p['allowAdditionalNotes']) ? 1 : 0, !empty($p['isBestSeller']) ? 1 : 0, !empty($p['isNewArrival']) ? 1 : 0,
                $p['categoryId'], $tot, $ts, $ts
            ]);
        }
        $insImg = $storeDb->prepare('INSERT OR IGNORE INTO product_images (id, product_id, url, alt_text, sort_order) VALUES (?, ?, ?, ?, ?)');
        foreach ($seed['images'] ?? [] as $img) {
            $u = '/' . ltrim((string)($img['url'] ?? ''), '/');
            $insImg->execute([$img['id'], $img['productId'], $u, $img['altText'] ?? '', $img['sortOrder'] ?? 1]);
        }
        $insSize = $storeDb->prepare('INSERT OR IGNORE INTO product_sizes (id, product_id, us_size, diameter_mm, stock_qty, sort_order) VALUES (?, ?, ?, ?, ?, ?)');
        foreach ($seed['sizes'] ?? [] as $s) {
            $insSize->execute([$s['id'], $s['productId'], $s['usSize'], $s['diameterMm'] ?? null, $s['stockQty'] ?? 0, $s['sortOrder'] ?? 0]);
        }
        $insVar = $storeDb->prepare('INSERT OR IGNORE INTO product_variants (id, product_id, name, sku, price_delta_bdt, stock_qty, is_active) VALUES (?, ?, ?, ?, ?, ?, ?)');
        foreach ($seed['variants'] ?? [] as $v) {
            $insVar->execute([$v['id'], $v['productId'], $v['name'], $v['sku'], $v['priceDeltaBdt'] ?? 0, $v['stockQty'] ?? 0, $v['isActive'] ?? 1]);
        }
        $insSet = $storeDb->prepare('INSERT OR IGNORE INTO site_settings (key, value_json, updated_at) VALUES (?, ?, ?)');
        foreach ($seed['settings'] ?? [] as $st) {
            $insSet->execute([$st['key'], $st['valueJson'], $ts]);
        }
    }

    if ((int)$storeDb->query('SELECT COUNT(*) FROM coupons')->fetchColumn() === 0) {
        $storeDb->prepare('INSERT INTO coupons (id, code, discount_type, discount_value, min_order_bdt, max_discount_bdt, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)')
            ->execute(['cpn_inara10', 'INARA10', 'PERCENT', 10, 1000, 500, now_iso()]);
    }
    if ((int)$storeDb->query('SELECT COUNT(*) FROM marketing_config')->fetchColumn() === 0) {
        $storeDb->prepare("INSERT INTO marketing_config (id, pixel_id, capi_enabled, capi_access_token, test_event_code, cod_purchase_trigger, updated_at) VALUES ('default', '', 0, '', '', 'ORDER_CREATED', ?)")
            ->execute([now_iso()]);
    }
}

init_databases($authDb, $storeDb, $SEED_PATH);

function send_json(int $status, array $data): never {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function read_json_body(): array {
    $raw = file_get_contents('php://input');
    if (!$raw || trim($raw) === '') return [];
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function client_ip(): string {
    return $_SERVER['HTTP_X_FORWARDED_FOR'] ?? $_SERVER['REMOTE_ADDR'] ?? '127.0.0.1';
}

function get_session_user(PDO $authDb): ?array {
    $raw = $_COOKIE[SESSION_COOKIE] ?? '';
    if (!$raw) return null;
    $hash = hash('sha256', $raw);
    $stmt = $authDb->prepare('SELECT * FROM login_sessions WHERE token_hash = ? AND revoked_at IS NULL');
    $stmt->execute([$hash]);
    $session = $stmt->fetch();
    if (!$session || strtotime($session['expires_at']) <= time()) return null;

    $uStmt = $authDb->prepare('SELECT * FROM users WHERE id = ?');
    $uStmt->execute([$session['user_id']]);
    $user = $uStmt->fetch();
    if (!$user || $user['account_status'] !== 'ACTIVE') return null;

    $rStmt = $authDb->prepare('SELECT r.role_name FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ?');
    $rStmt->execute([$user['id']]);
    $roles = array_map(fn($r) => $r['role_name'], $rStmt->fetchAll());

    return [
        'id' => $user['id'],
        'name' => $user['name'],
        'email' => $user['email'],
        'phone' => $user['phone'],
        'accountStatus' => $user['account_status'],
        'roles' => $roles,
        'sessionId' => $session['id'],
    ];
}

function is_admin(?array $user): bool {
    if (!$user) return false;
    return in_array('Super Admin', $user['roles'], true) || in_array('Admin', $user['roles'], true);
}

function write_security_log(PDO $authDb, ?string $userId, string $eventType, ?string $details = null): void {
    $ua = substr((string)($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 250);
    $authDb->prepare('INSERT INTO security_logs (user_id, event_type, ip_address, user_agent, details, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        ->execute([$userId, $eventType, client_ip(), $ua, $details, now_iso()]);
}

function get_settings_map(PDO $storeDb): array {
    $rows = $storeDb->query('SELECT key, value_json FROM site_settings')->fetchAll();
    $out = [];
    foreach ($rows as $r) {
        $dec = json_decode($r['value_json'], true);
        $out[$r['key']] = json_last_error() === JSON_ERROR_NONE ? $dec : $r['value_json'];
    }
    return $out;
}

function serialize_products(PDO $storeDb, array $rows): array {
    if (!$rows) return [];
    $ids = array_map(fn($r) => $r['id'], $rows);
    $ph = implode(',', array_fill(0, count($ids), '?'));
    $cats = [];
    foreach ($storeDb->query('SELECT * FROM categories')->fetchAll() as $c) $cats[$c['id']] = $c;

    $imgsBy = [];
    $st = $storeDb->prepare("SELECT * FROM product_images WHERE product_id IN ($ph) ORDER BY sort_order ASC");
    $st->execute($ids);
    foreach ($st->fetchAll() as $img) {
        $imgsBy[$img['product_id']][] = ['id' => $img['id'], 'url' => $img['url'], 'altText' => $img['alt_text'] ?? ''];
    }

    $sizesBy = [];
    $st = $storeDb->prepare("SELECT * FROM product_sizes WHERE product_id IN ($ph) ORDER BY sort_order ASC");
    $st->execute($ids);
    foreach ($st->fetchAll() as $s) {
        $sizesBy[$s['product_id']][] = [
            'id' => $s['id'],
            'usSize' => $s['us_size'],
            'diameterMm' => $s['diameter_mm'] !== null ? (float)$s['diameter_mm'] : null,
            'stockQty' => (int)$s['stock_qty'],
        ];
    }

    $varsBy = [];
    $st = $storeDb->prepare("SELECT * FROM product_variants WHERE product_id IN ($ph) AND is_active = 1");
    $st->execute($ids);
    foreach ($st->fetchAll() as $v) {
        $varsBy[$v['product_id']][] = [
            'id' => $v['id'],
            'name' => $v['name'],
            'sku' => $v['sku'],
            'priceDeltaBdt' => (float)$v['price_delta_bdt'],
            'stockQty' => (int)$v['stock_qty'],
        ];
    }

    return array_map(function ($p) use ($cats, $imgsBy, $sizesBy, $varsBy) {
        $sizes = $sizesBy[$p['id']] ?? [];
        $total = $sizes ? array_sum(array_column($sizes, 'stockQty')) : (int)$p['total_stock'];
        $cat = $cats[$p['category_id']] ?? null;
        return [
            'id' => $p['id'],
            'title' => $p['title'],
            'slug' => $p['slug'],
            'subtitle' => $p['subtitle'],
            'description' => $p['description'],
            'material' => $p['material'],
            'deliveryInfo' => $p['delivery_info'],
            'priceBdt' => (float)$p['price_bdt'],
            'previousPriceBdt' => $p['previous_price_bdt'] !== null ? (float)$p['previous_price_bdt'] : null,
            'discountPercent' => $p['discount_percent'] !== null ? (int)$p['discount_percent'] : null,
            'isCustomizable' => (bool)$p['is_customizable'],
            'allowEngravedName' => (bool)$p['allow_engraved_name'],
            'allowSpecialDate' => (bool)$p['allow_special_date'],
            'allowShortMessage' => (bool)$p['allow_short_message'],
            'allowFingerprint' => (bool)$p['allow_fingerprint'],
            'allowReferenceImage' => (bool)$p['allow_reference_image'],
            'allowAdditionalNotes' => (bool)$p['allow_additional_notes'],
            'allowBackorder' => (bool)$p['allow_backorder'],
            'lowStockThreshold' => (int)$p['low_stock_threshold'],
            'productStatus' => $p['product_status'],
            'isBestSeller' => (bool)$p['is_best_seller'],
            'isNewArrival' => (bool)$p['is_new_arrival'],
            'categoryId' => $p['category_id'],
            'categoryName' => $cat['name'] ?? 'Rings',
            'categorySlug' => $cat['slug'] ?? '',
            'images' => $imgsBy[$p['id']] ?? [],
            'sizes' => $sizes,
            'variants' => $varsBy[$p['id']] ?? [],
            'totalStock' => $total,
        ];
    }, $rows);
}

function save_base64_image(?string $b64, ?string $originalName, string $dir, string $prefix): array {
    $clean = preg_replace('/^data:[^;]+;base64,/', '', trim((string)$b64));
    $buf = base64_decode((string)$clean, true);
    if ($buf === false || strlen($buf) === 0 || strlen($buf) > 5 * 1024 * 1024) {
        return ['ok' => false, 'error' => 'Image must be non-empty and under 5 MB.'];
    }
    $ext = null;
    $mime = null;
    if (strlen($buf) >= 12) {
        $b0 = ord($buf[0]); $b1 = ord($buf[1]); $b2 = ord($buf[2]); $b3 = ord($buf[3]);
        if ($b0 === 0xff && $b1 === 0xd8 && $b2 === 0xff) { $ext = '.jpg'; $mime = 'image/jpeg'; }
        elseif ($b0 === 0x89 && $b1 === 0x50 && $b2 === 0x4e && $b3 === 0x47) { $ext = '.png'; $mime = 'image/png'; }
        elseif (substr($buf, 0, 4) === 'RIFF' && substr($buf, 8, 4) === 'WEBP') { $ext = '.webp'; $mime = 'image/webp'; }
    }
    if (!$ext) {
        return ['ok' => false, 'error' => 'Only valid JPEG, PNG, or WebP images are allowed.'];
    }
    $filename = (int)(microtime(true) * 1000) . '-' . bin2hex(random_bytes(5)) . $ext;
    file_put_contents($dir . '/' . $filename, $buf);
    return [
        'ok' => true,
        'url' => $prefix . '/' . $filename,
        'originalName' => substr((string)($originalName ?: $filename), 0, 180),
        'mime' => $mime,
        'sizeBytes' => strlen($buf),
    ];
}

function log_meta_event(PDO $storeDb, string $eventName, string $eventId, ?string $orderNumber, string $source, string $status, array $summary): void {
    $storeDb->prepare('INSERT INTO meta_event_logs (event_name, event_id, order_number, source, status, payload_summary, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$eventName, $eventId, $orderNumber, $source, $status, json_encode($summary), now_iso()]);
}

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($uriPath === '/api/health' && $method === 'GET') {
    $authOk = (int)$authDb->query('SELECT 1')->fetchColumn() === 1;
    $storeOk = (int)$storeDb->query('SELECT 1')->fetchColumn() === 1;
    send_json(200, ['ok' => $authOk && $storeOk, 'runtime' => 'php', 'db' => 'sqlite-dual']);
}

if (str_starts_with($uriPath, '/api/media/') && $method === 'GET') {
    $id = urldecode(substr($uriPath, strlen('/api/media/')));
    $st = $storeDb->prepare('SELECT mime_type, data_base64 FROM uploaded_media WHERE id = ?');
    $st->execute([$id]);
    $row = $st->fetch();
    if (!$row) send_json(404, ['error' => 'Media not found.']);
    $buf = base64_decode((string)$row['data_base64'], true);
    header('Content-Type: ' . ($row['mime_type'] ?: 'application/octet-stream'));
    header('Content-Length: ' . strlen((string)$buf));
    header('Cache-Control: public, max-age=86400');
    echo $buf;
    exit;
}

if ($uriPath === '/api/store/bootstrap' && $method === 'GET') {
    $settings = get_settings_map($storeDb);
    $cats = $storeDb->query('SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order ASC')->fetchAll();
    $mkt = $storeDb->query("SELECT * FROM marketing_config WHERE id = 'default'")->fetch();
    send_json(200, [
        'settings' => $settings,
        'categories' => array_map(fn($c) => [
            'id' => $c['id'], 'name' => $c['name'], 'slug' => $c['slug'],
            'description' => $c['description'], 'imageUrl' => $c['image_url'], 'sortOrder' => (int)$c['sort_order']
        ], $cats),
        'marketing' => $mkt ? [
            'pixelId' => $mkt['pixel_id'] ?? '',
            'codPurchaseTrigger' => $mkt['cod_purchase_trigger'],
            'events' => [
                'PageView' => (bool)$mkt['track_pageview'],
                'ViewContent' => (bool)$mkt['track_viewcontent'],
                'Search' => (bool)$mkt['track_search'],
                'AddToWishlist' => (bool)$mkt['track_addtowishlist'],
                'AddToCart' => (bool)$mkt['track_addtocart'],
                'InitiateCheckout' => (bool)$mkt['track_initiatecheckout'],
                'AddPaymentInfo' => (bool)$mkt['track_addpaymentinfo'],
                'Purchase' => (bool)$mkt['track_purchase'],
            ]
        ] : null
    ]);
}

if ($uriPath === '/api/products' && $method === 'GET') {
    $q = strtolower(trim((string)($_GET['q'] ?? '')));
    $cat = trim((string)($_GET['category'] ?? ''));
    $custom = ($_GET['customizable'] ?? '') === 'true';
    $best = ($_GET['bestSeller'] ?? '') === '1';
    $newArr = ($_GET['newArrival'] ?? '') === '1';
    $sort = $_GET['sort'] ?? 'featured';

    $sql = "SELECT p.* FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.product_status = 'ACTIVE'";
    $params = [];
    if ($cat !== '') { $sql .= ' AND c.slug = ?'; $params[] = $cat; }
    if ($custom) $sql .= ' AND p.is_customizable = 1';
    if ($best) $sql .= ' AND p.is_best_seller = 1';
    if ($newArr) $sql .= ' AND p.is_new_arrival = 1';
    if ($q !== '') {
        $sql .= " AND (LOWER(p.title) LIKE ? OR LOWER(COALESCE(p.subtitle, '')) LIKE ? OR LOWER(p.material) LIKE ?)";
        $like = "%$q%";
        array_push($params, $like, $like, $like);
    }
    if ($sort === 'price-asc') $sql .= ' ORDER BY p.price_bdt ASC';
    elseif ($sort === 'price-desc') $sql .= ' ORDER BY p.price_bdt DESC';
    elseif ($sort === 'newest') $sql .= ' ORDER BY p.created_at DESC';
    elseif ($sort === 'best-selling') $sql .= ' ORDER BY p.is_best_seller DESC, p.created_at DESC';
    else $sql .= ' ORDER BY p.created_at DESC, p.is_best_seller DESC';

    $st = $storeDb->prepare($sql);
    $st->execute($params);
    send_json(200, ['products' => serialize_products($storeDb, $st->fetchAll())]);
}

if (str_starts_with($uriPath, '/api/products/') && $method === 'GET') {
    $slug = urldecode(substr($uriPath, strlen('/api/products/')));
    $st = $storeDb->prepare("SELECT * FROM products WHERE slug = ? AND product_status = 'ACTIVE'");
    $st->execute([$slug]);
    $row = $st->fetch();
    if (!$row) send_json(404, ['error' => 'Product not found.']);
    $prod = serialize_products($storeDb, [$row])[0];
    $rSt = $storeDb->prepare("SELECT id, author_name, rating, review_text, verified_purchase, created_at FROM reviews WHERE product_id = ? AND approval_status = 'APPROVED' ORDER BY featured DESC, created_at DESC");
    $rSt->execute([$row['id']]);
    send_json(200, ['product' => $prod, 'reviews' => $rSt->fetchAll()]);
}

if ($uriPath === '/api/reviews/approved' && $method === 'GET') {
    $rows = $storeDb->query("
        SELECT r.id, r.author_name, r.rating, r.review_text, r.verified_purchase, r.created_at, p.title as product_name, p.slug as product_slug
        FROM reviews r LEFT JOIN products p ON p.id = r.product_id
        WHERE r.approval_status = 'APPROVED' ORDER BY r.featured DESC, r.created_at DESC LIMIT 6
    ")->fetchAll();
    send_json(200, ['reviews' => $rows]);
}

if ($uriPath === '/api/reviews' && $method === 'POST') {
    $body = read_json_body();
    $user = get_session_user($authDb);
    $productId = trim((string)($body['productId'] ?? ''));
    $authorName = trim((string)($body['authorName'] ?? ($user['name'] ?? '')));
    $rating = (int)($body['rating'] ?? 0);
    $reviewText = trim((string)($body['reviewText'] ?? ''));
    $orderNumber = trim((string)($body['orderNumber'] ?? ''));
    $phone = normalize_phone($body['phone'] ?? ($user['phone'] ?? ''));

    if (!$productId || !$authorName || $rating < 1 || $rating > 5 || strlen($reviewText) < 5) {
        send_json(400, ['error' => 'Product, name, rating (1-5), and review text are required.']);
    }
    $pSt = $storeDb->prepare('SELECT id FROM products WHERE id = ?');
    $pSt->execute([$productId]);
    if (!$pSt->fetch()) send_json(404, ['error' => 'Product not found.']);

    $verified = 0;
    if ($orderNumber && $phone) {
        $oSt = $storeDb->prepare('SELECT id, phone FROM orders WHERE order_number = ?');
        $oSt->execute([$orderNumber]);
        $ord = $oSt->fetch();
        if ($ord && normalize_phone($ord['phone']) === $phone) $verified = 1;
    } elseif ($user) {
        $oSt = $storeDb->prepare('SELECT o.id FROM orders o JOIN order_items oi ON oi.order_id = o.id WHERE o.auth_user_id = ? AND oi.product_id = ? LIMIT 1');
        $oSt->execute([$user['id'], $productId]);
        if ($oSt->fetch()) $verified = 1;
    }
    if (!$user && !$verified) {
        send_json(401, ['error' => 'Sign in or provide a valid Order ID & phone number to submit a review.']);
    }
    $id = uid('rev');
    $storeDb->prepare("INSERT INTO reviews (id, product_id, auth_user_id, author_name, rating, review_text, verified_purchase, approval_status, featured, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?)")
        ->execute([$id, $productId, $user['id'] ?? null, substr($authorName, 0, 120), $rating, substr($reviewText, 0, 1000), $verified, now_iso()]);
    send_json(201, ['ok' => true, 'id' => $id, 'approvalStatus' => 'PENDING']);
}

if ($uriPath === '/api/uploads/customization' && $method === 'POST') {
    $body = read_json_body();
    $saved = save_base64_image($body['dataBase64'] ?? '', $body['filename'] ?? '', $UPLOADS_CUSTOM_DIR, '/uploads/customizations');
    if (!$saved['ok']) send_json(400, ['error' => $saved['error']]);
    $id = uid('upl');
    $storeDb->prepare('INSERT INTO customization_uploads (id, file_path, original_name, mime_type, size_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        ->execute([$id, $saved['url'], $saved['originalName'], $saved['mime'], $saved['sizeBytes'], now_iso()]);
    send_json(201, ['ok' => true, 'id' => $id, 'url' => $saved['url'], 'originalName' => $saved['originalName'], 'sizeBytes' => $saved['sizeBytes']]);
}

if ($uriPath === '/api/newsletter' && $method === 'POST') {
    $body = read_json_body();
    $email = strtolower(trim((string)($body['email'] ?? '')));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) send_json(400, ['error' => 'Please enter a valid email address.']);
    $storeDb->prepare('INSERT OR IGNORE INTO newsletter_subscribers (id, email, created_at) VALUES (?, ?, ?)')->execute([uid('sub'), $email, now_iso()]);
    send_json(201, ['ok' => true, 'message' => 'Subscribed to INARA Letters.']);
}

if ($uriPath === '/api/coupons/validate' && $method === 'POST') {
    $body = read_json_body();
    $code = strtoupper(trim((string)($body['code'] ?? '')));
    $subtotal = (float)($body['subtotal'] ?? 0);
    if (!$code) send_json(400, ['error' => 'Enter a coupon code.']);
    $st = $storeDb->prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1');
    $st->execute([$code]);
    $cpn = $st->fetch();
    if (!$cpn) send_json(404, ['error' => 'Coupon code is invalid or inactive.']);
    if ($cpn['expires_at'] && strtotime($cpn['expires_at']) < time()) send_json(400, ['error' => 'Coupon code has expired.']);
    if ($subtotal < (float)$cpn['min_order_bdt']) send_json(400, ['error' => "Minimum order ৳{$cpn['min_order_bdt']} required for {$cpn['code']}."]);
    $discount = $cpn['discount_type'] === 'PERCENT' ? round(($subtotal * (float)$cpn['discount_value']) / 100) : (float)$cpn['discount_value'];
    if ($cpn['max_discount_bdt'] !== null) $discount = min($discount, (float)$cpn['max_discount_bdt']);
    $discount = max(0, min($subtotal, $discount));
    send_json(200, ['ok' => true, 'code' => $cpn['code'], 'discountAmount' => $discount, 'discountType' => $cpn['discount_type'], 'discountValue' => (float)$cpn['discount_value']]);
}

if ($uriPath === '/api/orders' && $method === 'POST') {
    $idemp = substr(trim((string)($_SERVER['HTTP_IDEMPOTENCY_KEY'] ?? '')), 0, 128) ?: null;
    if ($idemp) {
        $st = $storeDb->prepare('SELECT * FROM orders WHERE idempotency_key = ?');
        $st->execute([$idemp]);
        $ex = $st->fetch();
        if ($ex) {
            send_json(200, [
                'ok' => true, 'idempotentReplay' => true, 'orderId' => $ex['id'], 'orderNumber' => $ex['order_number'],
                'totalAmount' => (float)$ex['total_amount_bdt'], 'deliveryCharge' => (float)$ex['delivery_charge_bdt'],
                'discountAmount' => (float)$ex['discount_amount_bdt'], 'advancePayable' => (float)$ex['advance_payable_bdt'],
                'remainingPayable' => (float)$ex['remaining_payable_bdt'], 'purchaseEventId' => $ex['purchase_event_id'],
            ]);
        }
    }

    $body = read_json_body();
    if (empty($body['items']) || !is_array($body['items'])) send_json(400, ['error' => 'Order items are required.']);
    $customerName = trim((string)($body['customerName'] ?? ''));
    $phone = trim((string)($body['phone'] ?? ''));
    $email = trim((string)($body['email'] ?? '')) ?: null;
    $district = trim((string)($body['district'] ?? 'Dhaka'));
    $cityArea = trim((string)($body['cityArea'] ?? '')) ?: null;
    $deliveryAddress = trim((string)($body['deliveryAddress'] ?? ''));
    $orderNotes = trim((string)($body['orderNotes'] ?? '')) ?: null;
    $paymentMethod = in_array($body['paymentMethod'] ?? '', ['COD', 'BKASH', 'NAGAD', 'SSLCOMMERZ'], true) ? $body['paymentMethod'] : 'COD';
    $txId = trim((string)($body['transactionId'] ?? '')) ?: null;
    $couponCode = strtoupper(trim((string)($body['couponCode'] ?? ''))) ?: null;

    if (strlen($customerName) < 2 || strlen(normalize_phone($phone)) < 8 || strlen($deliveryAddress) < 5) {
        send_json(400, ['error' => 'Please provide valid name, phone number, and delivery address.']);
    }

    $settings = get_settings_map($storeDb);
    $delCfg = $settings['delivery_charges'] ?? ['dhakaBdt' => 70, 'outsideDhakaBdt' => 130, 'freeOverBdt' => 5000];
    $advCfg = $settings['advance_payment_rule'] ?? ['enabled' => true, 'amountBdt' => 200, 'applyToCustomizableOnly' => true];
    $sessionUser = get_session_user($authDb);

    $subtotal = 0; $hasCustom = false; $prepared = [];
    foreach ($body['items'] as $item) {
        $qty = max(1, min(20, (int)($item['quantity'] ?? 1)));
        $pSt = $storeDb->prepare("SELECT * FROM products WHERE id = ? AND product_status = 'ACTIVE'");
        $pSt->execute([(string)($item['productId'] ?? '')]);
        $prod = $pSt->fetch();
        if (!$prod) send_json(400, ['error' => 'One or more products are unavailable.']);

        $sSt = $storeDb->prepare('SELECT * FROM product_sizes WHERE product_id = ? AND us_size = ?');
        $sSt->execute([$prod['id'], (string)($item['usSize'] ?? '')]);
        $sizeRow = $sSt->fetch();
        if (!(bool)$prod['allow_backorder']) {
            if ($sizeRow && (int)$sizeRow['stock_qty'] < $qty) {
                send_json(409, ['error' => "Insufficient stock for {$prod['title']} (Size {$item['usSize']}). Available: {$sizeRow['stock_qty']}."]);
            }
            if (!$sizeRow && (int)$prod['total_stock'] < $qty) {
                send_json(409, ['error' => "Insufficient stock for {$prod['title']}."]);
            }
        }
        $variant = null;
        if (!empty($item['variantName'])) {
            $vSt = $storeDb->prepare('SELECT * FROM product_variants WHERE product_id = ? AND name = ? AND is_active = 1');
            $vSt->execute([$prod['id'], (string)$item['variantName']]);
            $variant = $vSt->fetch();
        }
        $iSt = $storeDb->prepare('SELECT url FROM product_images WHERE product_id = ? ORDER BY sort_order ASC LIMIT 1');
        $iSt->execute([$prod['id']]);
        $imgUrl = $iSt->fetchColumn() ?: '/images/catalog/minimalist-rings.svg';
        $unitPrice = (float)$prod['price_bdt'] + (float)($variant['price_delta_bdt'] ?? 0);
        $lineTotal = $unitPrice * $qty;
        $subtotal += $lineTotal;
        if ((bool)$prod['is_customizable']) $hasCustom = true;
        $prepared[] = [
            'prod' => $prod, 'sizeRow' => $sizeRow, 'variant' => $variant, 'imgUrl' => $imgUrl,
            'qty' => $qty, 'usSize' => (string)($item['usSize'] ?? ($sizeRow['us_size'] ?? 'Adjustable')),
            'diameterMm' => $sizeRow['diameter_mm'] ?? ($item['diameterMm'] ?? null),
            'unitPrice' => $unitPrice, 'lineTotal' => $lineTotal,
            'customization' => !empty($item['customization']) && is_array($item['customization']) ? json_encode($item['customization']) : null,
        ];
    }

    $discount = 0; $appliedCpn = null;
    if ($couponCode) {
        $cSt = $storeDb->prepare('SELECT * FROM coupons WHERE UPPER(code) = ? AND is_active = 1');
        $cSt->execute([$couponCode]);
        $cpn = $cSt->fetch();
        if ($cpn && $subtotal >= (float)$cpn['min_order_bdt']) {
            $discount = $cpn['discount_type'] === 'PERCENT' ? round(($subtotal * (float)$cpn['discount_value']) / 100) : (float)$cpn['discount_value'];
            if ($cpn['max_discount_bdt'] !== null) $discount = min($discount, (float)$cpn['max_discount_bdt']);
            $discount = max(0, min($subtotal, $discount));
            $appliedCpn = $cpn['code'];
        }
    }
    $afterDisc = max(0, $subtotal - $discount);
    $delivery = $afterDisc >= (float)($delCfg['freeOverBdt'] ?? 5000) ? 0 : ($district === 'Dhaka' ? (float)($delCfg['dhakaBdt'] ?? 70) : (float)($delCfg['outsideDhakaBdt'] ?? 130));
    $total = $afterDisc + $delivery;
    $advance = !empty($advCfg['enabled']) && (empty($advCfg['applyToCustomizableOnly']) || $hasCustom) ? min($total, (float)($advCfg['amountBdt'] ?? 200)) : 0;
    $remaining = max(0, $total - $advance);

    $orderId = uid('ord');
    $orderNumber = 'INR-' . gmdate('ymd') . '-' . strtoupper(bin2hex(random_bytes(2)));
    $purchaseEventId = "ORDER_{$orderNumber}_PURCHASE";
    $payStatus = $paymentMethod === 'COD' ? 'UNPAID' : 'PENDING_VERIFICATION';
    $ts = now_iso();

    $storeDb->beginTransaction();
    try {
        $storeDb->prepare("
            INSERT INTO orders (
                id, order_number, idempotency_key, auth_user_id, customer_name, phone, email,
                district, city_area, delivery_address, order_notes, coupon_code,
                subtotal_bdt, delivery_charge_bdt, discount_amount_bdt, total_amount_bdt,
                advance_payable_bdt, remaining_payable_bdt, payment_method, payment_status,
                order_status, purchase_event_id, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Order Received', ?, ?, ?)
        ")->execute([
            $orderId, $orderNumber, $idemp, $sessionUser['id'] ?? null, $customerName, $phone, $email,
            $district, $cityArea, $deliveryAddress, $orderNotes, $appliedCpn,
            $subtotal, $delivery, $discount, $total, $advance, $remaining, $paymentMethod, $payStatus,
            $purchaseEventId, $ts, $ts
        ]);

        foreach ($prepared as $item) {
            $storeDb->prepare("
                INSERT INTO order_items (
                    id, order_id, product_id, variant_id, variant_name, product_name_snapshot,
                    product_slug_snapshot, image_path_snapshot, quantity, selected_ring_size,
                    selected_diameter_mm, unit_price_bdt, line_total_bdt, customization_data
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ")->execute([
                uid('oi'), $orderId, $item['prod']['id'], $item['variant']['id'] ?? null, $item['variant']['name'] ?? null,
                $item['prod']['title'], $item['prod']['slug'], $item['imgUrl'], $item['qty'], $item['usSize'],
                $item['diameterMm'], $item['unitPrice'], $item['lineTotal'], $item['customization']
            ]);
            if ($item['sizeRow']) {
                $storeDb->prepare('UPDATE product_sizes SET stock_qty = MAX(0, stock_qty - ?) WHERE id = ?')->execute([$item['qty'], $item['sizeRow']['id']]);
            }
            $storeDb->prepare('UPDATE products SET total_stock = MAX(0, total_stock - ?), updated_at = ? WHERE id = ?')->execute([$item['qty'], $ts, $item['prod']['id']]);
            $storeDb->prepare('INSERT INTO inventory_movements (product_id, size_label, change_qty, reason, reference_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
                ->execute([$item['prod']['id'], $item['usSize'], -$item['qty'], 'ORDER_DEDUCTION', $orderNumber, $ts]);
        }

        $storeDb->prepare('INSERT INTO order_status_history (order_id, previous_status, new_status, note, changed_by_auth_user_id, created_at) VALUES (?, NULL, ?, ?, ?, ?)')
            ->execute([$orderId, 'Order Received', "Order created ($paymentMethod)", $sessionUser['id'] ?? null, $ts]);
        $storeDb->prepare('INSERT INTO payments (id, order_id, payment_method, transaction_id, amount_bdt, payment_status, verified_server_side, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)')
            ->execute([uid('pay'), $orderId, $paymentMethod, $txId, $total, $payStatus, $ts, $ts]);

        $mkt = $storeDb->query("SELECT * FROM marketing_config WHERE id = 'default'")->fetch();
        $shouldFire = !empty($mkt['track_purchase']) && $paymentMethod === 'COD' && ($mkt['cod_purchase_trigger'] ?? '') === 'ORDER_CREATED';
        if ($shouldFire) {
            log_meta_event($storeDb, 'Purchase', $purchaseEventId, $orderNumber, 'SERVER_CAPI_SIMULATED', 'RECORDED', ['value' => $total, 'currency' => 'BDT', 'paymentMethod' => $paymentMethod]);
        }
        $storeDb->commit();

        send_json(201, [
            'ok' => true, 'orderId' => $orderId, 'orderNumber' => $orderNumber,
            'totalAmount' => $total, 'deliveryCharge' => $delivery, 'discountAmount' => $discount,
            'advancePayable' => $advance, 'remainingPayable' => $remaining,
            'purchaseEventId' => $purchaseEventId, 'shouldFireBrowserPurchase' => $shouldFire,
        ]);
    } catch (Throwable $e) {
        $storeDb->rollBack();
        send_json(500, ['error' => 'Could not place order.']);
    }
}

if ($uriPath === '/api/orders/track' && $method === 'GET') {
    $orderNumber = strtoupper(trim((string)($_GET['orderNumber'] ?? '')));
    $phone = normalize_phone($_GET['phone'] ?? '');
    if (!$orderNumber || strlen($phone) < 6) send_json(400, ['error' => 'Order number and phone number are required.']);
    $st = $storeDb->prepare('SELECT * FROM orders WHERE UPPER(order_number) = ?');
    $st->execute([$orderNumber]);
    $order = $st->fetch();
    if (!$order || normalize_phone($order['phone']) !== $phone) {
        send_json(404, ['error' => 'No matching order found for that Order ID and phone number.']);
    }
    $iSt = $storeDb->prepare('SELECT * FROM order_items WHERE order_id = ?'); $iSt->execute([$order['id']]);
    $hSt = $storeDb->prepare('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id ASC'); $hSt->execute([$order['id']]);
    $pSt = $storeDb->prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC LIMIT 1'); $pSt->execute([$order['id']]);
    send_json(200, ['order' => $order, 'items' => $iSt->fetchAll(), 'history' => $hSt->fetchAll(), 'payment' => $pSt->fetch() ?: null, 'stages' => ORDER_STAGES]);
}

if ($uriPath === '/api/tracking/event' && $method === 'POST') {
    $body = read_json_body();
    $eventName = trim((string)($body['eventName'] ?? ''));
    $eventId = trim((string)($body['eventId'] ?? uid('evt')));
    if (!$eventName) send_json(400, ['error' => 'eventName required.']);
    $exSt = $storeDb->prepare('SELECT id FROM meta_event_logs WHERE event_id = ?');
    $exSt->execute([$eventId]);
    if ($exSt->fetch()) send_json(200, ['ok' => true, 'deduplicated' => true, 'eventId' => $eventId]);
    log_meta_event($storeDb, $eventName, $eventId, $body['orderNumber'] ?? null, 'BROWSER_AND_SERVER', 'RECORDED', $body['customData'] ?? []);
    send_json(201, ['ok' => true, 'deduplicated' => false, 'eventId' => $eventId]);
}

if ($uriPath === '/api/auth/register' && $method === 'POST') {
    $body = read_json_body();
    $name = trim((string)($body['name'] ?? ''));
    $email = strtolower(trim((string)($body['email'] ?? ''))) ?: null;
    $phone = trim((string)($body['phone'] ?? '')) ?: null;
    $password = (string)($body['password'] ?? '');
    if (strlen($name) < 2 || (!$email && !$phone) || strlen($password) < 6) {
        send_json(400, ['error' => 'Name, email or phone, and password (6+ chars) are required.']);
    }
    if ($email) {
        $st = $authDb->prepare('SELECT id FROM users WHERE email = ?'); $st->execute([$email]);
        if ($st->fetch()) send_json(409, ['error' => 'An account with this email already exists.']);
    }
    if ($phone) {
        $st = $authDb->prepare('SELECT id FROM users WHERE phone = ?'); $st->execute([$phone]);
        if ($st->fetch()) send_json(409, ['error' => 'An account with this phone already exists.']);
    }
    $userId = uid('usr'); $ts = now_iso();
    $authDb->prepare('INSERT INTO users (id, name, email, phone, password_hash, account_status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        ->execute([$userId, $name, $email, $phone, hash_password($password), 'ACTIVE', $ts]);
    $roleId = $authDb->query("SELECT id FROM roles WHERE role_name = 'Customer'")->fetchColumn();
    if ($roleId) $authDb->prepare('INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)')->execute([$userId, $roleId]);
    $rawToken = bin2hex(random_bytes(32));
    $exp = gmdate('Y-m-d\TH:i:s\Z', time() + 7 * 86400);
    $authDb->prepare('INSERT INTO login_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
        ->execute([uid('ses'), $userId, hash('sha256', $rawToken), $exp, $ts]);
    write_security_log($authDb, $userId, 'REGISTER_SUCCESS');
    setcookie(SESSION_COOKIE, $rawToken, ['expires' => time() + 7 * 86400, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
    send_json(201, ['ok' => true, 'user' => ['id' => $userId, 'name' => $name, 'email' => $email, 'phone' => $phone, 'roles' => ['Customer']]]);
}

if ($uriPath === '/api/auth/login' && $method === 'POST') {
    $body = read_json_body();
    $identifier = trim((string)($body['identifier'] ?? ''));
    $password = (string)($body['password'] ?? '');
    if (!$identifier || !$password) send_json(400, ['error' => 'Identifier and password are required.']);

    $cutoff = gmdate('Y-m-d\TH:i:s\Z', time() - 900);
    $fSt = $authDb->prepare("SELECT COUNT(*) FROM login_attempts WHERE identifier = ? AND status = 'FAILED' AND attempted_at >= ?");
    $fSt->execute([strtolower($identifier), $cutoff]);
    if ((int)$fSt->fetchColumn() >= 5) send_json(429, ['error' => 'Too many failed attempts. Please try again in 15 minutes.']);

    $uSt = $authDb->prepare('SELECT * FROM users WHERE LOWER(email) = ? OR phone = ?');
    $uSt->execute([strtolower($identifier), $identifier]);
    $user = $uSt->fetch();
    if (!$user || !verify_password($password, $user['password_hash'])) {
        $authDb->prepare('INSERT INTO login_attempts (identifier, ip_address, status, attempted_at) VALUES (?, ?, ?, ?)')->execute([strtolower($identifier), client_ip(), 'FAILED', now_iso()]);
        write_security_log($authDb, $user['id'] ?? null, 'LOGIN_FAILED', $identifier);
        send_json(401, ['error' => 'Invalid credentials.']);
    }
    if ($user['account_status'] !== 'ACTIVE') send_json(403, ['error' => 'Account is deactivated.']);

    $ts = now_iso();
    $authDb->prepare('UPDATE users SET last_login_at = ? WHERE id = ?')->execute([$ts, $user['id']]);
    $authDb->prepare('INSERT INTO login_attempts (identifier, ip_address, status, attempted_at) VALUES (?, ?, ?, ?)')->execute([strtolower($identifier), client_ip(), 'SUCCESS', $ts]);
    $rawToken = bin2hex(random_bytes(32));
    $exp = gmdate('Y-m-d\TH:i:s\Z', time() + 7 * 86400);
    $authDb->prepare('INSERT INTO login_sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)')
        ->execute([uid('ses'), $user['id'], hash('sha256', $rawToken), $exp, $ts]);
    $rSt = $authDb->prepare('SELECT r.role_name FROM roles r JOIN user_roles ur ON ur.role_id = r.id WHERE ur.user_id = ?');
    $rSt->execute([$user['id']]);
    $roles = array_map(fn($r) => $r['role_name'], $rSt->fetchAll());
    write_security_log($authDb, $user['id'], 'LOGIN_SUCCESS');
    setcookie(SESSION_COOKIE, $rawToken, ['expires' => time() + 7 * 86400, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
    send_json(200, ['ok' => true, 'user' => ['id' => $user['id'], 'name' => $user['name'], 'email' => $user['email'], 'phone' => $user['phone'], 'roles' => $roles]]);
}

if ($uriPath === '/api/auth/logout' && $method === 'POST') {
    $user = get_session_user($authDb);
    if ($user) {
        $authDb->prepare('UPDATE login_sessions SET revoked_at = ? WHERE id = ?')->execute([now_iso(), $user['sessionId']]);
        write_security_log($authDb, $user['id'], 'LOGOUT');
    }
    setcookie(SESSION_COOKIE, '', ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
    send_json(200, ['ok' => true]);
}

if ($uriPath === '/api/auth/me' && $method === 'GET') {
    $user = get_session_user($authDb);
    send_json(200, ['user' => $user ? ['id' => $user['id'], 'name' => $user['name'], 'email' => $user['email'], 'phone' => $user['phone'], 'roles' => $user['roles']] : null]);
}

if ($uriPath === '/api/account/orders' && $method === 'GET') {
    $user = get_session_user($authDb);
    if (!$user) send_json(401, ['error' => 'Authentication required.']);
    $normPhone = normalize_phone($user['phone'] ?? '');
    $all = $storeDb->query('SELECT * FROM orders ORDER BY created_at DESC')->fetchAll();
    $matched = array_values(array_filter($all, fn($o) => $o['auth_user_id'] === $user['id'] || ($normPhone && normalize_phone($o['phone']) === $normPhone)));
    foreach ($matched as &$o) {
        $iSt = $storeDb->prepare('SELECT * FROM order_items WHERE order_id = ?');
        $iSt->execute([$o['id']]);
        $o['items'] = $iSt->fetchAll();
    }
    send_json(200, ['orders' => $matched]);
}

// --- ADMIN ROUTES ---
if (str_starts_with($uriPath, '/api/admin')) {
    $user = get_session_user($authDb);
    if (!$user) send_json(401, ['error' => 'Admin sign-in required.']);
    if (!is_admin($user)) send_json(403, ['error' => 'Admin permission required.']);

    if ($uriPath === '/api/admin/overview' && $method === 'GET') {
        $orders = $storeDb->query('SELECT * FROM orders ORDER BY created_at DESC')->fetchAll();
        $nonCancel = array_filter($orders, fn($o) => $o['order_status'] !== 'Cancelled');
        $rev = array_sum(array_map(fn($o) => (float)$o['total_amount_bdt'], $nonCancel));
        $pend = count(array_filter($orders, fn($o) => !in_array($o['order_status'], ['Delivered', 'Cancelled'], true)));
        $actProd = (int)$storeDb->query("SELECT COUNT(*) FROM products WHERE product_status = 'ACTIVE'")->fetchColumn();
        $low = $storeDb->query("SELECT ps.*, p.title as product_title, p.low_stock_threshold FROM product_sizes ps JOIN products p ON p.id = ps.product_id WHERE p.product_status = 'ACTIVE' AND ps.stock_qty <= p.low_stock_threshold ORDER BY ps.stock_qty ASC LIMIT 12")->fetchAll();
        $news = (int)$storeDb->query('SELECT COUNT(*) FROM newsletter_subscribers')->fetchColumn();
        $uCount = (int)$authDb->query('SELECT COUNT(*) FROM users')->fetchColumn();
        $phones = array_unique(array_filter(array_map(fn($o) => normalize_phone($o['phone']), $orders)));
        $series = [];
        for ($i = 6; $i >= 0; $i--) {
            $day = gmdate('Y-m-d', time() - $i * 86400);
            $dOrd = array_filter($nonCancel, fn($o) => str_starts_with((string)$o['created_at'], $day));
            $series[] = ['date' => $day, 'label' => substr($day, 5), 'orders' => count($dOrd), 'revenue' => array_sum(array_map(fn($o) => (float)$o['total_amount_bdt'], $dOrd))];
        }
        send_json(200, [
            'kpis' => ['totalRevenue' => $rev, 'totalOrders' => count($orders), 'pendingOrders' => $pend, 'activeProducts' => $actProd, 'lowStockCount' => count($low), 'customersCount' => max(count($phones), $uCount), 'newsletterCount' => $news],
            'series' => $series, 'recentOrders' => array_slice($orders, 0, 8), 'lowStock' => $low,
        ]);
    }

    if ($uriPath === '/api/admin/orders' && $method === 'GET') {
        $status = $_GET['status'] ?? '';
        $q = strtolower(trim((string)($_GET['q'] ?? '')));
        $sql = 'SELECT * FROM orders WHERE 1=1'; $params = [];
        if ($status !== '') { $sql .= ' AND order_status = ?'; $params[] = $status; }
        if ($q !== '') { $sql .= ' AND (LOWER(order_number) LIKE ? OR LOWER(customer_name) LIKE ? OR phone LIKE ?)'; array_push($params, "%$q%", "%$q%", "%$q%"); }
        $sql .= ' ORDER BY created_at DESC';
        $st = $storeDb->prepare($sql); $st->execute($params);
        send_json(200, ['orders' => $st->fetchAll(), 'stages' => ORDER_STAGES]);
    }

    if (preg_match('#^/api/admin/orders/([^/]+)$#', $uriPath, $m) && $method === 'GET') {
        $id = $m[1];
        $st = $storeDb->prepare('SELECT * FROM orders WHERE id = ?'); $st->execute([$id]); $order = $st->fetch();
        if (!$order) send_json(404, ['error' => 'Order not found.']);
        $iSt = $storeDb->prepare('SELECT * FROM order_items WHERE order_id = ?'); $iSt->execute([$id]);
        $hSt = $storeDb->prepare('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY id ASC'); $hSt->execute([$id]);
        $pSt = $storeDb->prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC'); $pSt->execute([$id]);
        send_json(200, ['order' => $order, 'items' => $iSt->fetchAll(), 'history' => $hSt->fetchAll(), 'payments' => $pSt->fetchAll(), 'stages' => ORDER_STAGES]);
    }

    if (preg_match('#^/api/admin/orders/([^/]+)$#', $uriPath, $m) && $method === 'PATCH') {
        $id = $m[1]; $body = read_json_body();
        $st = $storeDb->prepare('SELECT * FROM orders WHERE id = ?'); $st->execute([$id]); $order = $st->fetch();
        if (!$order) send_json(404, ['error' => 'Order not found.']);
        $newStatus = !empty($body['orderStatus']) && in_array($body['orderStatus'], ORDER_STAGES, true) ? $body['orderStatus'] : $order['order_status'];
        $notes = array_key_exists('internalNotes', $body) ? (string)$body['internalNotes'] : $order['internal_notes'];
        $note = trim((string)($body['note'] ?? ''));
        $ts = now_iso();
        $storeDb->prepare('UPDATE orders SET order_status = ?, internal_notes = ?, updated_at = ? WHERE id = ?')->execute([$newStatus, $notes, $ts, $id]);
        if ($newStatus !== $order['order_status'] || $note !== '') {
            $storeDb->prepare('INSERT INTO order_status_history (order_id, previous_status, new_status, note, changed_by_auth_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
                ->execute([$id, $order['order_status'], $newStatus, $note ?: "Status updated to $newStatus", $user['id'], $ts]);
        }
        $uSt = $storeDb->prepare('SELECT * FROM products WHERE id = ?'); $uSt->execute([$id]);
        $updated = serialize_products($storeDb, [$uSt->fetch()])[0];
        send_json(200, ['ok' => true, 'product' => $updated]);
    }

    if (preg_match('#^/api/admin/orders/([^/]+)/verify-payment$#', $uriPath, $m) && $method === 'POST') {
        $id = $m[1]; $body = read_json_body();
        $ps = in_array($body['paymentStatus'] ?? '', ['PAID', 'PARTIAL_PAID', 'FAILED', 'REFUNDED'], true) ? $body['paymentStatus'] : null;
        if (!$ps) send_json(400, ['error' => 'Invalid paymentStatus.']);
        $st = $storeDb->prepare('SELECT * FROM orders WHERE id = ?'); $st->execute([$id]); $order = $st->fetch();
        if (!$order) send_json(404, ['error' => 'Order not found.']);
        $verified = $ps === 'PAID' ? 1 : 0;
        $newOrdStatus = $verified && $order['order_status'] === 'Order Received' ? 'Confirmed' : $order['order_status'];
        $tx = trim((string)($body['transactionId'] ?? '')) ?: null;
        $ts = now_iso();
        $storeDb->prepare('UPDATE orders SET payment_status = ?, order_status = ?, updated_at = ? WHERE id = ?')->execute([$ps, $newOrdStatus, $ts, $id]);
        $pSt = $storeDb->prepare('SELECT * FROM payments WHERE order_id = ? ORDER BY created_at DESC LIMIT 1'); $pSt->execute([$id]); $pay = $pSt->fetch();
        if ($pay) {
            $storeDb->prepare('UPDATE payments SET payment_status = ?, verified_server_side = ?, transaction_id = COALESCE(?, transaction_id), updated_at = ? WHERE id = ?')
                ->execute([$ps, $verified, $tx, $ts, $pay['id']]);
        }
        $storeDb->prepare('INSERT INTO order_status_history (order_id, previous_status, new_status, note, changed_by_auth_user_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
            ->execute([$id, $order['order_status'], $newOrdStatus, "Payment verified server-side as $ps" . ($tx ? " ($tx)" : ''), $user['id'], $ts]);
        write_security_log($authDb, $user['id'], "PAYMENT_VERIFIED_{$ps}_{$order['order_number']}");
        if ($verified) {
            $eid = $order['purchase_event_id'] ?: "ORDER_{$order['order_number']}_PURCHASE";
            $chk = $storeDb->prepare('SELECT id FROM meta_event_logs WHERE event_id = ?'); $chk->execute([$eid]);
            if (!$chk->fetch()) {
                log_meta_event($storeDb, 'Purchase', $eid, $order['order_number'], 'SERVER_CAPI_SIMULATED', 'RECORDED', ['value' => (float)$order['total_amount_bdt'], 'currency' => 'BDT', 'verified' => true]);
            }
        }
        send_json(200, ['ok' => true, 'paymentStatus' => $ps, 'verifiedServerSide' => (bool)$verified, 'orderStatus' => $newOrdStatus]);
    }

    if ($uriPath === '/api/admin/products' && $method === 'GET') {
        send_json(200, ['products' => serialize_products($storeDb, $storeDb->query('SELECT * FROM products ORDER BY created_at DESC')->fetchAll())]);
    }

    if ($uriPath === '/api/admin/products' && $method === 'POST') {
        $body = read_json_body();
        if (empty($body['title']) || empty($body['categoryId'])) send_json(400, ['error' => 'Title and categoryId are required.']);
        $id = uid('prd'); $slug = slugify((string)($body['slug'] ?? $body['title']));
        $chk = $storeDb->prepare('SELECT id FROM products WHERE slug = ?'); $chk->execute([$slug]);
        if ($chk->fetch()) $slug .= '-' . substr((string)time(), -4);
        $ts = now_iso();
        $sizes = !empty($body['sizes']) && is_array($body['sizes']) ? $body['sizes'] : [['usSize' => '6', 'diameterMm' => 16.51, 'stockQty' => 10], ['usSize' => '7', 'diameterMm' => 17.35, 'stockQty' => 12], ['usSize' => '8', 'diameterMm' => 18.19, 'stockQty' => 10]];
        $tot = array_sum(array_map(fn($s) => (int)($s['stockQty'] ?? 0), $sizes));
        $storeDb->prepare("INSERT INTO products (id, title, slug, subtitle, description, material, delivery_info, price_bdt, previous_price_bdt, discount_percent, is_customizable, allow_engraved_name, allow_special_date, allow_short_message, allow_fingerprint, allow_reference_image, allow_additional_notes, allow_backorder, low_stock_threshold, product_status, is_best_seller, is_new_arrival, category_id, total_stock, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            ->execute([$id, trim((string)$body['title']), $slug, $body['subtitle'] ?? null, (string)($body['description'] ?? 'Crafted by INARA.'), (string)($body['material'] ?? '925 Sterling Silver'), (string)($body['deliveryInfo'] ?? 'Delivered within 2-5 business days across Bangladesh'), (float)($body['priceBdt'] ?? 1500), !empty($body['previousPriceBdt']) ? (float)$body['previousPriceBdt'] : null, !empty($body['discountPercent']) ? (int)$body['discountPercent'] : null, !empty($body['isCustomizable']) ? 1 : 0, !empty($body['allowEngravedName']) ? 1 : 0, !empty($body['allowSpecialDate']) ? 1 : 0, !empty($body['allowShortMessage']) ? 1 : 0, !empty($body['allowFingerprint']) ? 1 : 0, !empty($body['allowReferenceImage']) ? 1 : 0, ($body['allowAdditionalNotes'] ?? true) ? 1 : 0, !empty($body['allowBackorder']) ? 1 : 0, (int)($body['lowStockThreshold'] ?? 5), $body['productStatus'] ?? 'ACTIVE', !empty($body['isBestSeller']) ? 1 : 0, !empty($body['isNewArrival']) ? 1 : 0, $body['categoryId'], $tot, $ts, $ts]);
        $storeDb->prepare('INSERT INTO product_images (id, product_id, url, alt_text, sort_order) VALUES (?, ?, ?, ?, 1)')->execute([uid('img'), $id, (string)($body['imageUrl'] ?? '/images/catalog/minimalist-rings.svg'), (string)$body['title']]);
        foreach ($sizes as $idx => $s) {
            $storeDb->prepare('INSERT INTO product_sizes (id, product_id, us_size, diameter_mm, stock_qty, sort_order) VALUES (?, ?, ?, ?, ?, ?)')->execute([uid('sz'), $id, (string)$s['usSize'], $s['diameterMm'] ?? null, (int)($s['stockQty'] ?? 0), $idx + 1]);
        }
        $vars = !empty($body['variants']) && is_array($body['variants']) ? $body['variants'] : [['name' => 'Polished Silver', 'sku' => 'INR-' . substr((string)time(), -4), 'priceDeltaBdt' => 0, 'stockQty' => $tot]];
        foreach ($vars as $v) {
            $storeDb->prepare('INSERT INTO product_variants (id, product_id, name, sku, price_delta_bdt, stock_qty, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)')->execute([uid('var'), $id, (string)$v['name'], (string)($v['sku'] ?? 'INR-SKU'), (float)($v['priceDeltaBdt'] ?? 0), (int)($v['stockQty'] ?? 10)]);
        }
        $cSt = $storeDb->prepare('SELECT * FROM products WHERE id = ?'); $cSt->execute([$id]);
        $created = serialize_products($storeDb, [$cSt->fetch()])[0];
        send_json(201, ['ok' => true, 'id' => $id, 'slug' => $slug, 'product' => $created]);
    }

    if (preg_match('#^/api/admin/products/([^/]+)$#', $uriPath, $m) && $method === 'PUT') {
        $id = $m[1]; $body = read_json_body();
        $st = $storeDb->prepare('SELECT * FROM products WHERE id = ?'); $st->execute([$id]); $ex = $st->fetch();
        if (!$ex) send_json(404, ['error' => 'Product not found.']);
        $storeDb->prepare('UPDATE products SET title=?, subtitle=?, description=?, material=?, price_bdt=?, previous_price_bdt=?, discount_percent=?, is_customizable=?, allow_engraved_name=?, allow_special_date=?, allow_short_message=?, allow_fingerprint=?, allow_reference_image=?, allow_backorder=?, product_status=?, is_best_seller=?, is_new_arrival=?, category_id=?, updated_at=? WHERE id=?')
            ->execute([
                (string)($body['title'] ?? $ex['title']),
                array_key_exists('subtitle', $body) ? $body['subtitle'] : $ex['subtitle'],
                (string)($body['description'] ?? $ex['description']),
                (string)($body['material'] ?? $ex['material']),
                (float)($body['priceBdt'] ?? $ex['price_bdt']),
                array_key_exists('previousPriceBdt', $body) ? ($body['previousPriceBdt'] ? (float)$body['previousPriceBdt'] : null) : $ex['previous_price_bdt'],
                array_key_exists('discountPercent', $body) ? ($body['discountPercent'] ? (int)$body['discountPercent'] : null) : $ex['discount_percent'],
                array_key_exists('isCustomizable', $body) ? ($body['isCustomizable'] ? 1 : 0) : $ex['is_customizable'],
                array_key_exists('allowEngravedName', $body) ? ($body['allowEngravedName'] ? 1 : 0) : $ex['allow_engraved_name'],
                array_key_exists('allowSpecialDate', $body) ? ($body['allowSpecialDate'] ? 1 : 0) : $ex['allow_special_date'],
                array_key_exists('allowShortMessage', $body) ? ($body['allowShortMessage'] ? 1 : 0) : $ex['allow_short_message'],
                array_key_exists('allowFingerprint', $body) ? ($body['allowFingerprint'] ? 1 : 0) : $ex['allow_fingerprint'],
                array_key_exists('allowReferenceImage', $body) ? ($body['allowReferenceImage'] ? 1 : 0) : $ex['allow_reference_image'],
                array_key_exists('allowBackorder', $body) ? ($body['allowBackorder'] ? 1 : 0) : $ex['allow_backorder'],
                (string)($body['productStatus'] ?? $ex['product_status']),
                array_key_exists('isBestSeller', $body) ? ($body['isBestSeller'] ? 1 : 0) : $ex['is_best_seller'],
                array_key_exists('isNewArrival', $body) ? ($body['isNewArrival'] ? 1 : 0) : $ex['is_new_arrival'],
                (string)($body['categoryId'] ?? $ex['category_id']),
                now_iso(), $id
            ]);
        if (!empty($body['imageUrl'])) {
            $im = $storeDb->prepare('SELECT id FROM product_images WHERE product_id = ? ORDER BY sort_order ASC LIMIT 1'); $im->execute([$id]); $imId = $im->fetchColumn();
            if ($imId) $storeDb->prepare('UPDATE product_images SET url = ? WHERE id = ?')->execute([(string)$body['imageUrl'], $imId]);
            else $storeDb->prepare('INSERT INTO product_images (id, product_id, url, alt_text, sort_order) VALUES (?, ?, ?, ?, 1)')->execute([uid('img'), $id, (string)$body['imageUrl'], (string)($body['title'] ?? $ex['title'])]);
        }
        $uSt = $storeDb->prepare('SELECT * FROM products WHERE id = ?'); $uSt->execute([$id]);
        $updated = serialize_products($storeDb, [$uSt->fetch()])[0];
        send_json(200, ['ok' => true, 'product' => $updated]);
    }

    if (preg_match('#^/api/admin/products/([^/]+)/duplicate$#', $uriPath, $m) && $method === 'POST') {
        $id = $m[1];
        $st = $storeDb->prepare('SELECT * FROM products WHERE id = ?'); $st->execute([$id]); $src = $st->fetch();
        if (!$src) send_json(404, ['error' => 'Product not found.']);
        $newId = uid('prd'); $newSlug = $src['slug'] . '-copy-' . substr((string)time(), -4); $ts = now_iso();
        $storeDb->prepare("INSERT INTO products (id, title, slug, subtitle, description, material, delivery_info, price_bdt, previous_price_bdt, discount_percent, is_customizable, allow_engraved_name, allow_special_date, allow_short_message, allow_fingerprint, allow_reference_image, allow_additional_notes, allow_backorder, low_stock_threshold, product_status, is_best_seller, is_new_arrival, category_id, total_stock, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'DRAFT', ?, ?, ?, ?, ?, ?)")
            ->execute([$newId, $src['title'] . ' (Copy)', $newSlug, $src['subtitle'], $src['description'], $src['material'], $src['delivery_info'], $src['price_bdt'], $src['previous_price_bdt'], $src['discount_percent'], $src['is_customizable'], $src['allow_engraved_name'], $src['allow_special_date'], $src['allow_short_message'], $src['allow_fingerprint'], $src['allow_reference_image'], $src['allow_additional_notes'], $src['allow_backorder'], $src['low_stock_threshold'], $src['is_best_seller'], $src['is_new_arrival'], $src['category_id'], $src['total_stock'], $ts, $ts]);
        send_json(201, ['ok' => true, 'id' => $newId]);
    }

    if (preg_match('#^/api/admin/products/([^/]+)$#', $uriPath, $m) && $method === 'DELETE') {
        $storeDb->prepare("UPDATE products SET product_status = 'ARCHIVED', updated_at = ? WHERE id = ?")->execute([now_iso(), $m[1]]);
        $uSt = $storeDb->prepare('SELECT * FROM products WHERE id = ?'); $uSt->execute([$id]);
        $updated = serialize_products($storeDb, [$uSt->fetch()])[0];
        send_json(200, ['ok' => true, 'product' => $updated]);
    }

    if (($uriPath === '/api/admin/uploads/product' || $uriPath === '/api/admin/uploads/banner') && $method === 'POST') {
        $body = read_json_body();
        $saved = save_base64_image($body['dataBase64'] ?? '', $body['filename'] ?? '', $UPLOADS_PRODUCTS_DIR, '/uploads/products');
        if (!$saved['ok']) send_json(400, ['error' => $saved['error']]);
        send_json(201, ['ok' => true, 'url' => $saved['url'], 'originalName' => $saved['originalName']]);
    }

    if ($uriPath === '/api/admin/inventory' && $method === 'GET') {
        $sizes = $storeDb->query("SELECT ps.*, p.title as product_title, p.slug as product_slug, p.allow_backorder, p.low_stock_threshold FROM product_sizes ps JOIN products p ON p.id = ps.product_id WHERE p.product_status != 'ARCHIVED' ORDER BY ps.stock_qty ASC, p.title ASC")->fetchAll();
        $movements = $storeDb->query('SELECT m.*, p.title as product_title FROM inventory_movements m LEFT JOIN products p ON p.id = m.product_id ORDER BY m.id DESC LIMIT 30')->fetchAll();
        send_json(200, ['sizes' => $sizes, 'movements' => $movements]);
    }

    if ($uriPath === '/api/admin/inventory/adjust' && $method === 'POST') {
        $body = read_json_body();
        $sizeId = (string)($body['sizeId'] ?? ''); $chg = (int)($body['changeQty'] ?? 0); $reason = substr((string)($body['reason'] ?? 'MANUAL_ADJUSTMENT'), 0, 120);
        if (!$sizeId || $chg === 0) send_json(400, ['error' => 'sizeId and non-zero changeQty required.']);
        $st = $storeDb->prepare('SELECT * FROM product_sizes WHERE id = ?'); $st->execute([$sizeId]); $sz = $st->fetch();
        if (!$sz) send_json(404, ['error' => 'Size record not found.']);
        $newQty = max(0, (int)$sz['stock_qty'] + $chg); $delta = $newQty - (int)$sz['stock_qty']; $ts = now_iso();
        $storeDb->prepare('UPDATE product_sizes SET stock_qty = ? WHERE id = ?')->execute([$newQty, $sizeId]);
        $tSt = $storeDb->prepare('SELECT COALESCE(SUM(stock_qty),0) FROM product_sizes WHERE product_id = ?'); $tSt->execute([$sz['product_id']]); $tot = (int)$tSt->fetchColumn();
        $storeDb->prepare('UPDATE products SET total_stock = ?, updated_at = ? WHERE id = ?')->execute([$tot, $ts, $sz['product_id']]);
        $storeDb->prepare('INSERT INTO inventory_movements (product_id, size_label, change_qty, reason, reference_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')->execute([$sz['product_id'], $sz['us_size'], $delta, $reason, $user['id'], $ts]);
        send_json(200, ['ok' => true, 'newQty' => $newQty, 'totalStock' => $tot]);
    }

    if ($uriPath === '/api/admin/categories' && $method === 'GET') {
        send_json(200, ['categories' => $storeDb->query('SELECT * FROM categories ORDER BY sort_order ASC')->fetchAll()]);
    }
    if ($uriPath === '/api/admin/categories' && $method === 'POST') {
        $body = read_json_body(); $name = trim((string)($body['name'] ?? ''));
        if (!$name) send_json(400, ['error' => 'Category name required.']);
        $id = uid('cat'); $slug = slugify((string)($body['slug'] ?? $name));
        $storeDb->prepare('INSERT INTO categories (id, name, slug, description, image_url, sort_order, is_active) VALUES (?, ?, ?, ?, ?, ?, 1)')
            ->execute([$id, $name, $slug, (string)($body['description'] ?? ''), (string)($body['imageUrl'] ?? '/images/catalog/minimalist-rings.svg'), (int)($body['sortOrder'] ?? 9)]);
        send_json(201, ['ok' => true, 'id' => $id]);
    }
    if (preg_match('#^/api/admin/categories/([^/]+)$#', $uriPath, $m) && $method === 'DELETE') {
        $storeDb->prepare('UPDATE categories SET is_active = 0 WHERE id = ?')->execute([$m[1]]);
        $uSt = $storeDb->prepare('SELECT * FROM products WHERE id = ?'); $uSt->execute([$id]);
        $updated = serialize_products($storeDb, [$uSt->fetch()])[0];
        send_json(200, ['ok' => true, 'product' => $updated]);
    }

    if ($uriPath === '/api/admin/coupons' && $method === 'GET') {
        send_json(200, ['coupons' => $storeDb->query('SELECT * FROM coupons ORDER BY created_at DESC')->fetchAll()]);
    }
    if ($uriPath === '/api/admin/coupons' && $method === 'POST') {
        $body = read_json_body(); $code = strtoupper(trim((string)($body['code'] ?? '')));
        if (!$code) send_json(400, ['error' => 'Coupon code required.']);
        $id = uid('cpn');
        $storeDb->prepare('INSERT INTO coupons (id, code, discount_type, discount_value, min_order_bdt, max_discount_bdt, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)')
            ->execute([$id, $code, ($body['discountType'] ?? '') === 'FIXED' ? 'FIXED' : 'PERCENT', (float)($body['discountValue'] ?? 10), (float)($body['minOrderBdt'] ?? 0), !empty($body['maxDiscountBdt']) ? (float)$body['maxDiscountBdt'] : null, now_iso()]);
        send_json(201, ['ok' => true, 'id' => $id]);
    }
    if (preg_match('#^/api/admin/coupons/([^/]+)$#', $uriPath, $m) && $method === 'PATCH') {
        $body = read_json_body();
        $storeDb->prepare('UPDATE coupons SET is_active = ? WHERE id = ?')->execute(!empty($body['isActive']) ? 1 : 0, $m[1]);
        $uSt = $storeDb->prepare('SELECT * FROM products WHERE id = ?'); $uSt->execute([$id]);
        $updated = serialize_products($storeDb, [$uSt->fetch()])[0];
        send_json(200, ['ok' => true, 'product' => $updated]);
    }

    if ($uriPath === '/api/admin/customers' && $method === 'GET') {
        $authUsers = $authDb->query('SELECT id, name, email, phone, account_status, created_at FROM users ORDER BY created_at DESC')->fetchAll();
        $orders = $storeDb->query('SELECT auth_user_id, customer_name, phone, email, district, total_amount_bdt, order_status, created_at FROM orders')->fetchAll();
        $map = [];
        foreach ($orders as $o) {
            $k = normalize_phone($o['phone']) ?: ($o['email'] ?: $o['customer_name']);
            if (!isset($map[$k])) {
                $map[$k] = ['key' => $k, 'name' => $o['customer_name'], 'phone' => $o['phone'], 'email' => $o['email'], 'district' => $o['district'], 'ordersCount' => 0, 'totalSpentBdt' => 0, 'lastOrderAt' => $o['created_at'], 'registeredAccount' => false];
            }
            $map[$k]['ordersCount'] += 1;
            if ($o['order_status'] !== 'Cancelled') $map[$k]['totalSpentBdt'] += (float)$o['total_amount_bdt'];
            if ($o['created_at'] > $map[$k]['lastOrderAt']) $map[$k]['lastOrderAt'] = $o['created_at'];
        }
        foreach ($authUsers as $u) {
            $k = normalize_phone($u['phone'] ?? '') ?: ($u['email'] ?: $u['id']);
            if (!isset($map[$k])) {
                $map[$k] = ['key' => $k, 'name' => $u['name'], 'phone' => $u['phone'] ?: '—', 'email' => $u['email'] ?: '—', 'district' => '—', 'ordersCount' => 0, 'totalSpentBdt' => 0, 'lastOrderAt' => null, 'registeredAccount' => true];
            } else {
                $map[$k]['registeredAccount'] = true;
            }
        }
        send_json(200, ['customers' => array_values($map)]);
    }

    if ($uriPath === '/api/admin/reviews' && $method === 'GET') {
        send_json(200, ['reviews' => $storeDb->query('SELECT r.*, p.title as product_title FROM reviews r LEFT JOIN products p ON p.id = r.product_id ORDER BY r.created_at DESC')->fetchAll()]);
    }
    if (preg_match('#^/api/admin/reviews/([^/]+)$#', $uriPath, $m) && $method === 'PATCH') {
        $body = read_json_body();
        $st = in_array($body['approvalStatus'] ?? '', ['APPROVED', 'REJECTED', 'PENDING'], true) ? $body['approvalStatus'] : null;
        if (!$st) send_json(400, ['error' => 'Invalid approvalStatus.']);
        $storeDb->prepare('UPDATE reviews SET approval_status = ?, featured = ? WHERE id = ?')->execute([$st, !empty($body['featured']) ? 1 : 0, $m[1]]);
        $uSt = $storeDb->prepare('SELECT * FROM products WHERE id = ?'); $uSt->execute([$id]);
        $updated = serialize_products($storeDb, [$uSt->fetch()])[0];
        send_json(200, ['ok' => true, 'product' => $updated]);
    }

    if ($uriPath === '/api/admin/marketing' && $method === 'GET') {
        $mkt = $storeDb->query("SELECT * FROM marketing_config WHERE id = 'default'")->fetch();
        $logs = $storeDb->query('SELECT * FROM meta_event_logs ORDER BY id DESC LIMIT 40')->fetchAll();
        $tok = $mkt['capi_access_token'] ?? '';
        send_json(200, [
            'config' => [
                'pixelId' => $mkt['pixel_id'] ?? '',
                'capiEnabled' => (bool)($mkt['capi_enabled'] ?? false),
                'hasCapiToken' => $tok !== '',
                'capiTokenMasked' => $tok !== '' ? (substr($tok, 0, 4) . '••••' . substr($tok, -4)) : '',
                'testEventCode' => $mkt['test_event_code'] ?? '',
                'codPurchaseTrigger' => $mkt['cod_purchase_trigger'] ?? 'ORDER_CREATED',
                'trackPageview' => (bool)($mkt['track_pageview'] ?? true),
                'trackViewcontent' => (bool)($mkt['track_viewcontent'] ?? true),
                'trackSearch' => (bool)($mkt['track_search'] ?? true),
                'trackAddtowishlist' => (bool)($mkt['track_addtowishlist'] ?? true),
                'trackAddtocart' => (bool)($mkt['track_addtocart'] ?? true),
                'trackInitiatecheckout' => (bool)($mkt['track_initiatecheckout'] ?? true),
                'trackAddpaymentinfo' => (bool)($mkt['track_addpaymentinfo'] ?? true),
                'trackPurchase' => (bool)($mkt['track_purchase'] ?? true),
            ],
            'logs' => $logs
        ]);
    }
    if ($uriPath === '/api/admin/marketing' && $method === 'PUT') {
        $body = read_json_body();
        $ex = $storeDb->query("SELECT * FROM marketing_config WHERE id = 'default'")->fetch();
        $tok = !empty($body['capiAccessToken']) ? trim((string)$body['capiAccessToken']) : ($ex['capi_access_token'] ?? '');
        $storeDb->prepare("UPDATE marketing_config SET pixel_id=?, capi_enabled=?, capi_access_token=?, test_event_code=?, cod_purchase_trigger=?, track_pageview=?, track_viewcontent=?, track_search=?, track_addtowishlist=?, track_addtocart=?, track_initiatecheckout=?, track_addpaymentinfo=?, track_purchase=?, updated_at=? WHERE id='default'")
            ->execute([
                trim((string)($body['pixelId'] ?? ($ex['pixel_id'] ?? ''))),
                !empty($body['capiEnabled']) ? 1 : 0, $tok,
                trim((string)($body['testEventCode'] ?? ($ex['test_event_code'] ?? ''))),
                ($body['codPurchaseTrigger'] ?? '') === 'DELIVERED_OR_PAID' ? 'DELIVERED_OR_PAID' : 'ORDER_CREATED',
                ($body['trackPageview'] ?? true) ? 1 : 0, ($body['trackViewcontent'] ?? true) ? 1 : 0,
                ($body['trackSearch'] ?? true) ? 1 : 0, ($body['trackAddtowishlist'] ?? true) ? 1 : 0,
                ($body['trackAddtocart'] ?? true) ? 1 : 0, ($body['trackInitiatecheckout'] ?? true) ? 1 : 0,
                ($body['trackAddpaymentinfo'] ?? true) ? 1 : 0, ($body['trackPurchase'] ?? true) ? 1 : 0, now_iso()
            ]);
        $uSt = $storeDb->prepare('SELECT * FROM products WHERE id = ?'); $uSt->execute([$id]);
        $updated = serialize_products($storeDb, [$uSt->fetch()])[0];
        send_json(200, ['ok' => true, 'product' => $updated]);
    }
    if ($uriPath === '/api/admin/marketing/test-event' && $method === 'POST') {
        $eid = 'TEST_' . (int)(microtime(true) * 1000) . '_' . bin2hex(random_bytes(3));
        log_meta_event($storeDb, 'PageView', $eid, null, 'ADMIN_TEST', 'RECORDED', ['test' => true]);
        send_json(200, ['ok' => true, 'eventId' => $eid]);
    }

    if ($uriPath === '/api/admin/settings' && $method === 'GET') {
        send_json(200, ['settings' => get_settings_map($storeDb)]);
    }
    if ($uriPath === '/api/admin/settings' && $method === 'PUT') {
        $body = read_json_body();
        $ts = now_iso();
        $st = $storeDb->prepare('INSERT INTO site_settings (key, value_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at');
        foreach ($body as $k => $v) $st->execute([(string)$k, json_encode($v), $ts]);
        $uSt = $storeDb->prepare('SELECT * FROM products WHERE id = ?'); $uSt->execute([$id]);
        $updated = serialize_products($storeDb, [$uSt->fetch()])[0];
        send_json(200, ['ok' => true, 'product' => $updated]);
    }
}

send_json(404, ['error' => 'API endpoint not found.']);

