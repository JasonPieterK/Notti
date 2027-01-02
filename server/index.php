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
    'url' => '', 'web' => [], 'mails' => 100, 'endpoints' => []];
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
// Added with second steps, sign-in history, email change and account deletion. Older databases get these too, and nobody is signed out.
if ((int) $db->query('PRAGMA user_version')->fetchColumn() < 1) {
    locked(function () use ($db) {
        if ((int) $db->query('PRAGMA user_version')->fetchColumn() >= 1) return;
        $now = time();
        foreach (['users' => ['created', 'terms', 'delete_at'], 'sessions' => ['started', 'proved'], 'identities' => ['at']] as $table => $names) {
            foreach ($names as $n) $db->exec("ALTER TABLE $table ADD COLUMN $n INTEGER NOT NULL DEFAULT 0");
        }
        foreach (['provider', 'pid', 'email'] as $n) $db->exec("ALTER TABLE grants ADD COLUMN $n TEXT NOT NULL DEFAULT ''");
        $db->exec("UPDATE sessions SET started = $now, refresh_expires = MIN(refresh_expires, $now + 30 * 86400)");
        $db->exec('DELETE FROM codes'); // these lived ten minutes; mail_codes takes over
        $db->exec('CREATE TABLE mail_codes (id TEXT PRIMARY KEY, email TEXT NOT NULL, hash TEXT NOT NULL, expires INTEGER NOT NULL, tries INTEGER NOT NULL, ip TEXT NOT NULL, old_app INTEGER NOT NULL);
            CREATE TABLE tickets (id TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id TEXT NOT NULL, email TEXT NOT NULL, provider TEXT NOT NULL, pid TEXT NOT NULL, how TEXT NOT NULL, mailed INTEGER NOT NULL, expires INTEGER NOT NULL);
            CREATE TABLE strikes (who TEXT NOT NULL, at INTEGER NOT NULL);
            CREATE INDEX strikes_who ON strikes (who, at);
            CREATE TABLE second (user_id TEXT PRIMARY KEY, kind TEXT NOT NULL, secret TEXT NOT NULL, step INTEGER NOT NULL, at INTEGER NOT NULL);
            CREATE TABLE second_new (user_id TEXT PRIMARY KEY, secret TEXT NOT NULL, expires INTEGER NOT NULL);
            CREATE TABLE backups (user_id TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (user_id, hash));
            CREATE TABLE logins (user_id TEXT NOT NULL, at INTEGER NOT NULL, how TEXT NOT NULL, device TEXT NOT NULL, net TEXT NOT NULL);
            CREATE INDEX logins_user ON logins (user_id, at);
            CREATE TABLE known (user_id TEXT NOT NULL, what TEXT NOT NULL, seen INTEGER NOT NULL, PRIMARY KEY (user_id, what));
            CREATE TABLE changes (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, old TEXT NOT NULL, new TEXT NOT NULL, expires INTEGER NOT NULL, opened INTEGER NOT NULL, done INTEGER NOT NULL, undo TEXT NOT NULL, old_hash TEXT NOT NULL, old_lock TEXT NOT NULL, old_salt TEXT NOT NULL);
            PRAGMA user_version = 1');
    });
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
    global $lang;
    $d = json_decode(body(), true);
    if (!is_array($d)) fail(400);
    if (($d['lang'] ?? '') === 'id') $lang = 'id';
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
const IDLE = 30 * 86400;  // a session ends after this long without use,
const LONGEST = 180 * 86400; // and after this long in any case
const PROVED = 600;       // how long "it is really you" counts
/** $mailed: this sign-in also proved that the person reads the account's email now. */
function session(string $user, string $email, bool $mailed): array
{
    $access = secret();
    $refresh = secret();
    $now = time();
    run('DELETE FROM sessions WHERE refresh_expires < ?', [$now]);
    run('INSERT INTO sessions (access, access_expires, refresh, refresh_expires, user_id, started, proved) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [hash('sha256', $access), $now + 3600, hash('sha256', $refresh), $now + IDLE, $user, $now, $mailed ? $now : 0]);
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
    // Made only after the age and terms questions.
    run('INSERT OR IGNORE INTO users (id, email, created, terms) VALUES (?, ?, ?, ?)', [bin2hex(random_bytes(16)), $email, time(), time()]);
    return run('SELECT id FROM users WHERE email = ?', [$email])->fetchColumn();
}
function tell(string $to, string $subject, string $body): bool
{
    global $config;
    $host = preg_replace('/[^a-z0-9.-]/i', '', $_SERVER['SERVER_NAME'] ?? 'localhost');
    $from = $config['from'] !== '' ? $config['from'] : 'noreply@' . preg_replace('/^www\./', '', $host);
    return mail($to, $subject, $body, "From: Notti <$from>\r\nContent-Type: text/plain; charset=utf-8");
}

// ---- Codes, second steps, and what happens at each sign-in
$lang = 'en';
function say(string $en, string $id): string { global $lang; return $lang === 'id' ? $id : $en; }
function ip(): string { return $_SERVER['REMOTE_ADDR'] ?? ''; }
/** The network, not the exact address: this is what the sign-in history keeps. */
function net(): string
{
    $raw = (string) @inet_pton(ip());
    if (strlen($raw) === 16 && strpos($raw, str_repeat("\0", 10) . "\xff\xff") === 0) $raw = substr($raw, 12);
    if (strlen($raw) === 4) return inet_ntop(substr($raw, 0, 3) . "\0") . '/24';
    return strlen($raw) === 16 ? inet_ntop(substr($raw, 0, 6) . str_repeat("\0", 10)) . '/48' : '';
}
/** A key of this server alone, beside the database. Short codes are hashed with it and authenticator secrets are locked with it. */
function serverKey(string $use): string
{
    global $dir;
    static $key = '';
    $file = $dir . '/server.key';
    if ($key === '') {
        // One maker at a time, so two requests cannot make two keys.
        $f = fopen($file, 'c+b');
        if (!$f || !flock($f, LOCK_EX)) throw new RuntimeException('cannot open the server key');
        $key = (string) stream_get_contents($f);
        if ($key === '') {
            chmod($file, 0600);
            $key = random_bytes(32);
            if (fwrite($f, $key) !== 32 || !fflush($f)) { $key = ''; throw new RuntimeException('cannot save the server key'); }
        }
        fclose($f);
    }
    // Never replaced by itself: codes and authenticator secrets made with the old one would stop working.
    if (strlen($key) !== 32) { $key = ''; throw new RuntimeException('server.key is damaged'); }
    return hash_hmac('sha256', $use, $key, true);
}
function shortHash(string $for, string $code): string { return hash_hmac('sha256', $for . ':' . $code, serverKey('codes')); }
function lockText(string $text, string $for): string
{
    $iv = random_bytes(12);
    $out = openssl_encrypt($text, 'aes-256-gcm', serverKey('secrets'), OPENSSL_RAW_DATA, $iv, $tag, $for);
    if ($out === false) throw new RuntimeException('cannot encrypt');
    return base64_encode($iv . $tag . $out);
}
function openText(string $text, string $for): string
{
    $raw = base64_decode($text);
    $out = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', serverKey('secrets'), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16), $for);
    if ($out === false) throw new RuntimeException('cannot decrypt');
    return $out;
}
/** Wrong and other tries, kept a week. */
function strikes(string $who, int $seconds): int
{
    return (int) run('SELECT COUNT(*) FROM strikes WHERE who = ? AND at > ?', [$who, time() - $seconds])->fetchColumn();
}
function strike(string $who)
{
    run('DELETE FROM strikes WHERE at < ?', [time() - 7 * 86400]);
    run('INSERT INTO strikes VALUES (?, ?)', [$who, time()]);
}
/** The random id the app made for this device, hashed. Empty for an older app. */
function device(array $d): string
{
    $x = $d['device'] ?? '';
    return is_string($x) && preg_match('/^[a-f0-9]{32}$/D', $x) ? 'd:' . hash('sha256', $x) : '';
}
function deviceName(): string
{
    $ua = (string) ($_SERVER['HTTP_USER_AGENT'] ?? '');
    $find = function (array $names) use ($ua): string {
        foreach ($names as $part => $name) if (strpos($ua, $part) !== false) return $name;
        return '';
    };
    $system = $find(['Android' => 'Android', 'iPhone' => 'iPhone', 'iPad' => 'iPad', 'Windows' => 'Windows', 'Macintosh' => 'Mac', 'CrOS' => 'ChromeOS', 'Linux' => 'Linux']);
    $app = $find(['; wv)' => 'Notti', 'Edg' => 'Edge', 'OPR/' => 'Opera', 'Firefox/' => 'Firefox', 'Chrome/' => 'Chrome', 'Safari/' => 'Safari']);
    return implode(', ', array_filter([$app, $system])) ?: '?';
}
function isKnown(string $user, string $what): bool
{
    return $what !== '' && (bool) run('SELECT 1 FROM known WHERE user_id = ? AND what = ? AND seen > ?', [$user, $what, time() - LONGEST])->fetchColumn();
}
function remember(string $user, array $d)
{
    foreach ([device($d), 'n:' . net()] as $what) if ($what !== '' && $what !== 'n:') run('INSERT OR REPLACE INTO known VALUES (?, ?, ?)', [$user, $what, time()]);
    run('DELETE FROM known WHERE seen < ?', [time() - LONGEST]);
}
/**
 * Mails a code for one purpose. $id names that purpose and only its owner can use it, so nobody else can spend its tries.
 * $oldApp marks a code asked for by an app that does not know about ids.
 */
function mailCode(string $id, string $email, int $digits, bool $oldApp = false)
{
    $code = '';
    while (strlen($code) < $digits) $code .= random_int(0, 9);
    $id = hash('sha256', $id);
    run('DELETE FROM mail_codes WHERE expires < ?', [time()]);
    run('INSERT OR REPLACE INTO mail_codes VALUES (?, ?, ?, ?, 0, ?, ?)', [$id, $email, shortHash($id, $code), time() + 900, ip(), $oldApp ? 1 : 0]);
    $sent = tell($email, say("Notti code: $code", "Kode Notti: $code"), say(
        "Your Notti code is $code\n\nIt works for 15 minutes. Never give it to anyone. If you did not ask for it, ignore this email.\n",
        "Kode Notti-mu adalah $code\n\nBerlaku 15 menit. Jangan berikan kepada siapa pun. Jika kamu tidak memintanya, abaikan email ini.\n"));
    if (!$sent) throw new RuntimeException('mail() failed');
}
/** True once for the right code. Five wrong ones end that code, and no other. Call inside locked(). */
function checkCode(string $hashedId, string $code, bool $keep = false): bool
{
    $row = run('SELECT * FROM mail_codes WHERE id = ? AND expires >= ? AND tries < 5', [$hashedId, time()])->fetch();
    if (!$row) return false;
    if (!hash_equals($row['hash'], shortHash($hashedId, $code))) {
        run('UPDATE mail_codes SET tries = tries + 1 WHERE id = ?', [$hashedId]);
        return false;
    }
    if (!$keep) run('DELETE FROM mail_codes WHERE id = ?', [$hashedId]);
    return true;
}
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // no 0 O 1 I
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(string $bytes): string
{
    $bits = '';
    foreach (str_split($bytes) as $c) $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
    $out = '';
    foreach (str_split($bits, 5) as $five) $out .= BASE32[bindec(str_pad($five, 5, '0'))];
    return $out;
}
/** RFC 6238 with SHA-1, 30 seconds and 6 digits, which every authenticator app knows. */
function appCode(string $secret, int $step): string
{
    $h = hash_hmac('sha1', pack('J', $step), $secret, true);
    $at = ord($h[19]) & 15;
    return str_pad((string) ((unpack('N', substr($h, $at, 4))[1] & 0x7fffffff) % 1000000), 6, '0', STR_PAD_LEFT);
}
/** The time step a code belongs to, or 0. Only steps after $last count, so no code works twice. */
function appStep(string $secret, string $code, int $last): int
{
    $now = intdiv(time(), 30);
    for ($step = $now - 1; $step <= $now + 1; $step++) if ($step > $last && hash_equals(appCode($secret, $step), $code)) return $step;
    return 0;
}
function second(string $user): ?array { return run('SELECT * FROM second WHERE user_id = ?', [$user])->fetch() ?: null; }
/** '' when wrong; 'app', 'email' or 'backup' for what was right; 'slow' at a limit. Call inside locked(). */
function checkSecond(array $has, string $code, string $mailId): string
{
    $user = $has['user_id'];
    if (strikes("2t:$user", 60) >= 8 || strikes("2w:$user", 86400) >= 20 || strikes("2w:$user", 7 * 86400) >= 60) return 'slow';
    strike("2t:$user");
    $plain = strtoupper((string) preg_replace('/[\s-]/', '', $code));
    if (strlen($plain) === 10) {
        if (run('DELETE FROM backups WHERE user_id = ? AND hash = ?', [$user, shortHash("b:$user", $plain)])->rowCount()) return 'backup';
    } elseif ($has['kind'] === 'app') {
        $step = appStep(openText($has['secret'], $user), $plain, (int) $has['step']);
        if ($step) {
            run('UPDATE second SET step = ? WHERE user_id = ?', [$step, $user]);
            return 'app';
        }
    } elseif ($mailId !== '' && checkCode($mailId, $plain)) return 'email';
    strike("2w:$user");
    return '';
}
/** Ten new backup codes. The old ones stop. They are shown once; only their hashes stay here. */
function newBackups(string $user): array
{
    run('DELETE FROM backups WHERE user_id = ?', [$user]);
    $out = [];
    while (count($out) < 10) {
        $c = '';
        while (strlen($c) < 10) $c .= LETTERS[random_int(0, 31)];
        run('INSERT OR IGNORE INTO backups VALUES (?, ?)', [$user, shortHash("b:$user", $c)]);
        $out[] = substr($c, 0, 5) . '-' . substr($c, 5);
    }
    return $out;
}
/** The step that is still missing. 428 so that an older app shows an error and not an empty account. */
function need(string $what, array $more = []) { reply(['error' => 428, 'need' => $what] + $more, 428); }
/** A short-lived pass from one step of a sign-in to the next. */
function ticket(string $kind, array $v): string
{
    $id = secret();
    run('DELETE FROM tickets WHERE expires < ?', [time()]);
    run('INSERT INTO tickets VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [hash('sha256', $id), $kind, $v['user'] ?? '', $v['email'], $v['provider'] ?? '', $v['pid'] ?? '', $v['how'], empty($v['mailed']) ? 0 : 1, time() + 900]);
    return $id;
}
function useTicket(array $d, string $kind): array
{
    $row = run('SELECT * FROM tickets WHERE id = ? AND kind = ? AND expires >= ?', [hash('sha256', text($d, 'ticket', 100)), $kind, time()])->fetch();
    if (!$row) reply(['error' => 'late'], 403);
    return $row;
}
/** True for the one request that gets to spend this ticket. */
function spend(array $ticket): bool { return run('DELETE FROM tickets WHERE id = ?', [$ticket['id']])->rowCount() === 1; }

/** The first step was right. Asks for the second one when it is on, or signs in. */
function arrive(string $user, string $email, string $how, bool $mailed, array $d)
{
    $has = second($user);
    // With email as the second step, reading the account's email was the first step already.
    if (!$has || ($has['kind'] === 'email' && $mailed)) enter($user, $email, $how, $mailed, $d);
    // With an authenticator on, an emailed code alone is no way in. "Forgot password" still is, with the authenticator.
    if ($has['kind'] === 'app' && $how === 'code' && run('SELECT 1 FROM passwords WHERE user_id = ?', [$user])->fetchColumn()) need('password');
    $id = ticket('second', ['user' => $user, 'email' => $email, 'how' => $how, 'mailed' => $mailed]);
    if ($has['kind'] === 'email') {
        limit(["2:$user " . ip() => 5, "2:$user" => 20]);
        mailCode($id, $email, 8);
    }
    need('second', ['kind' => $has['kind'], 'ticket' => $id]);
}
/** Signs in: history, a warning for a device and network never seen, and a planned deletion is called off. */
function enter(string $user, string $email, string $how, bool $mailed, array $d)
{
    $now = time();
    $strange = !isKnown($user, device($d)) && !isKnown($user, 'n:' . net());
    $out = locked(function () use ($user, $email, $how, $mailed, $d, $now) {
        $row = run('SELECT created, delete_at FROM users WHERE id = ?', [$user])->fetch();
        if (!$row) return null;
        run('UPDATE users SET delete_at = 0 WHERE id = ?', [$user]);
        remember($user, $d);
        run('INSERT INTO logins VALUES (?, ?, ?, ?, ?)', [$user, $now, $how, deviceName(), net()]);
        run('DELETE FROM logins WHERE user_id = ? AND rowid NOT IN (SELECT rowid FROM logins WHERE user_id = ? ORDER BY at DESC, rowid DESC LIMIT 10)', [$user, $user]);
        return session($user, $email, $mailed) + ['stays' => (int) $row['delete_at'] > 0, 'made' => (int) $row['created'] > $now - 900];
    });
    if (!$out) fail(403);
    if ($strange && !$out['made']) {
        $what = deviceName() . ', ' . net() . ', ' . gmdate('Y-m-d H:i') . ' UTC';
        tell($email, say('Notti: new sign-in', 'Notti: masuk dari perangkat baru'), say(
            "Your Notti account was opened on a new device.\n\n$what\n\nIf this was you, do nothing. If not, open Notti, Settings, Account, Sign-in and security, and choose Sign out everywhere. Then set a new password.\n",
            "Akun Notti-mu dibuka di perangkat baru.\n\n$what\n\nJika itu kamu, abaikan. Jika bukan, buka Notti, Pengaturan, Akun, Masuk dan keamanan, lalu pilih Keluar di semua perangkat. Setelah itu buat kata sandi baru.\n"));
    }
    unset($out['made']);
    reply($out);
}
/** An address that an account gave up in the last week. It can still be taken back with its undo link, so nobody else gets it. */
function held(string $email, string $butNotBy = ''): bool
{
    return (bool) run('SELECT 1 FROM changes WHERE old = ? AND done > ? AND user_id != ?', [$email, time() - 7 * 86400, $butNotBy])->fetchColumn();
}
/** Someone with no account yet: age and terms come first. */
function welcome(string $email, string $how, bool $mailed, string $provider = '', string $pid = '')
{
    if (held($email)) reply(['error' => 'held'], 403);
    need('signup', ['ticket' => ticket('signup', ['email' => $email, 'how' => $how, 'mailed' => $mailed, 'provider' => $provider, 'pid' => $pid])]);
}
function userOf(string $email): string { return (string) run('SELECT id FROM users WHERE email = ?', [$email])->fetchColumn(); }
/** Full years since a date, or -1 when it is no real date. */
function age(string $birth): int
{
    if (!preg_match('/^(\d{4})-(\d\d)-(\d\d)$/D', $birth, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) return -1;
    $years = (int) gmdate('Y') - (int) $m[1] - (gmdate('m-d') < "$m[2]-$m[3]" ? 1 : 0);
    return $years > 130 ? -1 : $years;
}
/** Takes accounts away whose 30 days are over. Runs with sign-ins and token renewals, so no cron job is needed. */
function sweep()
{
    global $dir;
    foreach (run('SELECT id FROM users WHERE delete_at > 0 AND delete_at < ? LIMIT 3', [time()])->fetchAll() as $u) {
        $id = $u['id'];
        if (!preg_match('/^[a-f0-9]{32}$/D', $id)) continue;
        $gone = locked(function () use ($id) {
            // Asked again under the lock: a sign-in may just have kept it.
            if (!run('DELETE FROM users WHERE id = ? AND delete_at > 0 AND delete_at < ?', [$id, time()])->rowCount()) return false;
            foreach (['items', 'vaults', 'passwords', 'identities', 'sessions', 'grants', 'tickets', 'second', 'second_new', 'backups', 'logins', 'known', 'changes'] as $table) run("DELETE FROM $table WHERE user_id = ?", [$id]);
            return true;
        });
        if (!$gone) continue;
        foreach (glob($dir . '/files/' . $id . '/*') ?: [] as $f) if (is_file($f)) unlink($f);
        @rmdir($dir . '/files/' . $id);
    }
}
/** A small web page for links in emails. Nothing happens until the button is pressed, because mail scanners open links too. */
function page(string $title, string $text, string $token = '', string $button = '', int $status = 200)
{
    global $lang;
    http_response_code($status);
    header('Content-Type: text/html; charset=utf-8');
    header('Referrer-Policy: no-referrer');
    header("Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    $h = function (string $x): string { return htmlspecialchars($x, ENT_QUOTES, 'UTF-8'); };
    $form = $token === '' ? '' : '<form method="post"><input type="hidden" name="t" value="' . $h($token) . '"><input type="hidden" name="l" value="' . $lang . '"><button>' . $h($button) . '</button></form>';
    exit('<!doctype html><html lang="' . $lang . '"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Notti</title>'
        . '<style>:root{color-scheme:light dark}body{font:17px/1.5 system-ui,sans-serif;max-width:420px;margin:14vh auto;padding:0 24px}h1{font-size:24px;line-height:1.3}button{font:600 17px system-ui,sans-serif;width:100%;min-height:52px;border:0;border-radius:12px;background:CanvasText;color:Canvas;margin-top:12px}</style>'
        . '<h1>' . $h($title) . '</h1><p>' . $h($text) . '</p>' . $form . '</html>');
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
        // Only an address the provider checked, and only plain ASCII, so no look-alike matches.
        if (!filter_var($email, FILTER_VALIDATE_EMAIL) || preg_match('/[^\x21-\x7e]/', $email)) back($to, ['error' => 'noemail']);
        $user = ['id' => '', 'email' => $email]; // the app goes on with a new account, or with a code to link an old one
    }
    if (!allowed($user['email'])) back($to, ['error' => 'denied']);
    $code = secret();
    run('DELETE FROM grants WHERE expires < ?', [time()]);
    run('INSERT INTO grants (code, user_id, challenge, expires, provider, pid, email) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [hash('sha256', $code), $user['id'], $flow['challenge'], time() + 120, $p, $pid, $user['email']]);
    back($to, ['code' => $code]);
}
if ($route === 'POST auth/oauth/exchange') {
    $d = input();
    $code = hash('sha256', text($d, 'code', 100));
    $verifier = text($d, 'verifier', 128);
    $row = locked(function () use ($code, $verifier) {
        $row = run('SELECT * FROM grants WHERE code = ? AND expires > ?', [$code, time()])->fetch();
        // A wrong secret leaves the code in place for the app that has the right one.
        if (!$row || !hash_equals($row['challenge'], base64url(hash('sha256', $verifier, true)))) return null;
        run('DELETE FROM grants WHERE code = ?', [$code]);
        return $row;
    });
    if (!$row) fail(403);
    if ($row['user_id'] !== '') arrive($row['user_id'], (string) run('SELECT email FROM users WHERE id = ?', [$row['user_id']])->fetchColumn(), $row['provider'], false, $d);
    $user = userOf($row['email']);
    if ($user === '') welcome($row['email'], $row['provider'], false, $row['provider'], $row['pid']);
    // An account with this address exists: a code sent there decides if the two belong together.
    limit(["l:$user " . ip() => 5, "l:$user" => 20]);
    $id = ticket('link', ['user' => $user, 'email' => $row['email'], 'how' => $row['provider'], 'provider' => $row['provider'], 'pid' => $row['pid']]);
    mailCode($id, $row['email'], 6);
    need('link', ['ticket' => $id, 'email' => $row['email']]);
}
if ($route === 'POST auth/link') {
    $d = input();
    $code = text($d, 'code', 20);
    $t = useTicket($d, 'link');
    $ok = locked(function () use ($t, $code) {
        if (!checkCode($t['id'], $code) || !spend($t)) return false;
        run('INSERT OR REPLACE INTO identities (provider, pid, user_id, at) VALUES (?, ?, ?, ?)', [$t['provider'], $t['pid'], $t['user_id'], time()]);
        return true;
    });
    if (!$ok) fail(403);
    $name = NAMES[$t['provider']];
    tell($t['email'], say("Notti: $name sign-in added", "Notti: masuk dengan $name ditambahkan"), say(
        "$name can now sign in to your Notti account.\n\nIf this was not you, sign in with an emailed code and change your password.\n",
        "$name sekarang bisa masuk ke akun Notti-mu.\n\nJika itu bukan kamu, masuk dengan kode email dan ganti kata sandimu.\n"));
    arrive($t['user_id'], $t['email'], $t['how'], true, $d);
}
if ($route === 'POST auth/signup') {
    $d = input();
    $age = age(text($d, 'birth', 10));
    if ($age < 0 || ($d['terms'] ?? false) !== true) fail(400);
    $t = useTicket($d, 'signup');
    // The birth date is used in the line above and nowhere else. It is not stored.
    if (!spend($t)) fail(403);
    if ($age < 18) reply(['error' => 'age'], 403);
    $made = locked(function () use ($t) {
        if (userOf($t['email']) !== '') return ''; // made on another device in the meantime
        $user = account($t['email']);
        if ($t['provider'] !== '') run('INSERT OR REPLACE INTO identities (provider, pid, user_id, at) VALUES (?, ?, ?, ?)', [$t['provider'], $t['pid'], $user, time()]);
        return $user;
    });
    if ($made === '') reply(['error' => 'late'], 403);
    enter($made, $t['email'], $t['how'], (bool) $t['mailed'], $d);
}
if ($route === 'POST auth/second') {
    $d = input();
    $code = text($d, 'code', 20);
    $t = useTicket($d, 'second');
    $has = second($t['user_id']);
    $ok = $has ? locked(function () use ($has, $t, $code) {
        $ok = checkSecond($has, $code, $t['id']);
        return $ok === '' || $ok === 'slow' || spend($t) ? $ok : '';
    }) : ''; // switched off in the meantime: start again
    if ($ok === 'slow') fail(429);
    if ($ok === '') fail(403);
    enter($t['user_id'], $t['email'], $t['how'], $t['mailed'] || $ok === 'email', $d);
}
if ($route === 'POST auth/second/resend') {
    $d = input();
    $t = useTicket($d, 'second');
    $has = second($t['user_id']);
    if (!$has || $has['kind'] !== 'email') fail(400);
    limit(['2:' . $t['user_id'] . ' ' . ip() => 5, '2:' . $t['user_id'] => 20]);
    mailCode(text($d, 'ticket', 100), $t['email'], 8);
    reply(new stdClass());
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
    arrive($row['id'], $email, 'password', false, $d);
}
if ($route === 'POST auth/otp') {
    $d = input();
    $email = email($d);
    if (!allowed($email)) fail(403);
    // For each hour. Someone who keeps asking for codes uses up only their own network's share and the strangers' share:
    // a device that has signed in to this account before has a share of its own.
    $user = userOf($email);
    $device = device($d);
    limit($user !== '' && isKnown($user, $device) ? ["e:$email $device" => 5]
        : ["e:$email " . ip() => 5, "e:$email" => 30, 'i:' . ip() => 20, 'all' => (int) $config['mails']]);
    // Many wrong codes for one address in a day: longer codes, so guessing stays hopeless and nobody is locked out.
    $id = secret();
    mailCode($id, $email, strikes("cw:$email", 86400) >= 20 ? 8 : 6, $device === '');
    reply(['id' => $id]); // the same for an address with and without an account
}
if ($route === 'POST auth/verify') {
    $d = input();
    $email = email($d);
    $code = text($d, 'token', 10);
    $here = "c:$email " . ip();
    $given = isset($d['id']) ? hash('sha256', text($d, 'id', 100)) : '';
    $ok = locked(function () use ($email, $code, $here, $given) {
        if (strikes($here, 3600) >= 15) return null;
        // An older app sends no id. It gets the newest code that an older app asked for from the same network address.
        $id = $given !== '' ? $given : (string) run('SELECT id FROM mail_codes WHERE email = ? AND ip = ? AND old_app = 1 ORDER BY expires DESC, rowid DESC LIMIT 1', [$email, ip()])->fetchColumn();
        $mine = run('SELECT 1 FROM mail_codes WHERE id = ? AND email = ?', [$id, $email])->fetchColumn();
        if ($mine && checkCode($id, $code)) return true;
        strike($here);
        strike("cw:$email");
        return false;
    });
    if ($ok === null) fail(429);
    if (!$ok) fail(403);
    sweep();
    $user = userOf($email);
    if ($user === '') welcome($email, 'code', true);
    arrive($user, $email, ($d['forgot'] ?? false) === true ? 'forgot' : 'code', true, $d);
}
if ($route === 'POST auth/token') {
    $d = input();
    $refresh = text($d, 'refresh_token', 100);
    $now = time();
    sweep();
    $row = run('SELECT u.id, u.email, s.started FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.refresh = ? AND s.refresh_expires > ? AND s.started > ?', [hash('sha256', $refresh), $now, $now - LONGEST])->fetch();
    if (!$row) fail(401);
    $end = (int) $row['started'] + LONGEST;
    $access = secret();
    run('UPDATE sessions SET access = ?, access_expires = ?, refresh_expires = ? WHERE refresh = ?', [hash('sha256', $access), min($now + 3600, $end), min($now + IDLE, $end), hash('sha256', $refresh)]);
    remember($row['id'], $d);
    reply(['access_token' => $access, 'refresh_token' => $refresh, 'expires_in' => min(3600, $end - $now), 'user' => ['id' => $row['id'], 'email' => $row['email']]]);
}

// ---- Links in emails about a new address
if (preg_match('~^(GET|POST) auth/email/(confirm|undo)$~D', $route, $o)) {
    $from = $o[1] === 'GET' ? $_GET : $_POST;
    if (($from['l'] ?? '') === 'id') $lang = 'id';
    $token = isset($from['t']) && is_string($from['t']) && preg_match('/^[a-f0-9]{64}$/D', $from['t']) ? $from['t'] : '';
    $hash = hash('sha256', $token);
    $now = time();
    $late = function () { page(say('This link does not work', 'Tautan ini tidak berfungsi'), say('It is too old or was used already.', 'Sudah terlalu lama atau sudah dipakai.'), '', '', 400); };
    if ($token === '') $late();
    if ($o[2] === 'confirm') {
        $row = run('SELECT * FROM changes WHERE id = ? AND done = 0 AND expires > ?', [$hash, $now])->fetch();
        if (!$row) $late();
        if ($o[1] === 'GET') page(say('Use this email for Notti?', 'Pakai email ini untuk Notti?'), $row['new'], $token, say('Yes, use it', 'Ya, pakai'));
        run('UPDATE changes SET opened = 1 WHERE id = ?', [$hash]);
        page(say('Almost done', 'Hampir selesai'), say('Go back to Notti and type your password to finish.', 'Kembali ke Notti dan ketik kata sandimu untuk menyelesaikan.'));
    }
    $row = run('SELECT * FROM changes WHERE undo = ? AND done > ?', [$hash, $now - 7 * 86400])->fetch();
    if (!$row) $late();
    if ($o[1] === 'GET') page(say('Go back to this email?', 'Kembali ke email ini?'), say("Your account will use {$row['old']} again. Every device is signed out.", "Akunmu akan memakai {$row['old']} lagi. Semua perangkat akan keluar."), $token, say('Yes, go back', 'Ya, kembalikan'));
    $ok = locked(function () use ($row) {
        $user = $row['user_id'];
        $other = userOf($row['old']);
        if ($other !== '' && $other !== $user) return false;
        run('UPDATE users SET email = ?, delete_at = 0 WHERE id = ?', [$row['old'], $user]);
        // Everything that was changed after the address goes back too: whoever changed it may have done more.
        run('INSERT OR REPLACE INTO passwords VALUES (?, ?)', [$user, $row['old_hash']]);
        run('UPDATE vaults SET by_password = ? WHERE user_id = ? AND salt = ?', [$row['old_lock'], $user, $row['old_salt']]);
        run('DELETE FROM identities WHERE user_id = ? AND at >= ?', [$user, $row['done']]);
        if (run('DELETE FROM second WHERE user_id = ? AND at >= ?', [$user, $row['done']])->rowCount()) run('DELETE FROM backups WHERE user_id = ?', [$user]);
        foreach (['second_new', 'sessions', 'tickets', 'grants', 'changes'] as $table) run("DELETE FROM $table WHERE user_id = ?", [$user]);
        return true;
    });
    if (!$ok) $late();
    page(say('Your email is back', 'Emailmu sudah kembali'), say('Every device is signed out. Sign in to Notti with this email and the password you had before.', 'Semua perangkat sudah keluar. Masuk ke Notti dengan email ini dan kata sandimu yang sebelumnya.'));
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

/** For steps that could take the account away: stops until the person typed a code from their email in the last ten minutes. */
function proven()
{
    if (!run('SELECT 1 FROM sessions WHERE access = ? AND proved > ?', [hash('sha256', token()), time() - PROVED])->fetchColumn()) need('proof');
}
$mine = function () use ($uid): string { return (string) run('SELECT email FROM users WHERE id = ?', [$uid])->fetchColumn(); };
function notice(string $email, string $en, string $id)
{
    tell($email, say('Notti: security change', 'Notti: perubahan keamanan'), say(
        "$en\n\nIf this was not you, open Notti, Settings, Account, Sign-in and security, and choose Sign out everywhere. Then set a new password.\n",
        "$id\n\nJika itu bukan kamu, buka Notti, Pengaturan, Akun, Masuk dan keamanan, lalu pilih Keluar di semua perangkat. Setelah itu buat kata sandi baru.\n"));
}
if ($route === 'GET auth/account') {
    $has = second($uid);
    $wait = run('SELECT new FROM changes WHERE user_id = ? AND done = 0 AND expires > ? ORDER BY expires DESC LIMIT 1', [$uid, time()])->fetchColumn();
    reply(['email' => $mine(), 'second' => $has ? $has['kind'] : '', 'backups' => (int) run('SELECT COUNT(*) FROM backups WHERE user_id = ?', [$uid])->fetchColumn(), 'new_email' => (string) $wait,
        'logins' => array_map(function ($r) { return ['at' => (int) $r['at'] * 1000] + $r; }, run('SELECT at, how, device, net FROM logins WHERE user_id = ? ORDER BY at DESC, rowid DESC LIMIT 10', [$uid])->fetchAll())]);
}
if ($route === 'POST auth/prove/start') {
    input();
    limit(["v:$uid" => 5]);
    mailCode("prove:$uid", $mine(), 6);
    $has = second($uid);
    reply(['app' => $has && $has['kind'] === 'app']);
}
if ($route === 'POST auth/prove') {
    $d = input();
    $code = text($d, 'code', 20);
    $has = second($uid);
    $app = $has && $has['kind'] === 'app' ? text($d, 'second', 20) : '';
    $ok = locked(function () use ($uid, $has, $code, $app) {
        $id = hash('sha256', "prove:$uid");
        if (!checkCode($id, $code, true)) return '';
        $ok = $app === '' ? 'email' : checkSecond($has, $app, '');
        if ($ok === '' || $ok === 'slow') return $ok;
        run('DELETE FROM mail_codes WHERE id = ?', [$id]);
        run('UPDATE sessions SET proved = ? WHERE access = ?', [time(), hash('sha256', token())]);
        return $ok;
    });
    if ($ok === 'slow') fail(429);
    if ($ok === '') fail(403);
    reply(new stdClass());
}
if ($route === 'POST auth/second/email' || $route === 'POST auth/second/app') {
    input();
    proven();
    // Without a password an authenticator would leave no first step to sign in with.
    if (!run('SELECT 1 FROM passwords WHERE user_id = ?', [$uid])->fetchColumn()) fail(409);
    if ($route === 'POST auth/second/email') {
        $codes = locked(function () use ($uid) {
            run('INSERT OR REPLACE INTO second VALUES (?, ?, ?, 0, ?)', [$uid, 'email', '', time()]);
            return newBackups($uid);
        });
        notice($mine(), 'Sign-in now also asks for a code from your email.', 'Saat masuk, Notti kini juga meminta kode dari emailmu.');
        reply(['codes' => $codes]);
    }
    $secret = random_bytes(20);
    run('INSERT OR REPLACE INTO second_new VALUES (?, ?, ?)', [$uid, lockText($secret, $uid), time() + 1800]);
    $key = base32($secret);
    reply(['key' => $key, 'link' => 'otpauth://totp/' . rawurlencode('Notti:' . $mine()) . "?secret=$key&issuer=Notti"]);
}
if ($route === 'POST auth/second/app/confirm') {
    $code = (string) preg_replace('/\s/', '', text(input(), 'code', 20));
    proven();
    $codes = locked(function () use ($uid, $code) {
        if (strikes("2t:$uid", 60) >= 8) return 'slow';
        strike("2t:$uid");
        $new = (string) run('SELECT secret FROM second_new WHERE user_id = ? AND expires > ?', [$uid, time()])->fetchColumn();
        $step = $new === '' ? 0 : appStep(openText($new, $uid), $code, 0);
        if (!$step) return null;
        run('INSERT OR REPLACE INTO second VALUES (?, ?, ?, ?, ?)', [$uid, 'app', $new, $step, time()]);
        run('DELETE FROM second_new WHERE user_id = ?', [$uid]);
        return newBackups($uid);
    });
    if ($codes === 'slow') fail(429);
    if (!$codes) fail(403);
    notice($mine(), 'Sign-in now also asks for a code from your authenticator app.', 'Saat masuk, Notti kini juga meminta kode dari aplikasi autentikator.');
    reply(['codes' => $codes]);
}
if ($route === 'POST auth/second/backups') {
    input();
    proven();
    if (!second($uid)) fail(409);
    $codes = locked(function () use ($uid) { return newBackups($uid); });
    notice($mine(), 'New backup codes were made. The old ones no longer work.', 'Kode cadangan baru dibuat. Kode yang lama tidak berlaku lagi.');
    reply(['codes' => $codes]);
}
if ($route === 'POST auth/second/off') {
    input();
    proven();
    locked(function () use ($uid) { foreach (['second', 'second_new', 'backups'] as $table) run("DELETE FROM $table WHERE user_id = ?", [$uid]); });
    notice($mine(), 'The second step at sign-in was switched off.', 'Langkah kedua saat masuk dimatikan.');
    reply(new stdClass());
}
if ($route === 'POST auth/everywhere') {
    input();
    run('DELETE FROM sessions WHERE user_id = ?', [$uid]);
    reply(new stdClass());
}
if ($route === 'POST auth/email') {
    $d = input();
    $new = email($d);
    proven();
    $old = $mine();
    if ($new === $old) fail(400);
    if (!allowed($new)) reply(['error' => 'denied'], 403);
    limit(["m:$uid" => 5, "m:$new" => 5]);
    $token = secret();
    run('DELETE FROM changes WHERE (user_id = ? AND done = 0) OR (done > 0 AND done < ?)', [$uid, time() - 7 * 86400]);
    $link = here() . "/auth/v1/email/confirm?t=$token&l=$lang";
    // The answer never says that an address is taken. That address hears about it instead.
    if (userOf($new) !== '' || held($new, $uid)) {
        tell($new, say('Notti: this email is in use', 'Notti: email ini sudah dipakai'), say("Someone wanted to use this email for another Notti account. It already has one, so nothing changed.\n", "Seseorang ingin memakai email ini untuk akun Notti lain. Email ini sudah punya akun, jadi tidak ada yang berubah.\n"));
        reply(new stdClass());
    }
    run('INSERT INTO changes VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?)', [hash('sha256', $token), $uid, $old, $new, time() + 86400, '', '', '', '']);
    if (!tell($new, say('Notti: confirm your new email', 'Notti: konfirmasi email barumu'), say("Open this link to use this email for Notti:\n\n$link\n\nIt works for 24 hours. If you did not ask for it, ignore this email.\n", "Buka tautan ini untuk memakai email ini di Notti:\n\n$link\n\nBerlaku 24 jam. Jika kamu tidak memintanya, abaikan email ini.\n"))) throw new RuntimeException('mail() failed');
    reply(new stdClass());
}
if ($route === 'POST auth/email/finish') {
    // The app makes the sign-in value from email and password, so a new address needs a new value.
    $d = input();
    $proof = text($d, 'password', 100);
    $next = text($d, 'next', 100);
    limit(["f:$uid" => 10]);
    $row = run('SELECT * FROM changes WHERE user_id = ? AND done = 0 AND expires > ? ORDER BY expires DESC LIMIT 1', [$uid, time()])->fetch();
    if (!$row || !$row['opened']) reply(['error' => 'unopened'], 409);
    $hash = (string) run('SELECT hash FROM passwords WHERE user_id = ?', [$uid])->fetchColumn();
    if ($hash === '' || !password_verify($proof, $hash)) fail(403);
    $nextHash = password_hash($next, PASSWORD_DEFAULT);
    $undo = secret();
    $ok = locked(function () use ($row, $uid, $hash, $nextHash, $undo) {
        if (userOf($row['new']) !== '' || held($row['new'], $uid)) return false;
        $v = run('SELECT salt, by_password FROM vaults WHERE user_id = ?', [$uid])->fetch() ?: ['salt' => '', 'by_password' => ''];
        if (!run('UPDATE changes SET done = ?, undo = ?, old_hash = ?, old_lock = ?, old_salt = ? WHERE id = ? AND done = 0', [time(), hash('sha256', $undo), $hash, $v['by_password'], $v['salt'], $row['id']])->rowCount()) return false;
        run('UPDATE users SET email = ? WHERE id = ?', [$row['new'], $uid]);
        run('UPDATE passwords SET hash = ? WHERE user_id = ?', [$nextHash, $uid]);
        foreach (['sessions', 'tickets', 'grants'] as $table) run("DELETE FROM $table WHERE user_id = ?", [$uid]);
        return true;
    });
    if (!$ok) fail(409);
    $link = here() . "/auth/v1/email/undo?t=$undo&l=$lang";
    tell($row['old'], say('Notti: your email was changed', 'Notti: emailmu diganti'), say("Your Notti account now uses another email.\n\nIf this was not you, open this link in the next 7 days to take it back:\n\n$link\n", "Akun Notti-mu sekarang memakai email lain.\n\nJika itu bukan kamu, buka tautan ini dalam 7 hari untuk mengembalikannya:\n\n$link\n"));
    reply(new stdClass());
}
if ($route === 'POST auth/delete') {
    input();
    proven();
    $at = time() + 30 * 86400;
    locked(function () use ($uid, $at) {
        run('UPDATE users SET delete_at = ? WHERE id = ?', [$at, $uid]);
        foreach (['sessions', 'tickets', 'grants'] as $table) run("DELETE FROM $table WHERE user_id = ?", [$uid]);
    });
    $day = gmdate('Y-m-d', $at);
    tell($mine(), say('Notti: account deletion', 'Notti: penghapusan akun'), say("Your Notti account and its synced data will be deleted on $day.\n\nChanged your mind, or was it not you? Sign in before that day and the account stays.\n", "Akun Notti-mu dan data tersinkronnya akan dihapus pada $day.\n\nBerubah pikiran, atau itu bukan kamu? Masuk sebelum hari itu dan akunmu tetap ada.\n"));
    reply(['at' => $at * 1000]);
}
if ($route === 'POST auth/password/set') {
    // Set or change. With by_password the key is locked again with the new password (after a recovery key).
    $d = input();
    $proof = text($d, 'password', 100);
    $lock = isset($d['by_password']) ? text($d, 'by_password', 200) : '';
    $hash = run('SELECT hash FROM passwords WHERE user_id = ?', [$uid])->fetchColumn();
    if ($lock === '' && $hash && password_verify($proof, $hash)) reply();
    if ($hash) proven(); // replacing a password takes more than an open session
    locked(function () use ($uid, $proof, $lock) {
        run('INSERT OR REPLACE INTO passwords VALUES (?, ?)', [$uid, password_hash($proof, PASSWORD_DEFAULT)]);
        if ($lock !== '') {
            run('UPDATE vaults SET by_password = ? WHERE user_id = ?', [$lock, $uid]);
            run('DELETE FROM sessions WHERE user_id = ? AND access != ?', [$uid, hash('sha256', token())]);
        }
    });
    if ($hash) tell($mine(), say('Notti: password changed', 'Notti: kata sandi diganti'), say(
        "Your Notti password was changed.\n\nIf this was not you, sign in with an emailed code and use your recovery key to set a new one.\n",
        "Kata sandi Notti-mu diganti.\n\nJika itu bukan kamu, masuk dengan kode email dan pakai kunci pemulihan untuk membuat yang baru.\n"));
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
