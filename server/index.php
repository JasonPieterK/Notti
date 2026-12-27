<?php
// Notti sync server for shared hosting. PHP 7.2 or newer with pdo_sqlite.
// It only holds encrypted text. It cannot read pages or files.
declare(strict_types=1);
ini_set('display_errors', '0');

header('Access-Control-Allow-Origin: *'); // sign-in is a token in a header, never a cookie
header('Access-Control-Allow-Headers: apikey, authorization, content-type');
header('Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

function reply($body = null, int $status = 200)
{
    http_response_code($status);
    header('Content-Type: application/json');
    echo json_encode($body);
    exit;
}
function fail(int $status) { reply(['error' => $status], $status); }

set_exception_handler(function ($e) {
    error_log('notti: ' . $e->getMessage());
    fail(500);
});

$config = ['data' => '', 'from' => '', 'allow' => [], 'quota' => 1024 * 1024 * 1024];
if (is_file(__DIR__ . '/config.php')) $config = array_merge($config, require __DIR__ . '/config.php');

// ---- Data lives in the home folder, outside the website.
function dataDir(string $set): string
{
    if ($set === '') {
        $me = function_exists('posix_getpwuid') ? posix_getpwuid(posix_geteuid()) : null;
        $home = $me ? $me['dir'] : getenv('HOME');
        if (!$home) throw new RuntimeException('set "data" in config.php');
        $set = rtrim($home, '/') . '/notti-data';
    }
    if (!is_dir($set . '/files') && !mkdir($set . '/files', 0700, true)) throw new RuntimeException('cannot make ' . $set);
    if (!is_file($set . '/.htaccess')) file_put_contents($set . '/.htaccess', "Require all denied\n");
    return $set;
}
$dir = dataDir($config['data']);
$db = new PDO('sqlite:' . $dir . '/notti.db', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC]);
$db->exec('PRAGMA busy_timeout = 8000');
if (!$db->query("SELECT 1 FROM sqlite_master WHERE name = 'items'")->fetch()) {
    $db->exec('CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL);
        CREATE TABLE IF NOT EXISTS codes (email TEXT PRIMARY KEY, hash TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS sends (who TEXT NOT NULL, at INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions (access TEXT, access_expires INTEGER, refresh TEXT PRIMARY KEY, refresh_expires INTEGER, user_id TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS vaults (user_id TEXT PRIMARY KEY, salt TEXT NOT NULL, by_password TEXT NOT NULL, by_recovery TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS counter (n INTEGER NOT NULL);
        INSERT INTO counter SELECT 0 WHERE NOT EXISTS (SELECT 1 FROM counter);
        CREATE TABLE IF NOT EXISTS items (user_id TEXT NOT NULL, id TEXT NOT NULL, seq INTEGER NOT NULL, deleted INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (user_id, id));
        CREATE INDEX IF NOT EXISTS items_seq ON items (user_id, seq);');
}
function run(string $sql, array $args = []): PDOStatement
{
    global $db;
    $q = $db->prepare($sql);
    $q->execute($args);
    return $q;
}
/** One writer at a time, so no device can skip a seq that is still being saved. */
function locked(callable $work)
{
    global $db;
    $db->exec('BEGIN IMMEDIATE');
    try {
        $out = $work();
        $db->exec('COMMIT');
        return $out;
    } catch (Throwable $e) {
        $db->exec('ROLLBACK');
        throw $e;
    }
}

// ---- The request
$method = $_SERVER['REQUEST_METHOD'];
if ($method === 'OPTIONS') { http_response_code(204); exit; }
if (!preg_match('~/(auth|rest|storage)/v1/([^?]*)~', $_SERVER['REQUEST_URI'], $m)) fail(404);
$route = $method . ' ' . $m[1] . '/' . $m[2];

function body(): string
{
    $raw = file_get_contents('php://input');
    // A body cut off by the server's size limit must never be saved.
    if (isset($_SERVER['CONTENT_LENGTH']) && strlen($raw) < (int) $_SERVER['CONTENT_LENGTH']) fail(413);
    return $raw;
}
function input(): array
{
    $d = json_decode(body(), true);
    if (!is_array($d)) fail(400);
    return $d;
}
function text(array $d, string $k, int $max): string
{
    if (!isset($d[$k]) || !is_string($d[$k]) || $d[$k] === '' || strlen($d[$k]) > $max) fail(400);
    return $d[$k];
}
function token(): string
{
    $h = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
    return strpos($h, 'Bearer ') === 0 ? substr($h, 7) : '';
}
function secret(): string { return bin2hex(random_bytes(32)); }
function session(string $user, string $email, string $refresh = ''): array
{
    $access = secret();
    $now = time();
    if ($refresh === '') {
        $refresh = secret();
        run('INSERT INTO sessions VALUES (?, ?, ?, ?, ?)', [hash('sha256', $access), $now + 3600, hash('sha256', $refresh), $now + 90 * 86400, $user]);
    } else {
        run('UPDATE sessions SET access = ?, access_expires = ?, refresh_expires = ? WHERE refresh = ?', [hash('sha256', $access), $now + 3600, $now + 90 * 86400, hash('sha256', $refresh)]);
    }
    return ['access_token' => $access, 'refresh_token' => $refresh, 'expires_in' => 3600, 'user' => ['id' => $user, 'email' => $email]];
}
function email(array $d): string
{
    $e = strtolower(trim(text($d, 'email', 200)));
    if (!filter_var($e, FILTER_VALIDATE_EMAIL)) fail(400);
    return $e;
}

// ---- Sign in
if ($route === 'POST auth/otp') {
    $email = email(input());
    if ($config['allow'] && !in_array($email, array_map('strtolower', $config['allow']), true)) fail(403);
    $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
    locked(function () use ($email, $code) {
        $now = time();
        run('DELETE FROM sends WHERE at < ?', [$now - 3600]);
        // For each hour: one address, one network, everyone together.
        foreach (['e:' . $email => 5, 'i:' . ($_SERVER['REMOTE_ADDR'] ?? '') => 20, 'all' => 100] as $who => $most) {
            if ((int) run('SELECT COUNT(*) FROM sends WHERE who = ?', [$who])->fetchColumn() >= $most) {
                global $db;
                $db->exec('ROLLBACK');
                fail(429);
            }
            run('INSERT INTO sends VALUES (?, ?)', [$who, $now]);
        }
        run('INSERT OR REPLACE INTO codes VALUES (?, ?, ?, 0)', [$email, password_hash($code, PASSWORD_DEFAULT), $now + 600]);
    });
    $host = preg_replace('/[^a-z0-9.-]/i', '', $_SERVER['SERVER_NAME'] ?? 'localhost');
    $from = $config['from'] !== '' ? $config['from'] : 'noreply@' . preg_replace('/^www\./', '', $host);
    $sent = mail($email, "Notti code: $code", "Your Notti sign-in code is $code\n\nIt works for 10 minutes. If you did not ask for it, ignore this email.\n",
        "From: Notti <$from>\r\nContent-Type: text/plain; charset=utf-8");
    if (!$sent) throw new RuntimeException('mail() failed');
    reply(new stdClass());
}
if ($route === 'POST auth/verify') {
    $d = input();
    $email = email($d);
    $code = text($d, 'token', 10);
    $out = locked(function () use ($email, $code) {
        $row = run('SELECT * FROM codes WHERE email = ?', [$email])->fetch();
        if (!$row || $row['expires'] < time() || $row['tries'] >= 5) return null;
        if (!password_verify($code, $row['hash'])) {
            run('UPDATE codes SET tries = tries + 1 WHERE email = ?', [$email]);
            return null;
        }
        run('DELETE FROM codes WHERE email = ?', [$email]);
        run('INSERT OR IGNORE INTO users VALUES (?, ?)', [bin2hex(random_bytes(16)), $email]);
        run('DELETE FROM sessions WHERE refresh_expires < ?', [time()]);
        return session(run('SELECT id FROM users WHERE email = ?', [$email])->fetchColumn(), $email);
    });
    if (!$out) fail(403);
    reply($out);
}
if ($route === 'POST auth/token') {
    $refresh = text(input(), 'refresh_token', 100);
    $row = run('SELECT u.id, u.email FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.refresh = ? AND s.refresh_expires > ?', [hash('sha256', $refresh), time()])->fetch();
    if (!$row) fail(401);
    reply(session($row['id'], $row['email'], $refresh));
}

// ---- Everything below is for one signed-in person, and only reaches their own rows and folder.
$uid = run('SELECT user_id FROM sessions WHERE access = ? AND access_expires > ?', [hash('sha256', token()), time()])->fetchColumn();
if (!$uid) fail(401);
$folder = $dir . '/files/' . $uid;
/** A file name the app can send, never a path. */
function fileName($n): string
{
    if (!is_string($n) || !preg_match('/^[A-Za-z0-9_%!\'()*~-][A-Za-z0-9._%!\'()*~-]{0,199}$/D', $n)) fail(400);
    return $n;
}
function used(): int
{
    global $uid, $folder;
    $size = (int) run('SELECT COALESCE(SUM(LENGTH(data)), 0) FROM items WHERE user_id = ?', [$uid])->fetchColumn();
    foreach (glob($folder . '/*') ?: [] as $f) $size += filesize($f);
    return $size;
}

if ($route === 'POST auth/logout') {
    run('DELETE FROM sessions WHERE access = ?', [hash('sha256', token())]);
    reply();
}
if ($route === 'GET rest/vaults') reply(run('SELECT salt, by_password, by_recovery FROM vaults WHERE user_id = ?', [$uid])->fetchAll());
if ($route === 'POST rest/vaults') {
    $d = input();
    $row = [$uid, text($d, 'salt', 100), text($d, 'by_password', 200), text($d, 'by_recovery', 200)];
    if (!run('INSERT OR IGNORE INTO vaults VALUES (?, ?, ?, ?)', $row)->rowCount()) fail(409);
    reply(null, 201);
}
if ($route === 'DELETE rest/vaults') { run('DELETE FROM vaults WHERE user_id = ?', [$uid]); reply(); }
if ($route === 'DELETE rest/items') { run('DELETE FROM items WHERE user_id = ?', [$uid]); reply(); }
if ($route === 'GET rest/items') {
    $after = isset($_GET['seq']) && is_string($_GET['seq']) ? (int) substr($_GET['seq'], 3) : 0;
    $q = run('SELECT id, seq, deleted, data FROM items WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT 200', [$uid, $after]);
    $rows = [];
    $size = 0;
    // Stop near 8 MB so a small server does not run out of memory. The app asks again for the rest.
    while ($size < 8000000 && ($r = $q->fetch())) {
        $size += strlen($r['data']);
        $rows[] = ['id' => $r['id'], 'seq' => (int) $r['seq'], 'deleted' => (bool) $r['deleted'], 'data' => $r['data']];
    }
    reply($rows);
}
if ($route === 'POST rest/rpc/push_item') {
    $d = input();
    $id = text($d, 'item_id', 80);
    $data = text($d, 'body', 8000000);
    $gone = empty($d['gone']) ? 0 : 1;
    $base = isset($d['base']) ? (int) $d['base'] : 0;
    if (used() + strlen($data) > $config['quota']) fail(413);
    reply(locked(function () use ($uid, $id, $data, $gone, $base) {
        $old = run('SELECT seq FROM items WHERE user_id = ? AND id = ?', [$uid, $id])->fetchColumn();
        // Written only if nobody changed it since this device last saw it.
        if ($base === 0 ? $old !== false : (int) $old !== $base) return null;
        run('UPDATE counter SET n = n + 1');
        $seq = (int) run('SELECT n FROM counter')->fetchColumn();
        run('INSERT OR REPLACE INTO items VALUES (?, ?, ?, ?, ?)', [$uid, $id, $seq, $gone, $data]);
        return $seq;
    }));
}
if ($route === 'POST storage/object/list/vault') {
    $names = array_map('basename', array_slice(glob($folder . '/*') ?: [], 0, 100));
    reply(array_map(function ($n) { return ['name' => $n]; }, $names));
}
if ($route === 'DELETE storage/object/vault') {
    $d = input();
    foreach (isset($d['prefixes']) && is_array($d['prefixes']) ? $d['prefixes'] : [] as $p) {
        if (!is_string($p) || strpos($p, $uid . '/') !== 0) fail(403);
        $f = $folder . '/' . fileName(substr($p, strlen($uid) + 1));
        if (is_file($f)) unlink($f);
    }
    reply([]);
}
if (preg_match('~^(GET|POST) storage/object/(authenticated/)?vault/([^/]+)/([^/]+)$~D', $route, $f)) {
    if ($f[3] !== $uid) fail(403);
    $path = $folder . '/' . fileName($f[4]);
    if ($f[1] === 'GET' && $f[2] !== '') {
        if (!is_file($path)) fail(404);
        header('Content-Type: application/octet-stream');
        header('Content-Length: ' . filesize($path));
        readfile($path);
        exit;
    }
    if ($f[1] === 'POST' && $f[2] === '') {
        $raw = body();
        if (is_file($path)) fail(409);
        if (strlen($raw) > 52428800 || used() + strlen($raw) > $config['quota']) fail(413);
        if (!is_dir($folder)) mkdir($folder, 0700);
        // Written beside it first, so a half-written file is never read.
        $tmp = $folder . '.' . secret();
        if (file_put_contents($tmp, $raw) !== strlen($raw) || !rename($tmp, $path)) {
            @unlink($tmp);
            fail(507);
        }
        reply();
    }
}
fail(404);
