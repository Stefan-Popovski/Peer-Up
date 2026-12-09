<?php
// Creates the Google Meet link for a confirmed lesson, saves it on the lesson
// in Supabase and emails the student and the mentor.
//
// Called after a student books an open slot (or the mentor clicks "Accept"/"Create Meet link"):
//   POST /api/create-meet.php  {"session_id": "...", "lang": "mk"}
//   Authorization: Bearer <the mentor's Supabase access token>
// Only the mentor or the student of that lesson can create its link.

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

$config = require __DIR__ . '/mail-config.php';
require_once __DIR__ . '/email-templates.php';
require_once __DIR__ . '/mail-lib.php';
require_once __DIR__ . '/google-lib.php';

function respond(int $status, array $body): void
{
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_UNICODE);
    exit;
}

// --- CORS: only our own site ---------------------------------------------------
$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '') {
    if (!in_array($origin, $config['allowed_origins'], true)) {
        respond(403, ['ok' => false, 'error' => 'origin_not_allowed']);
    }
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
    header('Access-Control-Allow-Methods: POST, OPTIONS');
    header('Access-Control-Allow-Headers: Content-Type, Authorization');
}
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    respond(204, []);
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    respond(405, ['ok' => false, 'error' => 'method_not_allowed']);
}

$data = json_decode((string) file_get_contents('php://input', false, null, 0, 10000), true);
$sessionId = is_array($data) && is_scalar($data['session_id'] ?? null) ? (string) $data['session_id'] : '';
$lang = (is_array($data) && ($data['lang'] ?? '') === 'en') ? 'en' : 'mk';
if (!preg_match('/^[A-Za-z0-9-]{1,64}$/', $sessionId)) {
    respond(400, ['ok' => false, 'error' => 'bad_request']);
}

// --- Who is calling? (Supabase checks the login token) ----------------------------
// Token comes in the Authorization header; some hosts strip that header, so the
// site also sends it in the JSON body.
$authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? $_SERVER['REDIRECT_HTTP_AUTHORIZATION'] ?? '';
$userToken = preg_match('/^Bearer\s+([A-Za-z0-9._-]+)$/', $authHeader, $m) ? $m[1]
    : (is_string($data['access_token'] ?? null) && preg_match('/^[A-Za-z0-9._-]+$/', $data['access_token']) ? $data['access_token'] : '');
if ($userToken === '') {
    respond(401, ['ok' => false, 'error' => 'not_logged_in']);
}
$sbUrl = rtrim((string) ($config['supabase_url'] ?? ''), '/');
$sbHeaders = ['apikey: ' . ($config['supabase_key'] ?? ''), 'Authorization: Bearer ' . $userToken];

[$status, $user] = httpJson('GET', "$sbUrl/auth/v1/user", $sbHeaders);
if ($status !== 200 || empty($user['id'])) {
    respond(401, ['ok' => false, 'error' => 'not_logged_in']);
}

// --- Load the lesson (with the mentor's own permissions) ---------------------------
$select = 'id,status,teacher_id,learner_id,meet_link,subjects(name),availability(start_time,end_time),'
    . 'teacher:teacher_id(full_name,email),learner:learner_id(full_name,email)';
[$status, $rows] = httpJson('GET', "$sbUrl/rest/v1/sessions?id=eq." . rawurlencode($sessionId) . '&select=' . rawurlencode($select), $sbHeaders);
$lesson = ($status === 200 && isset($rows[0])) ? $rows[0] : null;
if (!$lesson) {
    respond(404, ['ok' => false, 'error' => 'lesson_not_found']);
}
// The lesson's mentor or its student (booking an open slot confirms it right away).
if (!in_array($user['id'], [$lesson['teacher_id'] ?? '', $lesson['learner_id'] ?? ''], true)) {
    respond(403, ['ok' => false, 'error' => 'not_your_lesson']);
}
if (($lesson['status'] ?? '') !== 'confirmed') {
    respond(409, ['ok' => false, 'error' => 'not_confirmed']);
}
if (!empty($lesson['meet_link'])) {
    respond(200, ['ok' => true, 'meet_link' => $lesson['meet_link'], 'existing' => true]);
}

// One link per lesson, even if "Accept" is clicked twice.
$lock = fopen(sys_get_temp_dir() . '/peerup_meet_' . hash('sha256', $sessionId), 'c');
if (!$lock || !flock($lock, LOCK_EX | LOCK_NB)) {
    respond(409, ['ok' => false, 'error' => 'already_creating']);
}

// --- Create the Meet link ----------------------------------------------------------
$gcfg = googleConfig();
$accessToken = $gcfg ? googleAccessToken($gcfg) : null;
if (!$gcfg || !$accessToken) {
    respond(503, ['ok' => false, 'error' => 'google_not_connected']);
}

$tz = new DateTimeZone($gcfg['timezone']);
$start = $end = null;
if (!empty($lesson['availability']['start_time'])) {
    $start = (new DateTimeImmutable($lesson['availability']['start_time']))->setTimezone($tz);
    $end = !empty($lesson['availability']['end_time'])
        ? (new DateTimeImmutable($lesson['availability']['end_time']))->setTimezone($tz)
        : $start->modify('+60 minutes');
}

$info = [
    'id'            => $sessionId,
    'subject'       => (string) ($lesson['subjects']['name'] ?? ''),
    'student_name'  => (string) ($lesson['learner']['full_name'] ?? ''),
    'student_email' => filter_var($lesson['learner']['email'] ?? '', FILTER_VALIDATE_EMAIL) ?: '',
    'mentor_name'   => (string) ($lesson['teacher']['full_name'] ?? ''),
    'mentor_email'  => filter_var($lesson['teacher']['email'] ?? '', FILTER_VALIDATE_EMAIL) ?: '',
    'start'         => $start ? $start->format(DateTimeInterface::RFC3339) : '',
    'end'           => $end ? $end->format(DateTimeInterface::RFC3339) : '',
];

$meet = createMeetLink($gcfg, $accessToken, $info);
if (!$meet) {
    respond(502, ['ok' => false, 'error' => 'meet_failed']);
}

// --- Save it on the lesson --------------------------------------------------------
[$status, $updated] = httpJson('PATCH', "$sbUrl/rest/v1/sessions?id=eq." . rawurlencode($sessionId),
    array_merge($sbHeaders, ['Prefer: return=representation']), ['meet_link' => $meet['link']]);
$saved = $status >= 200 && $status < 300 && !empty($updated);
if (!$saved) {
    error_log("PeerUp: Meet link created but not saved for lesson $sessionId ($status)");
}

// --- Email both -----------------------------------------------------------------------
$when = $start ? $start->format('d.m.Y') . ', ' . $start->format('H:i') . ($end ? '–' . $end->format('H:i') : '') : '';
$emailed = 0;
foreach ([
    ['student', $info['student_email'], $info['student_name'], $info['mentor_name']],
    ['mentor', $info['mentor_email'], $info['mentor_name'], $info['student_name']],
] as [$role, $to, $name, $other]) {
    if ($to === '') {
        continue;
    }
    [$subject, $text, $html] = tplLessonConfirmed($lang, $role, $name, $other, $info['subject'], $when, $meet['link']);
    if (sendMail($config, $to, $subject, $text, $config['team_email'], $html)) {
        $emailed++;
    }
}

respond(200, [
    'ok'        => true,
    'meet_link' => $meet['link'],
    'method'    => $meet['method'],
    'invited'   => !empty($meet['invited']),
    'saved'     => $saved,
    'emailed'   => $emailed,
]);
