<?php
// Google helpers for PeerUp: creates Google Meet links on the PeerUp Google
// account (peerup.lessons@gmail.com).
//
// Files that live OUTSIDE public_html (in /home/<account>/), never downloadable:
//   peerup-google-config.php   setup key + settings (see cpanel/ in the repo)
//   peerup-google-client.json  the OAuth client JSON downloaded from Google Cloud
//   peerup-google-token.json   written by google-connect.php after "Allow"

declare(strict_types=1);

const GOOGLE_SCOPES = [
    'https://www.googleapis.com/auth/calendar.events',
    'https://www.googleapis.com/auth/meetings.space.created',
];

function privateDir(): string
{
    return dirname(__DIR__, 2);
}

/** Settings + OAuth client, or null when setup isn't finished. */
function googleConfig(): ?array
{
    $file = privateDir() . '/peerup-google-config.php';
    if (!is_file($file)) {
        return null;
    }
    $cfg = require $file;
    if (!is_array($cfg)) {
        return null;
    }
    $clientFile = privateDir() . '/' . ($cfg['client_file'] ?? 'peerup-google-client.json');
    if (!is_file($clientFile)) {
        return null;
    }
    $json = json_decode((string) file_get_contents($clientFile), true);
    $client = $json['web'] ?? $json['installed'] ?? null;
    if (!is_array($client) || empty($client['client_id']) || empty($client['client_secret'])) {
        return null;
    }
    return [
        'client_id'     => $client['client_id'],
        'client_secret' => $client['client_secret'],
        'redirect_uri'  => $cfg['redirect_uri'] ?? 'https://peerup.mk/api/google-connect.php',
        'setup_key'     => (string) ($cfg['setup_key'] ?? ''),
        'timezone'      => $cfg['timezone'] ?? 'Europe/Skopje',
        'token_file'    => privateDir() . '/peerup-google-token.json',
    ];
}

/** Small JSON-over-HTTPS helper. Returns [statusCode, decodedBody]. */
function httpJson(string $method, string $url, array $headers = [], $body = null, bool $form = false): array
{
    $ch = curl_init($url);
    $h = $headers;
    if ($body !== null) {
        if ($form) {
            $payload = http_build_query($body);
            $h[] = 'Content-Type: application/x-www-form-urlencoded';
        } else {
            $payload = json_encode($body, JSON_UNESCAPED_UNICODE);
            $h[] = 'Content-Type: application/json';
        }
        curl_setopt($ch, CURLOPT_POSTFIELDS, $payload);
    }
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST  => $method,
        CURLOPT_HTTPHEADER     => $h,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 20,
    ]);
    $raw = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    if ($raw === false) {
        error_log('PeerUp HTTP error: ' . curl_error($ch) . " ($method " . strtok($url, '?') . ')');
    }
    curl_close($ch);
    $decoded = is_string($raw) ? json_decode($raw, true) : null;
    return [$status, is_array($decoded) ? $decoded : []];
}

function saveToken(array $cfg, array $token): bool
{
    $ok = @file_put_contents($cfg['token_file'], json_encode($token), LOCK_EX) !== false;
    if ($ok) {
        @chmod($cfg['token_file'], 0600);
    }
    return $ok;
}

/** A valid Google access token (refreshed when needed), or null. */
function googleAccessToken(array $cfg): ?string
{
    if (!is_file($cfg['token_file'])) {
        return null;
    }
    $token = json_decode((string) file_get_contents($cfg['token_file']), true);
    if (!is_array($token) || empty($token['refresh_token'])) {
        return null;
    }
    if (!empty($token['access_token']) && ($token['expires_at'] ?? 0) > time() + 60) {
        return $token['access_token'];
    }
    [$status, $res] = httpJson('POST', 'https://oauth2.googleapis.com/token', [], [
        'client_id'     => $cfg['client_id'],
        'client_secret' => $cfg['client_secret'],
        'refresh_token' => $token['refresh_token'],
        'grant_type'    => 'refresh_token',
    ], true);
    if ($status !== 200 || empty($res['access_token'])) {
        error_log('PeerUp Google token refresh failed: ' . ($res['error'] ?? $status));
        return null;
    }
    $token['access_token'] = $res['access_token'];
    $token['expires_at'] = time() + (int) ($res['expires_in'] ?? 3600);
    saveToken($cfg, $token);
    return $token['access_token'];
}

/**
 * Creates a Google Meet link.
 * 1) Meet API with "open" access: anyone with the link joins directly, no host
 *    needed to let people in (best for lessons without PeerUp in the call).
 * 2) Fallback: a Calendar event with a Meet link, student + mentor as guests
 *    (guests can't see each other's emails), so they can join when signed in
 *    with the invited address.
 * Returns ['link' => ..., 'method' => 'meet_open'|'meet'|'calendar'] or null.
 */
function createMeetLink(array $cfg, string $accessToken, array $lesson): ?array
{
    $auth = ['Authorization: Bearer ' . $accessToken];

    foreach ([['config' => ['accessType' => 'OPEN']], new stdClass()] as $i => $body) {
        [$status, $res] = httpJson('POST', 'https://meet.googleapis.com/v2/spaces', $auth, $body);
        if ($status === 200 && !empty($res['meetingUri'])) {
            $link = $res['meetingUri'];
            $invited = sendCalendarInvite($cfg, $accessToken, $lesson, $link);
            return ['link' => $link, 'method' => $i === 0 ? 'meet_open' : 'meet', 'invited' => $invited];
        }
        error_log('PeerUp Meet API create failed (' . $status . '): ' . ($res['error']['message'] ?? 'unknown'));
    }

    // Fallback: Calendar event with its own Meet link.
    if (empty($lesson['start']) || empty($lesson['end'])) {
        return null;
    }
    $event = calendarEventBody($cfg, $lesson);
    $event['conferenceData'] = ['createRequest' => [
        'requestId' => bin2hex(random_bytes(8)),
        'conferenceSolutionKey' => ['type' => 'hangoutsMeet'],
    ]];
    [$status, $res] = httpJson('POST',
        'https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=all',
        $auth, $event);
    if ($status === 200 && !empty($res['hangoutLink'])) {
        return ['link' => $res['hangoutLink'], 'method' => 'calendar', 'invited' => true];
    }
    error_log('PeerUp Calendar create failed (' . $status . '): ' . ($res['error']['message'] ?? 'unknown'));
    return null;
}

/**
 * The lesson as a Google Calendar event. Student and mentor are guests, so the
 * lesson lands in their own calendars (Gmail adds it automatically; iCloud,
 * Outlook etc. get an invite to accept). Guests can't see each other's emails.
 */
function calendarEventBody(array $cfg, array $lesson): array
{
    $subject = $lesson['subject'] ?: 'Lesson';
    $names = trim($lesson['student_name'] . ' / ' . $lesson['mentor_name'], ' /');
    return [
        'summary'     => 'PeerUp: ' . $subject . ($names !== '' ? " ($names)" : ''),
        'description' => "PeerUp lesson: $subject\n"
            . "Your lessons: https://peerup.mk\n"
            . 'Questions? info@peerup.mk',
        'start'       => ['dateTime' => $lesson['start'], 'timeZone' => $cfg['timezone']],
        'end'         => ['dateTime' => $lesson['end'], 'timeZone' => $cfg['timezone']],
        'attendees'   => array_values(array_filter([
            $lesson['student_email'] ? ['email' => $lesson['student_email']] : null,
            $lesson['mentor_email'] ? ['email' => $lesson['mentor_email']] : null,
        ])),
        'guestsCanSeeOtherGuests' => false,
        'guestsCanInviteOthers'   => false,
        'guestsCanModify'         => false,
        'reminders'   => ['useDefault' => false, 'overrides' => [
            ['method' => 'popup', 'minutes' => 60],
            ['method' => 'popup', 'minutes' => 10],
        ]],
    ];
}

/**
 * Best effort: puts the lesson + Meet link on the PeerUp calendar and sends a
 * calendar invite to the student and the mentor. Returns true when sent.
 */
function sendCalendarInvite(array $cfg, string $accessToken, array $lesson, string $link): bool
{
    if (empty($lesson['start']) || empty($lesson['end'])) {
        return false;
    }
    $event = calendarEventBody($cfg, $lesson);
    $event['location'] = $link;
    $event['description'] = "Google Meet: $link\n\n" . $event['description'];
    [$status] = httpJson('POST', 'https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=all',
        ['Authorization: Bearer ' . $accessToken], $event);
    if ($status !== 200) {
        error_log("PeerUp calendar invite failed ($status)");
        return false;
    }
    return true;
}
