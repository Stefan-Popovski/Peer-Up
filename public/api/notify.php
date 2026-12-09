<?php
// Called by the database (supabase/lesson-request-emails.sql) when a student
// proposes a lesson time or a mentor declines one. The request carries only an
// outbox id and a one-time token; what to send and to whom comes from the
// database, so this file can't be used to send mail anywhere else.

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

$config = require __DIR__ . '/mail-config.php';
require_once __DIR__ . '/email-templates.php';
require_once __DIR__ . '/mail-lib.php';

function respond(int $status, array $body): void
{
    http_response_code($status);
    echo json_encode($body);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    respond(405, ['ok' => false, 'error' => 'method_not_allowed']);
}

$data = json_decode((string) file_get_contents('php://input'), true);
$uuid = '/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i';
$id = (string) ($data['id'] ?? '');
$token = (string) ($data['token'] ?? '');
if (!preg_match($uuid, $id) || !preg_match($uuid, $token)) {
    respond(400, ['ok' => false, 'error' => 'bad_request']);
}

$sbUrl = rtrim((string) ($config['supabase_url'] ?? ''), '/');
$sbKey = (string) ($config['supabase_key'] ?? '');
if ($sbUrl === '' || $sbKey === '') {
    respond(500, ['ok' => false, 'error' => 'not_configured']);
}

$ch = curl_init("$sbUrl/rest/v1/rpc/peerup_outbox_take");
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => ['apikey: ' . $sbKey, 'Authorization: Bearer ' . $sbKey, 'Content-Type: application/json'],
    CURLOPT_POSTFIELDS => json_encode(['p_id' => $id, 'p_token' => $token]),
]);
$raw = curl_exec($ch);
$status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

$job = is_string($raw) ? json_decode($raw, true) : null;
if ($status !== 200 || !is_array($job) || empty($job['to_email'])) {
    // Unknown, already sent, expired or wrong token.
    respond(404, ['ok' => false, 'error' => 'nothing_to_send']);
}

$to = (string) $job['to_email'];
if (!filter_var($to, FILTER_VALIDATE_EMAIL)) {
    respond(422, ['ok' => false, 'error' => 'bad_recipient']);
}
$name = trim((string) ($job['to_name'] ?? ''));
$kind = (string) ($job['kind'] ?? '');

// Mentor change requests (supabase/mentor-change-requests.sql).
if (in_array($kind, ['mentor_request_received', 'mentor_request_approved', 'mentor_request_denied'], true)) {
    $pl = is_array($job['payload'] ?? null) ? $job['payload'] : [];
    $rk = ($pl['request_kind'] ?? '') === 'subject' ? 'subject' : 'profile';
    $ch = is_array($pl['changes'] ?? null) ? $pl['changes'] : [];
    $cur = is_array($pl['current'] ?? null) ? $pl['current'] : [];
    $note = trim((string) ($pl['admin_note'] ?? ''));
    $stage = substr($kind, strlen('mentor_request_'));
    [$subject, $text, $html] = tplMentorRequest($stage, $name, $rk, $ch, $cur, $note);
    $sent = sendMail($config, $to, $subject, $text, $config['team_email'] ?? null, $html);
    if ($stage === 'received' && !empty($config['team_email'])) {
        [$tS, $tT, $tH] = tplMentorRequest('team', $name, $rk, $ch, $cur, '', $to);
        sendMail($config, $config['team_email'], $tS, $tT, $to, $tH);
    }
    respond($sent ? 200 : 500, ['ok' => $sent]);
}
// Mentor application decided (supabase/application-decision-emails.sql).
if ($kind === 'application_accepted' || $kind === 'application_denied') {
    $pl = is_array($job['payload'] ?? null) ? $job['payload'] : [];
    [$subject, $text, $html] = $kind === 'application_accepted'
        ? tplApplicationAccepted($name, $to, (string) ($pl['subjects'] ?? ''), !empty($pl['has_account']))
        : tplApplicationDenied($name);
    $sent = sendMail($config, $to, $subject, $text, $config['team_email'] ?? null, $html);
    respond($sent ? 200 : 500, ['ok' => $sent]);
}

$other = trim((string) ($job['other_name'] ?? ''));
$when = lessonWhen((string) ($job['start_time'] ?? ''), (string) ($job['end_time'] ?? ''));

if (($job['kind'] ?? '') === 'lesson_request') {
    [$subject, $text, $html] = tplLessonRequest($name, $other !== '' ? $other : 'Ученик', $when, (string) ($job['note'] ?? ''));
} elseif (($job['kind'] ?? '') === 'lesson_declined') {
    [$subject, $text, $html] = tplLessonDeclined($name, $other !== '' ? $other : 'Менторот', $when);
} else {
    respond(422, ['ok' => false, 'error' => 'unknown_kind']);
}

$sent = sendMail($config, $to, $subject, $text, null, $html);
respond($sent ? 200 : 500, ['ok' => $sent]);
