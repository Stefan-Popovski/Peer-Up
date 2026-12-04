<?php
// PeerUp form mailer for cPanel hosting.
// Receives JSON from the React forms and sends email with PHP mail(),
// which on cPanel goes through the server's own mail system (no password needed).

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

$config = require __DIR__ . '/mail-config.php';
require_once __DIR__ . '/email-templates.php';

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

function encodeHeader(string $s): string
{
    return '=?UTF-8?B?' . base64_encode($s) . '?=';
}

// SMTP login settings live OUTSIDE public_html so the password can never be
// downloaded: /home/<account>/peerup-smtp-config.php (see cpanel/ in the repo).
function smtpConfig(): ?array
{
    $file = dirname(__DIR__, 2) . '/peerup-smtp-config.php';
    if (!is_file($file)) {
        return null;
    }
    $smtp = require $file;
    return is_array($smtp) && !empty($smtp['username']) && !empty($smtp['password'])
        && strncmp($smtp['password'], 'PUT-', 4) !== 0 ? $smtp : null;
}

/** Minimal SMTP client: implicit TLS (465) + AUTH LOGIN. Returns true when the server accepted the message. */
function smtpSend(array $smtp, string $from, string $to, string $message): bool
{
    $host = $smtp['host'] ?? '127.0.0.1';
    $port = (int) ($smtp['port'] ?? 465);
    $isLocal = in_array($host, ['127.0.0.1', 'localhost'], true);
    $ctx = stream_context_create(['ssl' => [
        // Connecting to the same server over loopback: the certificate is for the
        // domain name, not "localhost", so name checks are skipped only in that case.
        'verify_peer'      => !$isLocal,
        'verify_peer_name' => !$isLocal,
        'allow_self_signed' => $isLocal,
    ]]);
    $fp = @stream_socket_client("ssl://$host:$port", $errno, $errstr, 15, STREAM_CLIENT_CONNECT, $ctx);
    if (!$fp) {
        error_log("PeerUp SMTP connect failed: $errno $errstr");
        return false;
    }
    stream_set_timeout($fp, 15);

    $read = function () use ($fp): string {
        $out = '';
        while (($line = fgets($fp, 515)) !== false) {
            $out .= $line;
            if (strlen($line) < 4 || $line[3] === ' ') {
                break; // last line of a (multi-line) reply
            }
        }
        return $out;
    };
    // $label is what gets logged on failure, so login details and message
    // contents never end up in the error log.
    $cmd = function (string $line, array $okCodes, string $label) use ($fp, $read): bool {
        fwrite($fp, $line . "\r\n");
        $reply = $read();
        if (!in_array((int) substr($reply, 0, 3), $okCodes, true)) {
            error_log("PeerUp SMTP error at $label: " . trim($reply));
            return false;
        }
        return true;
    };

    $ok = in_array((int) substr($read(), 0, 3), [220], true)
        && $cmd('EHLO peerup.mk', [250], 'EHLO')
        && $cmd('AUTH LOGIN', [334], 'AUTH')
        && $cmd(base64_encode($smtp['username']), [334], 'username')
        && $cmd(base64_encode($smtp['password']), [235], 'password (login rejected)')
        && $cmd("MAIL FROM:<$from>", [250], 'MAIL FROM')
        && $cmd("RCPT TO:<$to>", [250, 251], 'RCPT TO')
        && $cmd('DATA', [354], 'DATA')
        // Dot-stuffing: a line starting with "." must be sent as "..".
        && $cmd(preg_replace('/^\./m', '..', $message) . "\r\n.", [250], 'message body');

    @fwrite($fp, "QUIT\r\n");
    fclose($fp);
    return $ok;
}

/**
 * Sends one email. $body is the plain-text version; when $html is given the
 * email is sent as multipart/alternative (designed HTML + plain-text fallback).
 */
function sendMail(array $config, string $to, string $subject, string $body, ?string $replyTo = null, ?string $html = null): bool
{
    $from = $config['from_email'];
    $domain = substr(strrchr($from, '@') ?: '@peerup.mk', 1);
    $headers = [
        'Date: ' . date('r'),
        'Message-ID: <' . bin2hex(random_bytes(12)) . '@' . $domain . '>',
        'From: ' . encodeHeader($config['from_name']) . ' <' . $from . '>',
        'To: <' . $to . '>',
        'Subject: ' . encodeHeader($subject),
        'MIME-Version: 1.0',
    ];
    if ($replyTo) {
        $headers[] = 'Reply-To: ' . $replyTo;
    }

    if ($html !== null) {
        $boundary = 'peerup_' . bin2hex(random_bytes(10));
        $headers[] = 'Content-Type: multipart/alternative; boundary="' . $boundary . '"';
        $encodedBody = "--$boundary\r\n"
            . "Content-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode($body))
            . "--$boundary\r\n"
            . "Content-Type: text/html; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n"
            . chunk_split(base64_encode($html))
            . "--$boundary--\r\n";
    } else {
        $headers[] = 'Content-Type: text/plain; charset=UTF-8';
        $headers[] = 'Content-Transfer-Encoding: base64';
        $encodedBody = chunk_split(base64_encode($body));
    }

    // Preferred: log in to the mailbox and send over SMTP (works even when the
    // host silently disables PHP mail()).
    $smtp = smtpConfig();
    if ($smtp) {
        return smtpSend($smtp, $from, $to, implode("\r\n", $headers) . "\r\n\r\n" . $encodedBody);
    }

    // Fallback: PHP mail(). To and Subject are passed separately here.
    $mailHeaders = array_values(array_filter($headers, fn($h) => strncmp($h, 'To:', 3) !== 0 && strncmp($h, 'Subject:', 8) !== 0));
    return mail($to, encodeHeader($subject), $encodedBody, implode("\r\n", $mailHeaders), '-f' . $from);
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

    default:
        respond(400, ['ok' => false, 'error' => 'unknown_type']);
}

if (!$sent) {
    respond(500, ['ok' => false, 'error' => 'send_failed']);
}

respond(200, ['ok' => true]);
