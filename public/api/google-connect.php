<?php
// One-time setup page: connects the PeerUp Google account so the site can
// create Google Meet links.
//
// Open:  https://peerup.mk/api/google-connect.php?key=<setup_key>
// (setup_key is in /home/<account>/peerup-google-config.php)
// then sign in with peerup.lessons@gmail.com and click Allow.

declare(strict_types=1);

require_once __DIR__ . '/google-lib.php';

header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Cache-Control: no-store');

function page(string $title, string $message, bool $ok = false): void
{
    $color = $ok ? '#0f9d58' : '#d93025';
    header('Content-Type: text/html; charset=utf-8');
    echo '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<meta name="robots" content="noindex"><title>PeerUp – Google</title></head>'
        . '<body style="font-family:system-ui,Segoe UI,Arial,sans-serif;background:#0b1220;color:#e5e7eb;display:flex;min-height:100vh;align-items:center;justify-content:center;margin:0">'
        . '<div style="max-width:520px;background:#111a2e;border:1px solid #1f2a44;border-radius:18px;padding:32px">'
        . '<h1 style="margin:0 0 12px;font-size:22px;color:' . $color . '">' . htmlspecialchars($title) . '</h1>'
        . '<p style="margin:0;line-height:1.6">' . $message . '</p></div></body></html>';
    exit;
}

$cfg = googleConfig();
if (!$cfg) {
    page('Setup not finished', 'Upload <b>peerup-google-config.php</b> and <b>peerup-google-client.json</b> to your home folder (next to public_html), then open this page again.');
}
if (strlen($cfg['setup_key']) < 16 || strncmp($cfg['setup_key'], 'PUT-', 4) === 0) {
    page('Setup key missing', 'Set a long random <b>setup_key</b> in peerup-google-config.php.');
}

session_name('peerup_google_setup');
session_set_cookie_params(['lifetime' => 0, 'path' => '/api/', 'secure' => true, 'httponly' => true, 'samesite' => 'Lax']);
session_start();

// --- Step 2: Google sends the user back here -----------------------------------
if (isset($_GET['code']) || isset($_GET['error'])) {
    $expected = $_SESSION['google_state'] ?? '';
    unset($_SESSION['google_state']);
    if ($expected === '' || !hash_equals($expected, (string) ($_GET['state'] ?? ''))) {
        page('Link expired', 'Please open the setup link (with ?key=…) again and retry.');
    }
    if (isset($_GET['error'])) {
        page('Not connected', 'Google said: ' . htmlspecialchars((string) $_GET['error']) . '. You can try again.');
    }

    [$status, $res] = httpJson('POST', 'https://oauth2.googleapis.com/token', [], [
        'code'          => (string) $_GET['code'],
        'client_id'     => $cfg['client_id'],
        'client_secret' => $cfg['client_secret'],
        'redirect_uri'  => $cfg['redirect_uri'],
        'grant_type'    => 'authorization_code',
    ], true);
    if ($status !== 200 || empty($res['refresh_token'])) {
        page('Not connected', 'Google did not return a long-term key (' . htmlspecialchars((string) ($res['error'] ?? $status)) . '). Please try again.');
    }

    $granted = explode(' ', (string) ($res['scope'] ?? ''));
    $missing = array_diff(GOOGLE_SCOPES, $granted);

    // Which account was connected: the primary calendar's name is its email.
    // (events.list is allowed with the calendar.events permission; calendars.get is not.)
    [, $cal] = httpJson('GET', 'https://www.googleapis.com/calendar/v3/calendars/primary/events?maxResults=1', ['Authorization: Bearer ' . $res['access_token']]);
    $account = (string) ($cal['summary'] ?? 'your Google account');

    $saved = saveToken($cfg, [
        'refresh_token' => $res['refresh_token'],
        'access_token'  => $res['access_token'],
        'expires_at'    => time() + (int) ($res['expires_in'] ?? 3600),
        'account'       => $account,
        'connected_at'  => gmdate('c'),
    ]);
    if (!$saved) {
        page('Not saved', 'Connected, but the key could not be saved on the server (folder permissions).');
    }

    $note = $missing
        ? '<br><br><b>Warning:</b> some permissions were not ticked (' . htmlspecialchars(implode(', ', $missing)) . '). Open the setup link again and tick all boxes.'
        : '';
    page('Google connected ✓', 'PeerUp can now create Google Meet links with <b>' . htmlspecialchars($account) . '</b>.' . $note, !$missing);
}

// --- Step 1: start (needs the setup key) -----------------------------------------
if (!hash_equals($cfg['setup_key'], (string) ($_GET['key'] ?? ''))) {
    http_response_code(403);
    page('Not allowed', 'This page needs the setup key.');
}

$state = bin2hex(random_bytes(16));
$_SESSION['google_state'] = $state;
header('Location: https://accounts.google.com/o/oauth2/v2/auth?' . http_build_query([
    'client_id'              => $cfg['client_id'],
    'redirect_uri'           => $cfg['redirect_uri'],
    'response_type'          => 'code',
    'scope'                  => implode(' ', GOOGLE_SCOPES),
    'access_type'            => 'offline',
    'prompt'                 => 'consent',
    'include_granted_scopes' => 'true',
    'state'                  => $state,
]));
exit;
