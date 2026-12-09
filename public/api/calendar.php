<?php
// Personal lesson calendar (supabase/calendar-feed.sql).
// https://peerup.mk/api/calendar.php?t=<secret token>
// Google / Apple / Outlook subscribe to this link and refresh it on their own.

declare(strict_types=1);

$config = require __DIR__ . '/mail-config.php';
require_once __DIR__ . '/email-templates.php'; // subjectMk()

function fail(int $status, string $msg): void
{
    http_response_code($status);
    header('Content-Type: text/plain; charset=utf-8');
    echo $msg;
    exit;
}

/** Escape a text value (RFC 5545). */
function icsText(string $s): string
{
    $s = str_replace(["\r\n", "\r"], "\n", $s);
    return strtr($s, ['\\' => '\\\\', ';' => '\;', ',' => '\,', "\n" => '\n']);
}

/** Fold lines longer than 75 bytes without splitting UTF-8 characters. */
function icsLine(string $line): string
{
    $out = '';
    $cur = '';
    foreach (preg_split('//u', $line, -1, PREG_SPLIT_NO_EMPTY) as $ch) {
        if (strlen($cur) + strlen($ch) > ($out === '' ? 75 : 74)) {
            $out .= ($out === '' ? '' : "\r\n ") . $cur;
            $cur = '';
        }
        $cur .= $ch;
    }
    return $out . ($out === '' ? '' : "\r\n ") . $cur . "\r\n";
}

function icsTime(string $iso): string
{
    return (new DateTimeImmutable($iso))->setTimezone(new DateTimeZone('UTC'))->format('Ymd\THis\Z');
}

$token = (string) ($_GET['t'] ?? '');
if (!preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $token)) {
    fail(404, 'Calendar not found');
}

$sbUrl = rtrim((string) ($config['supabase_url'] ?? ''), '/');
$sbKey = (string) ($config['supabase_key'] ?? '');
$ch = curl_init("$sbUrl/rest/v1/rpc/calendar_feed");
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_TIMEOUT => 15,
    CURLOPT_HTTPHEADER => ['apikey: ' . $sbKey, 'Authorization: Bearer ' . $sbKey, 'Content-Type: application/json'],
    CURLOPT_POSTFIELDS => json_encode(['p_token' => $token]),
]);
$raw = curl_exec($ch);
$status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);
$rows = is_string($raw) ? json_decode($raw, true) : null;
if ($status !== 200 || !is_array($rows)) {
    fail(503, 'Calendar temporarily unavailable');
}

$now = gmdate('Ymd\THis\Z');
$ics = "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//PeerUp//Lessons//MK\r\nCALSCALE:GREGORIAN\r\nMETHOD:PUBLISH\r\n"
    . icsLine('X-WR-CALNAME:PeerUp часови')
    . "X-WR-TIMEZONE:Europe/Skopje\r\nREFRESH-INTERVAL;VALUE=DURATION:PT1H\r\nX-PUBLISHED-TTL:PT1H\r\n";

foreach ($rows as $r) {
    if (empty($r['session_id']) || empty($r['start_time'])) continue;
    $subject = subjectMk((string) ($r['subject'] ?? ''));
    $other = trim((string) ($r['other_name'] ?? ''));
    $isMentor = ($r['role'] ?? '') === 'mentor';
    $title = 'PeerUp: ' . ($subject !== '' ? $subject : 'час')
        . ($other !== '' ? ($isMentor ? " со {$other}" : " – {$other}") : '');
    $link = (string) ($r['meet_link'] ?? '');
    $desc = ($isMentor ? 'Ученик' : 'Ментор') . ': ' . ($other !== '' ? $other : '–') . "\n"
        . ($link !== '' ? "Google Meet: {$link}\n" : "Линкот за Google Meet ќе се појави тука штом биде креиран.\n")
        . "\nhttps://peerup.mk/" . ($isMentor ? 'mentor' : 'student');

    $ics .= "BEGIN:VEVENT\r\n"
        . icsLine('UID:' . $r['session_id'] . '@peerup.mk')
        . "DTSTAMP:{$now}\r\n"
        . 'DTSTART:' . icsTime($r['start_time']) . "\r\n"
        . 'DTEND:' . icsTime((string) ($r['end_time'] ?: $r['start_time'])) . "\r\n"
        . icsLine('SUMMARY:' . icsText($title))
        . icsLine('DESCRIPTION:' . icsText($desc))
        . icsLine('LOCATION:' . icsText($link !== '' ? $link : 'Google Meet'))
        . ($link !== '' ? icsLine('URL:' . $link) : '')
        . "STATUS:CONFIRMED\r\nTRANSP:OPAQUE\r\n"
        . "BEGIN:VALARM\r\nACTION:DISPLAY\r\n" . icsLine('DESCRIPTION:' . icsText($title))
        . "TRIGGER:-PT15M\r\nEND:VALARM\r\n"
        . "END:VEVENT\r\n";
}
$ics .= "END:VCALENDAR\r\n";

header('Content-Type: text/calendar; charset=utf-8');
header('Content-Disposition: inline; filename="peerup.ics"');
header('Cache-Control: no-cache, max-age=0');
header('X-Robots-Tag: noindex');
echo $ics;
