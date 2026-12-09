<?php
// PeerUp form mailer for cPanel hosting.
// Receives JSON from the React forms and sends email with PHP mail(),
// which on cPanel goes through the server's own mail system (no password needed).

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

$config = require __DIR__ . '/mail-config.php';
require_once __DIR__ . '/email-templates.php';
require_once __DIR__ . '/mail-lib.php';

function respond(int $status, array $body): void
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
    exit;
}

// --- CORS: only our own site may call this ----------------------------------
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '') {
    if (!in_array($origin, $config['allowed_origins'], true)) {
        respond(403, ['ok' => false, 'error' => 'origin_not_allowed']);
    }
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type');
}

if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    respond(204, []);
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    respond(405, ['ok' => false, 'error' => 'method_not_allowed']);
}

// --- Read input -------------------------------------------------------------
$raw = file_get_contents('php://input', false, null, 0, 20000);
$data = json_decode($raw ?: '', true);
if (!is_array($data)) {
    respond(400, ['ok' => false, 'error' => 'bad_request']);
}

// Honeypot: real visitors never fill the hidden "website" field. Bots do.
// Pretend success so bots don't learn anything.
if (!empty($data['website'])) {
    respond(200, ['ok' => true]);
}

// --- Rate limit per IP (only for requests that send email) ---------------------
// Checking a sign-up code sends nothing; it has its own attempt limit below.
$now = time();
if (($data['type'] ?? '') !== 'verify_code') {
    $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
    $rateFile = sys_get_temp_dir() . '/peerup_mail_' . hash('sha256', $ip);
    $hits = [];
    if (is_file($rateFile)) {
        $hits = json_decode((string) file_get_contents($rateFile), true) ?: [];
        $hits = array_values(array_filter($hits, fn($t) => is_int($t) && $t > $now - $config['rate_limit_seconds']));
    }
    if (count($hits) >= $config['rate_limit_max']) {
        respond(429, ['ok' => false, 'error' => 'too_many_requests']);
    }
    $hits[] = $now;
    @file_put_contents($rateFile, json_encode($hits), LOCK_EX);
}

// --- Field helpers ----------------------------------------------------------
// Single-line field: strip newlines (prevents header injection) and limit length.
function line(array $data, string $key, int $max = 200): string
{
    $v = isset($data[$key]) && is_scalar($data[$key]) ? (string) $data[$key] : '';
    $v = preg_replace('/[\r\n\t]+/', ' ', $v) ?? '';
    return mb_substr(trim($v), 0, $max);
}

// Multi-line field: keep newlines, limit length.
function text(array $data, string $key, int $max = 5000): string
{
    $v = isset($data[$key]) && is_scalar($data[$key]) ? (string) $data[$key] : '';
    return mb_substr(trim(str_replace("\r\n", "\n", $v)), 0, $max);
}

$type = line($data, 'type', 20);
$lang = line($data, 'lang', 5) === 'en' ? 'en' : 'mk';
$name = line($data, 'name');
$email = line($data, 'email');

// --- Sign-up email verification codes ------------------------------------------
// Codes are stored hashed, outside public_html (/home/<account>/peerup-codes),
// valid for 15 minutes, max 5 wrong tries per code.
const CODE_TTL = 900;
const CODE_MAX_TRIES = 5;

function codeFile(string $email): string
{
    $dir = dirname(__DIR__, 2) . '/peerup-codes';
    if (!is_dir($dir)) {
        @mkdir($dir, 0700, true);
    }
    return $dir . '/' . hash('sha256', strtolower($email)) . '.json';
}

function codeHash(string $email, string $code): string
{
    return hash('sha256', strtolower($email) . '|' . $code);
}

if ($type === 'signup_code' || $type === 'verify_code') {
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        respond(422, ['ok' => false, 'error' => 'invalid_fields']);
    }
    $file = codeFile($email);

    if ($type === 'signup_code') {
        $code = (string) random_int(100000, 999999);
        $saved = @file_put_contents($file, json_encode([
            'hash'  => codeHash($email, $code),
            'exp'   => $now + CODE_TTL,
            'tries' => 0,
        ]), LOCK_EX);
        if ($saved === false) {
            respond(500, ['ok' => false, 'error' => 'storage_failed']);
        }
        [$subject, $body, $html] = tplSignupCode($lang, $name, $code);
        if (!sendMail($config, $email, $subject, $body, null, $html)) {
            @unlink($file);
            respond(500, ['ok' => false, 'error' => 'send_failed']);
        }
        respond(200, ['ok' => true]);
    }

    // verify_code
    $code = preg_replace('/\D/', '', line($data, 'code', 20)) ?? '';
    $entry = is_file($file) ? json_decode((string) file_get_contents($file), true) : null;
    if (!is_array($entry) || ($entry['exp'] ?? 0) < $now) {
        @unlink($file);
        respond(422, ['ok' => false, 'error' => 'code_expired']);
    }
    if (($entry['tries'] ?? 0) >= CODE_MAX_TRIES) {
        @unlink($file);
        respond(429, ['ok' => false, 'error' => 'too_many_tries']);
    }
    if (!hash_equals((string) $entry['hash'], codeHash($email, $code))) {
        $entry['tries'] = ($entry['tries'] ?? 0) + 1;
        @file_put_contents($file, json_encode($entry), LOCK_EX);
        respond(422, ['ok' => false, 'error' => 'wrong_code']);
    }
    @unlink($file);
    respond(200, ['ok' => true]);
}

if ($name === '' || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respond(422, ['ok' => false, 'error' => 'invalid_fields']);
}

$sent = false;

switch ($type) {
    case 'contact':
        $message = text($data, 'message');
        if ($message === '') {
            respond(422, ['ok' => false, 'error' => 'invalid_fields']);
        }
        [$subject, $body, $html] = tplTeamContact($name, $email, $message);
        $sent = sendMail($config, $config['team_email'], $subject, $body, $email, $html);
        break;

    case 'booking':
        $phone = line($data, 'phone', 50);
        $mentor = line($data, 'mentor');
        $subject = line($data, 'subject');
        $date = line($data, 'date', 20);
        $time = line($data, 'time', 20);
        $price = line($data, 'price', 20);
        $notes = text($data, 'notes', 2000);
        if ($phone === '' || $subject === '' || $mentor === '') {
            respond(422, ['ok' => false, 'error' => 'invalid_fields']);
        }
        $booking = compact('name', 'email', 'phone', 'mentor', 'subject', 'date', 'time', 'price', 'notes');

        [$tSubject, $tBody, $tHtml] = tplTeamBooking($booking);
        $sent = sendMail($config, $config['team_email'], $tSubject, $tBody, $email, $tHtml);

        if ($sent) {
            [$sSubject, $sBody, $sHtml] = tplStudentBooking($lang, $booking);
            sendMail($config, $email, $sSubject, $sBody, $config['team_email'], $sHtml);
        }
        break;

    case 'mentor':
        $phone = line($data, 'phone', 50);
        $birthDate = line($data, 'birthDate', 20);
        $subjects = line($data, 'subjects', 500);
        $education = text($data, 'education', 2000);
        $achievements = text($data, 'achievements', 3000);
        $motivation = text($data, 'motivation', 3000);
        $availability = text($data, 'availability', 1000);

        [$tSubject, $tBody, $tHtml] = tplTeamMentor(compact(
            'name', 'email', 'phone', 'birthDate', 'subjects', 'education', 'achievements', 'motivation', 'availability'
        ));
        $sent = sendMail($config, $config['team_email'], $tSubject, $tBody, $email, $tHtml);

        if ($sent) {
            [$aSubject, $aBody, $aHtml] = tplApplicantMentor($lang, $name, $subjects);
            sendMail($config, $email, $aSubject, $aBody, $config['team_email'], $aHtml);
        }
        break;

    case 'subject_request':
        // A mentor asks the team to change their subject or add another one.
        $request = line($data, 'request', 20) === 'change' ? 'change' : 'add';
        $current = line($data, 'currentSubject', 100);
        $wanted = line($data, 'wantedSubject', 100);
        $note = text($data, 'note', 1500);
        if ($wanted === '') {
            respond(422, ['ok' => false, 'error' => 'invalid_fields']);
        }
        [$tSubject, $tBody, $tHtml] = tplTeamSubjectRequest(compact('name', 'email', 'request', 'current', 'wanted', 'note'));
        $sent = sendMail($config, $config['team_email'], $tSubject, $tBody, $email, $tHtml);
        break;

    default:
        respond(400, ['ok' => false, 'error' => 'unknown_type']);
}

if (!$sent) {
    respond(500, ['ok' => false, 'error' => 'send_failed']);
}

respond(200, ['ok' => true]);
