<?php
declare(strict_types=1);

$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$uriPath = rawurldecode($uriPath);

if (str_starts_with($uriPath, '/api/')) {
    require __DIR__ . '/php-api.php';
    return true;
}

if ($uriPath === '/' || $uriPath === '') {
    $uriPath = '/index.html';
} elseif ($uriPath === '/ring-sizer' || $uriPath === '/ring-sizer/') {
    $uriPath = '/ring-sizer/index.html';
}

$normalized = str_replace('\\', '/', $uriPath);
if (
    str_contains($normalized, '..') ||
    str_starts_with($normalized, '/data') ||
    str_starts_with($normalized, '/tests') ||
    str_ends_with($normalized, '.sqlite') ||
    str_ends_with($normalized, '.php') ||
    str_ends_with($normalized, '.mjs') ||
    str_ends_with($normalized, '.bat') ||
    str_starts_with(basename($normalized), '.')
) {
    http_response_code(403);
    echo 'Forbidden';
    return true;
}

$filePath = __DIR__ . $normalized;
if (!file_exists($filePath) || is_dir($filePath)) {
    if (!pathinfo($filePath, PATHINFO_EXTENSION) && file_exists($filePath . '.html')) {
        $filePath .= '.html';
    } else {
        http_response_code(404);
        echo 'Not found';
        return true;
    }
}

$ext = strtolower(pathinfo($filePath, PATHINFO_EXTENSION));
$mimes = [
    'html' => 'text/html; charset=utf-8',
    'css'  => 'text/css; charset=utf-8',
    'js'   => 'application/javascript; charset=utf-8',
    'mjs'  => 'application/javascript; charset=utf-8',
    'json' => 'application/json; charset=utf-8',
    'png'  => 'image/png',
    'jpg'  => 'image/jpeg',
    'jpeg' => 'image/jpeg',
    'webp' => 'image/webp',
    'svg'  => 'image/svg+xml',
    'ico'  => 'image/x-icon',
];

header('Content-Type: ' . ($mimes[$ext] ?? 'application/octet-stream'));
header('Cache-Control: no-cache');
readfile($filePath);
return true;

