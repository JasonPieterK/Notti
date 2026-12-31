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

$config = ['data' => '', 'from' => '', 'allow' => [], 'quota' => 1024 * 1024 * 1024,
    'google_id' => '', 'google_secret' => '', 'github_id' => '', 'github_secret' => '',
    'url' => '', 'web' => [], 'endpoints' => []];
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
// Added with Google, GitHub and passwords. Older databases get these too.
if (!$db->query("SELECT 1 FROM sqlite_master WHERE name = 'grants'")->fetch()) {
    $db->exec('CREATE TABLE IF NOT EXISTS identities (provider TEXT NOT NULL, pid TEXT NOT NULL, user_id TEXT NOT NULL, PRIMARY KEY (provider, pid));
        CREATE TABLE IF NOT EXISTS passwords (user_id TEXT PRIMARY KEY, hash TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS flows (state TEXT PRIMARY KEY, provider TEXT NOT NULL, verifier TEXT NOT NULL, challenge TEXT NOT NULL, back TEXT NOT NULL, expires INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS grants (code TEXT PRIMARY KEY, user_id TEXT NOT NULL, challenge TEXT NOT NULL, expires INTEGER NOT NULL);');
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

function allowed(string $email): bool
{
    global $config;
    return !$config['allow'] || in_array($email, array_map('strtolower', $config['allow']), true);
}
/** Counts one more in the last hour for each name, or stops with 429 when one is full. */
function limit(array $most)
{
    locked(function () use ($most) {
        global $db;
        $now = time();
        run('DELETE FROM sends WHERE at < ?', [$now - 3600]);
        foreach ($most as $who => $n) {
            if ((int) run('SELECT COUNT(*) FROM sends WHERE who = ?', [$who])->fetchColumn() >= $n) {
                $db->exec('ROLLBACK');
                fail(429);
            }
            run('INSERT INTO sends VALUES (?, ?)', [$who, $now]);
        }
    });
}
function account(string $email): string
{
    run('INSERT OR IGNORE INTO users VALUES (?, ?)', [bin2hex(random_bytes(16)), $email]);
    return run('SELECT id FROM users WHERE email = ?', [$email])->fetchColumn();
}
function tell(string $to, string $subject, string $body): bool
{
    global $config;
    $host = preg_replace('/[^a-z0-9.-]/i', '', $_SERVER['SERVER_NAME'] ?? 'localhost');
    $from = $config['from'] !== '' ? $config['from'] : 'noreply@' . preg_replace('/^www\./', '', $host);
    return mail($to, $subject, $body, "From: Notti <$from>\r\nContent-Type: text/plain; charset=utf-8");
}

// ---- Google and GitHub
const NAMES = ['google' => 'Google', 'github' => 'GitHub'];
function ready(string $p): bool
{
    global $config;
    foreach (['_id', '_secret'] as $k) {
        $v = (string) ($config[$p . $k] ?? '');
        if ($v === '' || strpos($v, 'REPLACE_ME') === 0) return false;
    }
    return true;
}
function endpoint(string $name): string
{
    global $config;
    $real = [
        'google_auth' => 'https://accounts.google.com/o/oauth2/v2/auth',
        'google_token' => 'https://oauth2.googleapis.com/token',
        'github_auth' => 'https://github.com/login/oauth/authorize',
        'github_token' => 'https://github.com/login/oauth/access_token',
        'github_api' => 'https://api.github.com',
    ];
    return $config['endpoints'][$name] ?? $real[$name];
}
/** Where this server is, as registered with Google and GitHub. */
function here(): string
{
    global $config;
    if ($config['url'] !== '') return rtrim($config['url'], '/');
    $https = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
    $path = preg_replace('~/auth/v1/.*$~', '', strtok($_SERVER['REQUEST_URI'], '?'));
    return ($https ? 'https' : 'http') . '://' . $_SERVER['HTTP_HOST'] . $path;
}
/** The app, or a web copy named in config.php. Never anywhere else. */
function mayReturn(string $to): bool
{
    global $config;
    return $to === 'notti://auth' || in_array($to, $config['web'], true);
}
function base64url(string $bytes): string { return rtrim(strtr(base64_encode($bytes), '+/', '-_'), '='); }
function fetch(string $url, array $headers, ?string $form = null): array
{
    $headers[] = 'Accept: application/json';
    $headers[] = 'User-Agent: Notti';
    if (function_exists('curl_init')) {
        $c = curl_init($url);
        curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_HTTPHEADER => $headers, CURLOPT_TIMEOUT => 15]);
        if ($form !== null) curl_setopt($c, CURLOPT_POSTFIELDS, $form);
        $raw = curl_exec($c);
    } else {
        if ($form !== null) $headers[] = 'Content-Type: application/x-www-form-urlencoded';
        $raw = file_get_contents($url, false, stream_context_create(['http' => ['method' => $form === null ? 'GET' : 'POST', 'header' => $headers, 'content' => (string) $form, 'timeout' => 15]]));
    }
    $d = is_string($raw) ? json_decode($raw, true) : null;
    if (!is_array($d) || isset($d['error'])) throw new RuntimeException('provider did not answer as expected: ' . $url);
    return $d;
}
/** Who the provider says this is: [their id there, an email address the provider has checked or ''] */
function profile(string $p, string $code, string $verifier): array
{
    global $config;
    $form = ['client_id' => $config[$p . '_id'], 'client_secret' => $config[$p . '_secret'], 'code' => $code,
        'redirect_uri' => here() . "/auth/v1/oauth/$p/callback", 'code_verifier' => $verifier];
    if ($p === 'google') $form['grant_type'] = 'authorization_code';
    $t = fetch(endpoint($p . '_token'), [], http_build_query($form, '', '&'));
    if ($p === 'google') {
        // Read straight from Google over TLS, so the signature is not checked again (OIDC Core 3.1.3.7).
        $part = explode('.', (string) ($t['id_token'] ?? ''))[1] ?? '';
        $c = json_decode((string) base64_decode(strtr($part, '-_', '+/')), true);
        if (!is_array($c) || ($c['aud'] ?? '') !== $config['google_id'] || empty($c['sub'])
            || !in_array($c['iss'] ?? '', ['https://accounts.google.com', 'accounts.google.com'], true)
            || ($c['exp'] ?? 0) < time() - 300) throw new RuntimeException('bad id_token');
        $checked = ($c['email_verified'] ?? false) === true || ($c['email_verified'] ?? '') === 'true';
        return [(string) $c['sub'], $checked ? (string) ($c['email'] ?? '') : ''];
    }
    $auth = ['Authorization: Bearer ' . ($t['access_token'] ?? '')];
    $user = fetch(endpoint('github_api') . '/user', $auth);
    if (empty($user['id'])) throw new RuntimeException('no github user');
    $email = '';
    foreach (fetch(endpoint('github_api') . '/user/emails', $auth) as $e) {
        if (empty($e['verified'])) continue;
        if ($email === '' || !empty($e['primary'])) $email = (string) $e['email'];
    }
    return [(string) $user['id'], $email];
}
function back(string $to, array $q)
{
    header('Location: ' . $to . (strpos($to, '?') === false ? '?' : '&') . http_build_query($q, '', '&'), true, 302);
    exit;
}

// ---- Sign in
if ($route === 'GET auth/providers') {
    $to = isset($_GET['to']) && is_string($_GET['to']) ? $_GET['to'] : '';
    $ok = mayReturn($to);
    reply(['google' => $ok && ready('google'), 'github' => $ok && ready('github'), 'password' => true]);
}
if (preg_match('~^GET auth/oauth/(google|github)(/callback)?$~D', $route, $o)) {
    $p = $o[1];
    $get = function (string $k): string { return isset($_GET[$k]) && is_string($_GET[$k]) ? $_GET[$k] : ''; };
    if (!ready($p)) fail(404);
    if (empty($o[2])) {
        // The app keeps a secret and sends only its hash, so the code that comes back is useless to anyone else.
        $to = $get('to');
        if (!mayReturn($to) || !preg_match('/^[A-Za-z0-9_-]{43}$/D', $get('challenge'))) fail(400);
        limit(['o:' . ($_SERVER['REMOTE_ADDR'] ?? '') => 40]);
        $state = secret();
        $verifier = secret();
        run('DELETE FROM flows WHERE expires < ?', [time()]);
        run('INSERT INTO flows VALUES (?, ?, ?, ?, ?, ?)', [hash('sha256', $state), $p, $verifier, $get('challenge'), $to, time() + 600]);
        setcookie('notti_oauth', $state, 0, parse_url(here(), PHP_URL_PATH) ?: '/', '', strpos(here(), 'https:') === 0, true);
        $q = ['client_id' => $config[$p . '_id'], 'redirect_uri' => here() . "/auth/v1/oauth/$p/callback", 'state' => $state,
            'code_challenge' => base64url(hash('sha256', $verifier, true)), 'code_challenge_method' => 'S256'];
        $q += $p === 'google' ? ['response_type' => 'code', 'scope' => 'openid email', 'prompt' => 'select_account'] : ['scope' => 'user:email'];
        back(endpoint($p . '_auth'), $q);
    }
    $state = $get('state');
    $flow = run('SELECT * FROM flows WHERE state = ? AND provider = ? AND expires > ?', [hash('sha256', $state), $p, time()])->fetch();
    // Started in this same browser, and used once.
    if (!$flow || !hash_equals($state, (string) ($_COOKIE['notti_oauth'] ?? ''))) {
        header('Content-Type: text/plain; charset=utf-8');
        http_response_code(400);
        exit('This sign-in took too long or started in another browser. Go back to Notti and try again.');
    }
    run('DELETE FROM flows WHERE state = ?', [$flow['state']]);
    $to = $flow['back'];
    if ($get('code') === '') back($to, ['error' => 'cancelled']);
    try {
        list($pid, $email) = profile($p, $get('code'), $flow['verifier']);
    } catch (Exception $e) {
        error_log('notti: ' . $e->getMessage());
        back($to, ['error' => 'failed']);
    }
    $email = strtolower(trim($email));
    // Already linked stays the same account, even if the address at the provider changed.
    $user = run('SELECT u.id, u.email FROM identities i JOIN users u ON u.id = i.user_id WHERE i.provider = ? AND i.pid = ?', [$p, $pid])->fetch();
    if (!$user) {
        // Linked by email only when the provider checked it, and only plain ASCII, so no look-alike matches.
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || preg_match('/[^\x21-\x7e]/', $email)) back($to, ['error' => 'noemail']);
        if (!allowed($email)) back($to, ['error' => 'denied']);
        $old = run('SELECT 1 FROM users WHERE email = ?', [$email])->fetchColumn();
        $user = ['id' => account($email), 'email' => $email];
        run('INSERT OR REPLACE INTO identities VALUES (?, ?, ?)', [$p, $pid, $user['id']]);
        if ($old) tell($email, 'Notti: ' . NAMES[$p] . ' sign-in added', NAMES[$p] . " can now sign in to your Notti account.\n\nIf this was not you, sign in with an emailed code and change your password.\n");
    }
    if (!allowed($user['email'])) back($to, ['error' => 'denied']);
    $code = secret();
    run('DELETE FROM grants WHERE expires < ?', [time()]);
    run('INSERT INTO grants VALUES (?, ?, ?, ?)', [hash('sha256', $code), $user['id'], $flow['challenge'], time() + 120]);
    back($to, ['code' => $code]);
}
if ($route === 'POST auth/oauth/exchange') {
    $d = input();
    $code = hash('sha256', text($d, 'code', 100));
    $verifier = text($d, 'verifier', 128);
    $out = locked(function () use ($code, $verifier) {
        $row = run('SELECT g.challenge, u.id, u.email FROM grants g JOIN users u ON u.id = g.user_id WHERE g.code = ? AND g.expires > ?', [$code, time()])->fetch();
        // A wrong secret leaves the code in place for the app that has the right one.
        if (!$row || !hash_equals($row['challenge'], base64url(hash('sha256', $verifier, true)))) return null;
        run('DELETE FROM grants WHERE code = ?', [$code]);
        return session($row['id'], $row['email']);
    });
    if (!$out) fail(403);
    reply($out);
}
if ($route === 'POST auth/password') {
    // What arrives is made from the password on the device. The password itself never does.
    $d = input();
    $email = email($d);
    $proof = text($d, 'password', 100);
    $ip = $_SERVER['REMOTE_ADDR'] ?? '';
    limit(['pi:' . $ip => 30, 'pa:' . $email . ' ' . $ip => 10, 'p:' . $email => 100]);
    $row = run('SELECT u.id, p.hash FROM users u JOIN passwords p ON p.user_id = u.id WHERE u.email = ?', [$email])->fetch();
    // An unknown address costs the same time and gets the same answer.
    $ok = password_verify($proof, $row ? $row['hash'] : '$2y$10$8iAEC6qsfsFaSQC5OyB/m.gVjEEMzbruZHrLPhkqKem9ouzLIuX86');
    if (!$row || !$ok || !allowed($email)) fail(403);
    reply(session($row['id'], $email));
}
if ($route === 'POST auth/otp') {
    $email = email(input());
    if (!allowed($email)) fail(403);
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
        // A new code does not give five new guesses while the old one is still live.
        $tries = (int) run('SELECT tries FROM codes WHERE email = ? AND expires >= ?', [$email, $now])->fetchColumn();
        run('INSERT OR REPLACE INTO codes VALUES (?, ?, ?, ?)', [$email, password_hash($code, PASSWORD_DEFAULT), $now + 600, $tries]);
    });
    $sent = tell($email, "Notti code: $code", "Your Notti sign-in code is $code\n\nIt works for 10 minutes. If you did not ask for it, ignore this email.\n");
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
        $id = account($email);
        run('DELETE FROM sessions WHERE refresh_expires < ?', [time()]);
        return session($id, $email);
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

if ($route === 'POST auth/revoke') {
    run('DELETE FROM sessions WHERE refresh = ?', [hash('sha256', text(input(), 'refresh_token', 100))]);
    reply();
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

if ($route === 'POST auth/password/set') {
    // Set or change. With by_password the key is locked again with the new password (after a recovery key).
    $d = input();
    $proof = text($d, 'password', 100);
    $lock = isset($d['by_password']) ? text($d, 'by_password', 200) : '';
    $hash = run('SELECT hash FROM passwords WHERE user_id = ?', [$uid])->fetchColumn();
    if ($lock === '' && $hash && password_verify($proof, $hash)) reply();
    locked(function () use ($uid, $proof, $lock) {
        run('INSERT OR REPLACE INTO passwords VALUES (?, ?)', [$uid, password_hash($proof, PASSWORD_DEFAULT)]);
        if ($lock !== '') {
            run('UPDATE vaults SET by_password = ? WHERE user_id = ?', [$lock, $uid]);
            run('DELETE FROM sessions WHERE user_id = ? AND access != ?', [$uid, hash('sha256', token())]);
        }
    });
    if ($hash) {
        $email = run('SELECT email FROM users WHERE id = ?', [$uid])->fetchColumn();
        tell($email, 'Notti: password changed', "Your Notti password was changed.\n\nIf this was not you, sign in with an emailed code and use your recovery key to set a new one.\n");
    }
    reply();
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
if ($route === 'DELETE rest/vaults') { run('DELETE FROM vaults WHERE user_id = ?', [$uid]); run('DELETE FROM passwords WHERE user_id = ?', [$uid]); reply(); }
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
