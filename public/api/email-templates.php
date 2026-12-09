<?php
// PeerUp email templates. Each template returns [subject, plainText, html].
// HTML uses tables + inline styles so it looks right in Gmail, Outlook and Apple Mail.

declare(strict_types=1);

const BRAND_TEAL  = '#096882';
const BRAND_CYAN  = '#00d9d0';
const BRAND_NAVY  = '#071b3a';
const BRAND_MUTED = '#5b6b80';
const BRAND_BG    = '#f2f6f8';
const BRAND_LINE  = '#e3eaee';
const SITE_URL    = 'https://peerup.mk';

function esc(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** Escaped text with line breaks kept. */
function escMultiline(string $s): string
{
    return nl2br(esc($s), false);
}

function emailButton(string $href, string $label): string
{
    return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 4px;"><tr>'
        . '<td style="border-radius:12px;background:' . BRAND_TEAL . ';">'
        . '<a href="' . esc($href) . '" style="display:inline-block;padding:13px 26px;font-family:Arial,Helvetica,sans-serif;'
        . 'font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:12px;">' . esc($label) . '</a>'
        . '</td></tr></table>';
}

/**
 * Label/value rows. $rows = [['Label', 'value', multiline?], ...]. Empty values show as "–".
 */
function emailFields(array $rows): string
{
    $html = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" '
        . 'style="border:1px solid ' . BRAND_LINE . ';border-radius:14px;border-collapse:separate;overflow:hidden;">';
    $i = 0;
    foreach ($rows as $row) {
        [$label, $value] = $row;
        $multi = $row[2] ?? false;
        $value = trim((string) $value) === '' ? '–' : (string) $value;
        $border = $i++ > 0 ? 'border-top:1px solid ' . BRAND_LINE . ';' : '';
        $html .= '<tr><td style="' . $border . 'padding:12px 16px;font-family:Arial,Helvetica,sans-serif;">'
            . '<div style="font-size:11px;font-weight:bold;letter-spacing:.06em;text-transform:uppercase;color:' . BRAND_MUTED . ';margin-bottom:4px;">' . esc($label) . '</div>'
            . '<div style="font-size:15px;line-height:1.5;color:' . BRAND_NAVY . ';">' . ($multi ? escMultiline($value) : esc($value)) . '</div>'
            . '</td></tr>';
    }
    return $html . '</table>';
}

/** Highlighted note box (e.g. "what happens next"). */
function emailNote(string $title, string $bodyHtml): string
{
    return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px;">'
        . '<tr><td style="background:#e8f6f8;border-left:4px solid ' . BRAND_CYAN . ';border-radius:10px;padding:14px 16px;'
        . 'font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:' . BRAND_NAVY . ';">'
        . '<strong style="display:block;margin-bottom:4px;">' . esc($title) . '</strong>' . $bodyHtml
        . '</td></tr></table>';
}

/**
 * Full email page.
 * $badge: small label above the heading (e.g. "Нова апликација").
 * $contentHtml: already-escaped HTML.
 */
function emailLayout(string $lang, string $preheader, string $badge, string $heading, string $contentHtml, string $footerNote): string
{
    $tagline = $lang === 'en' ? 'Peer-to-peer tutoring in Macedonia' : 'Приватни часови од млади ментори';
    return '<!doctype html><html lang="' . ($lang === 'en' ? 'en' : 'mk') . '"><head><meta charset="utf-8">'
        . '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only">'
        . '<title>' . esc($heading) . '</title></head>'
        . '<body style="margin:0;padding:0;background:' . BRAND_BG . ';">'
        // Hidden preview text shown in the inbox list
        . '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">' . esc($preheader) . '</div>'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:' . BRAND_BG . ';">'
        . '<tr><td align="center" style="padding:28px 12px;">'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">'

        // Header: wordmark
        . '<tr><td style="padding:0 4px 18px;font-family:Arial,Helvetica,sans-serif;">'
        . '<a href="' . SITE_URL . '" style="text-decoration:none;font-size:26px;font-weight:800;letter-spacing:-.5px;">'
        . '<span style="color:' . BRAND_NAVY . ';">Peer</span><span style="color:' . BRAND_TEAL . ';">Up</span></a>'
        . '<div style="font-size:12px;color:' . BRAND_MUTED . ';margin-top:2px;">' . esc($tagline) . '</div>'
        . '</td></tr>'

        // Card
        . '<tr><td style="background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 2px 10px rgba(7,27,58,.06);">'
        . '<div style="height:6px;background:' . BRAND_TEAL . ';background-image:linear-gradient(90deg,' . BRAND_TEAL . ',' . BRAND_CYAN . ');"></div>'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
        . '<td style="padding:28px 28px 30px;font-family:Arial,Helvetica,sans-serif;color:' . BRAND_NAVY . ';">'
        . ($badge !== ''
            ? '<div style="display:inline-block;background:#e6f2f5;color:' . BRAND_TEAL . ';font-size:12px;font-weight:bold;'
              . 'padding:5px 11px;border-radius:999px;margin-bottom:14px;">' . esc($badge) . '</div>'
            : '')
        . '<h1 style="margin:0 0 14px;font-size:23px;line-height:1.3;color:' . BRAND_NAVY . ';">' . esc($heading) . '</h1>'
        . $contentHtml
        . '</td></tr></table></td></tr>'

        // Footer
        . '<tr><td style="padding:20px 8px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:' . BRAND_MUTED . ';text-align:center;">'
        . esc($footerNote) . '<br>'
        . '<a href="' . SITE_URL . '" style="color:' . BRAND_TEAL . ';text-decoration:none;font-weight:bold;">peerup.mk</a>'
        . ' &nbsp;·&nbsp; <a href="mailto:info@peerup.mk" style="color:' . BRAND_TEAL . ';text-decoration:none;">info@peerup.mk</a>'
        . '</td></tr>'

        . '</table></td></tr></table></body></html>';
}

function p(string $html, string $extraStyle = ''): string
{
    return '<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:' . BRAND_NAVY . ';' . $extraStyle . '">' . $html . '</p>';
}

// ---------------------------------------------------------------------------
// 1. Sign-up verification code (to the user)
// ---------------------------------------------------------------------------
function tplSignupCode(string $lang, string $name, string $code): array
{
    $en = $lang === 'en';
    $hi = $name !== '' ? ($en ? "Hi $name," : "Здраво $name,") : ($en ? 'Hi,' : 'Здраво,');
    $subject = $en ? "$code is your PeerUp verification code" : "$code е вашиот PeerUp код за потврда";

    $codeBox = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 18px;">'
        . '<tr><td align="center" style="background:' . BRAND_BG . ';border:1px dashed #b9d3da;border-radius:16px;padding:20px 10px;">'
        . '<div style="font-size:12px;font-weight:bold;letter-spacing:.08em;text-transform:uppercase;color:' . BRAND_MUTED . ';margin-bottom:8px;">'
        . ($en ? 'Your code' : 'Вашиот код') . '</div>'
        . '<div style="font-family:\'Courier New\',Courier,monospace;font-size:38px;font-weight:bold;letter-spacing:10px;color:' . BRAND_TEAL . ';">' . esc($code) . '</div>'
        . '</td></tr></table>';

    $content = p(esc($hi))
        . p($en ? 'Enter this code on the PeerUp sign-up page to confirm your email:' : 'Внесете го овој код на страницата за регистрација на PeerUp за да ја потврдите е-поштата:')
        . $codeBox
        . p($en ? 'The code is valid for <strong>15 minutes</strong>.' : 'Кодот важи <strong>15 минути</strong>.', 'color:' . BRAND_MUTED . ';font-size:14px;')
        . p($en ? 'If you didn’t try to sign up for PeerUp, you can safely ignore this email.' : 'Ако не се обидовте да се регистрирате на PeerUp, слободно игнорирајте ја оваа порака.', 'color:' . BRAND_MUTED . ';font-size:14px;margin:0;');

    $html = emailLayout($lang, $en ? "Your code: $code" : "Вашиот код: $code", $en ? 'Email verification' : 'Потврда на е-пошта',
        $en ? 'Confirm your email' : 'Потврдете ја е-поштата', $content,
        $en ? 'Never share this code with anyone. PeerUp will never ask you for it.' : 'Никогаш не го споделувајте овој код. PeerUp никогаш нема да ви го побара.');

    $text = $en
        ? "$hi\n\nYour PeerUp verification code is: $code\n\nEnter it on the sign-up page. It is valid for 15 minutes.\nIf you didn't try to sign up for PeerUp, ignore this email.\n\nPeerUp – " . SITE_URL . "\n"
        : "$hi\n\nВашиот PeerUp код за потврда е: $code\n\nВнесете го на страницата за регистрација. Кодот важи 15 минути.\nАко не се обидовте да се регистрирате, игнорирајте ја оваа порака.\n\nPeerUp – " . SITE_URL . "\n";

    return [$subject, $text, $html];
}

// ---------------------------------------------------------------------------
// 2a. Mentor application → team (always Macedonian)
// ---------------------------------------------------------------------------
function tplTeamMentor(array $f): array
{
    $subject = "Нова апликација за ментор: {$f['name']}";
    $rows = [
        ['Име и презиме', $f['name']],
        ['Е-пошта', $f['email']],
        ['Телефон', $f['phone']],
        ['Датум на раѓање', $f['birthDate']],
        ['Предмети', $f['subjects']],
        ['Образование', $f['education'], true],
        ['Достигнувања', $f['achievements'], true],
        ['Мотивација', $f['motivation'], true],
        ['Достапност', $f['availability'], true],
    ];
    $content = p('Пристигна нова апликација за ментор преку веб-страницата. Деталите се подолу.')
        . emailFields($rows)
        . '<div style="height:20px;"></div>'
        . emailButton('mailto:' . $f['email'] . '?subject=' . rawurlencode('PeerUp – вашата апликација за ментор'), 'Одговори на апликантот')
        . p('Апликацијата е зачувана и во админ панелот.', 'color:' . BRAND_MUTED . ';font-size:13px;margin:10px 0 0;');

    $html = emailLayout('mk', "{$f['name']} – {$f['subjects']}", 'Нова апликација', 'Нов кандидат за ментор', $content,
        'Оваа порака е автоматски испратена од формата „Стани ментор“ на peerup.mk.');

    $text = "Нова апликација за ментор\n\n";
    foreach ($rows as [$label, $value]) {
        $text .= "$label: " . (trim((string) $value) === '' ? '–' : $value) . "\n";
    }
    return [$subject, $text, $html];
}

// 2b. Mentor application → applicant
function tplApplicantMentor(string $lang, string $name, string $subjects): array
{
    $en = $lang === 'en';
    $subject = $en ? 'We received your PeerUp mentor application' : 'Ја примивме вашата апликација за ментор';

    $steps = $en
        ? '1. Our team reviews your application (usually within a few days).<br>2. We may contact you for a short conversation.<br>3. Once approved, you can sign in and start teaching.'
        : '1. Нашиот тим ја разгледува апликацијата (обично за неколку дена).<br>2. Можеби ќе ве контактираме за краток разговор.<br>3. По одобрување, се најавувате и почнувате да предавате.';

    $content = p(esc($en ? "Hi $name," : "Здраво $name,"))
        . p($en
            ? 'Thank you for applying to become a <strong>PeerUp mentor</strong>! We’re excited that you want to help other students learn.'
            : 'Ви благодариме што аплициравте да станете <strong>ментор на PeerUp</strong>! Многу ни е драго што сакате да им помагате на другите ученици.')
        . ($subjects !== '' ? emailFields([[$en ? 'Subjects you applied for' : 'Предмети за кои аплициравте', $subjects]]) : '')
        . emailNote($en ? 'What happens next' : 'Што следува', $steps)
        . '<div style="height:18px;"></div>'
        . p($en ? 'Questions? Just reply to this email.' : 'Имате прашања? Само одговорете на оваа порака.', 'margin:0;')
        . p($en ? 'The PeerUp team' : 'PeerUp тимот', 'font-weight:bold;margin:6px 0 0;');

    $html = emailLayout($lang, $en ? 'Thanks for applying – here’s what happens next.' : 'Ви благодариме – еве што следува.',
        $en ? 'Application received' : 'Апликацијата е примена',
        $en ? 'Thanks for applying!' : 'Ви благодариме за апликацијата!', $content,
        $en ? 'You received this email because you applied to be a mentor on peerup.mk.' : 'Ја добивте оваа порака затоа што аплициравте за ментор на peerup.mk.');

    $text = ($en ? "Hi $name,\n\nThank you for applying to become a PeerUp mentor. Our team will review your application and get back to you soon.\n" : "Здраво $name,\n\nВи благодариме што аплициравте да станете ментор на PeerUp. Нашиот тим ќе ја разгледа апликацијата и наскоро ќе ве контактира.\n")
        . ($subjects !== '' ? ($en ? "\nSubjects: $subjects\n" : "\nПредмети: $subjects\n") : '')
        . "\n" . str_replace('<br>', "\n", $steps) . "\n\n" . ($en ? 'The PeerUp team' : 'PeerUp тимот') . "\n" . SITE_URL . "\n";

    return [$subject, $text, $html];
}

// ---------------------------------------------------------------------------
// 3. Contact form → team
// ---------------------------------------------------------------------------
function tplTeamContact(string $name, string $email, string $message): array
{
    $subject = "Нова порака од контакт форма: $name";
    $content = p('Некој ви пиша преку контакт формата на веб-страницата.')
        . emailFields([['Име', $name], ['Е-пошта', $email], ['Порака', $message, true]])
        . '<div style="height:20px;"></div>'
        . emailButton('mailto:' . $email . '?subject=' . rawurlencode('Re: Вашата порака до PeerUp'), 'Одговори');
    $html = emailLayout('mk', mb_substr($message, 0, 90), 'Контакт форма', "Нова порака од $name", $content,
        'Оваа порака е автоматски испратена од контакт формата на peerup.mk.');
    $text = "Нова порака од контакт форма\n\nИме: $name\nЕ-пошта: $email\n\nПорака:\n$message\n";
    return [$subject, $text, $html];
}

// ---------------------------------------------------------------------------
// 4a. Booking → team
// ---------------------------------------------------------------------------
function tplTeamBooking(array $b): array
{
    $subject = "Нова резервација: {$b['name']} → {$b['mentor']}";
    $rows = [
        ['Ученик', $b['name']], ['Е-пошта', $b['email']], ['Телефон', $b['phone']],
        ['Ментор', $b['mentor']], ['Предмет', $b['subject']],
        ['Датум', $b['date']], ['Време', $b['time']], ['Цена', $b['price'] !== '' ? $b['price'] . ' ден.' : 'По договор'],
        ['Белешки', $b['notes'], true],
    ];
    $content = p('Пристигна нова резервација за час. Контактирајте го ученикот со линк за Google Meet и детали за плаќање.')
        . emailFields($rows)
        . '<div style="height:20px;"></div>'
        . emailButton('mailto:' . $b['email'] . '?subject=' . rawurlencode('PeerUp – вашата резервација'), 'Одговори на ученикот');
    $html = emailLayout('mk', "{$b['subject']} со {$b['mentor']}", 'Нова резервација', 'Нова резервација за час', $content,
        'Оваа порака е автоматски испратена од формата за резервација на peerup.mk.');
    $text = "Нова резервација\n\n";
    foreach ($rows as [$label, $value]) {
        $text .= "$label: " . (trim((string) $value) === '' ? '–' : $value) . "\n";
    }
    return [$subject, $text, $html];
}

// 4b. Booking → student
function tplStudentBooking(string $lang, array $b): array
{
    $en = $lang === 'en';
    $subject = $en ? 'Your PeerUp lesson request' : 'Вашата резервација на PeerUp';
    $rows = [
        [$en ? 'Mentor' : 'Ментор', $b['mentor']],
        [$en ? 'Subject' : 'Предмет', $b['subject']],
        [$en ? 'Date' : 'Датум', $b['date']],
        [$en ? 'Time' : 'Време', $b['time']],
        [$en ? 'Price' : 'Цена', $b['price'] !== '' ? $b['price'] . ($en ? ' MKD / 60 min' : ' ден. / 60 мин') : ($en ? 'On request' : 'По договор')],
    ];
    $content = p(esc($en ? "Hi {$b['name']}," : "Здраво {$b['name']},"))
        . p($en ? 'We received your lesson request. Here’s a summary:' : 'Ја примивме вашата резервација за час. Еве краток преглед:')
        . emailFields($rows)
        . emailNote($en ? 'What happens next' : 'Што следува', $en
            ? 'We’ll contact you soon with the <strong>Google Meet link</strong> and <strong>payment details</strong>.'
            : 'Наскоро ќе ве контактираме со <strong>линк за Google Meet</strong> и <strong>детали за плаќање</strong>.')
        . '<div style="height:18px;"></div>'
        . p($en ? 'The PeerUp team' : 'PeerUp тимот', 'font-weight:bold;margin:0;');
    $html = emailLayout($lang, $en ? "Lesson with {$b['mentor']} – request received" : "Час со {$b['mentor']} – резервацијата е примена",
        $en ? 'Request received' : 'Резервацијата е примена', $en ? 'Your lesson request is in!' : 'Резервацијата е примена!', $content,
        $en ? 'You received this email because you booked a lesson on peerup.mk.' : 'Ја добивте оваа порака затоа што резервиравте час на peerup.mk.');
    $text = ($en ? "Hi {$b['name']},\n\nWe received your lesson request.\n\n" : "Здраво {$b['name']},\n\nЈа примивме вашата резервација.\n\n");
    foreach ($rows as [$label, $value]) {
        $text .= "$label: " . (trim((string) $value) === '' ? '–' : $value) . "\n";
    }
    $text .= $en ? "\nWe'll contact you soon with the Google Meet link and payment details.\n\nThe PeerUp team\n" : "\nНаскоро ќе ве контактираме со линк за Google Meet и детали за плаќање.\n\nPeerUp тимот\n";
    return [$subject, $text, $html];
}

/** Lesson confirmed: sent to the student and to the mentor, with the Google Meet link. */
function tplLessonConfirmed(string $lang, string $role, string $name, string $otherName, string $subjectName, string $when, string $link): array
{
    $en = $lang === 'en';
    $isStudent = $role === 'student';
    $subject = $en
        ? ($isStudent ? 'Your PeerUp lesson is confirmed' : 'New lesson booked – Google Meet link')
        : ($isStudent ? 'Вашиот час на PeerUp е потврден' : 'Нов закажан час – линк за Google Meet');
    $rows = [
        [$isStudent ? ($en ? 'Mentor' : 'Ментор') : ($en ? 'Student' : 'Ученик'), $otherName],
        [$en ? 'Subject' : 'Предмет', $subjectName],
        [$en ? 'When' : 'Кога', $when],
        ['Google Meet', $link],
    ];
    $intro = $isStudent
        ? ($en ? "Your lesson with {$otherName} is confirmed. Join with the button below at the lesson time." : "Вашиот час со {$otherName} е потврден. Приклучете се со копчето подолу во времето на часот.")
        : ($en ? "{$otherName} booked a lesson with you in one of your free slots. Here is the Google Meet link." : "{$otherName} закажа час кај вас во еден од вашите слободни термини. Еве го линкот за Google Meet.");
    $content = p(esc($en ? "Hi {$name}," : "Здраво {$name},"))
        . p(esc($intro))
        . emailFields($rows)
        . emailButton($link, $en ? 'Join the lesson' : 'Приклучи се на часот')
        . emailNote($en ? 'Before the lesson' : 'Пред часот', $en
            ? 'Use a computer or phone with a camera and microphone. Join 2–3 minutes early. If the link doesn’t work, reply to this email.'
            : 'Користете компјутер или телефон со камера и микрофон. Приклучете се 2–3 минути порано. Ако линкот не работи, одговорете на оваа порака.')
        . '<div style="height:18px;"></div>'
        . p($en ? 'The PeerUp team' : 'PeerUp тимот', 'font-weight:bold;margin:0;');
    $html = emailLayout($lang,
        $en ? "Lesson confirmed – {$when}" : "Часот е потврден – {$when}",
        $en ? 'Lesson confirmed' : 'Часот е потврден',
        $en ? 'See you on Google Meet!' : 'Се гледаме на Google Meet!',
        $content,
        $en ? 'You received this email because of a lesson booked on peerup.mk.' : 'Ја добивте оваа порака поради час закажан на peerup.mk.');
    $text = ($en ? "Hi {$name},\n\n" : "Здраво {$name},\n\n") . $intro . "\n\n";
    foreach ($rows as [$label, $value]) {
        $text .= "$label: " . (trim((string) $value) === '' ? '–' : $value) . "\n";
    }
    $text .= $en ? "\nThe PeerUp team\n" : "\nPeerUp тимот\n";
    return [$subject, $text, $html];
}

/** Team notification: a mentor wants to change their subject or add one. */
function tplTeamSubjectRequest(array $r): array
{
    $isChange = $r['request'] === 'change';
    $subject = ($isChange ? 'Барање за промена на предмет: ' : 'Барање за нов предмет: ') . $r['name'];
    $rows = [
        ['Ментор', $r['name']],
        ['Е-пошта', $r['email']],
        ['Барање', $isChange ? 'Промена на предмет' : 'Дополнителен предмет'],
        ['Сегашен предмет', $r['current']],
        [$isChange ? 'Нов предмет' : 'Дополнителен предмет', $r['wanted']],
        ['Порака', $r['note'], true],
    ];
    $content = p('Ментор побара ' . ($isChange ? '<strong>промена на предметот</strong>' : '<strong>дополнителен предмет</strong>') . ':')
        . emailFields($rows)
        . emailNote('Како да се одобри', 'Во Supabase: табелата <strong>approved_mentors</strong> (полето subject) и <strong>teacher_subjects</strong> за овој ментор. Одговорете на оваа порака за да му пишете на менторот.');
    $html = emailLayout('mk', $subject, 'Барање од ментор', $isChange ? 'Промена на предмет' : 'Нов предмет', $content,
        'Испратено од менторскиот панел на peerup.mk.');
    $text = "Ментор побара " . ($isChange ? 'промена на предметот' : 'дополнителен предмет') . ":\n\n";
    foreach ($rows as $row) {
        $text .= $row[0] . ': ' . (trim((string) $row[1]) === '' ? '–' : $row[1]) . "\n";
    }
    return [$subject, $text, $html];
}

/** "Петок, 11 декември 2026 · 17:30–18:30" (Skopje time). */
function lessonWhen(string $startIso, string $endIso, string $lang = 'mk'): string
{
    $tz = new DateTimeZone('Europe/Skopje');
    try {
        $s = (new DateTimeImmutable($startIso))->setTimezone($tz);
        $e = $endIso !== '' ? (new DateTimeImmutable($endIso))->setTimezone($tz) : null;
    } catch (Exception $ex) {
        return '';
    }
    $times = $s->format('H:i') . ($e ? '–' . $e->format('H:i') : '');
    if ($lang === 'en') {
        return $s->format('l, j F Y') . ' · ' . $times;
    }
    $days = ['Недела', 'Понеделник', 'Вторник', 'Среда', 'Четврток', 'Петок', 'Сабота'];
    $months = ['јануари', 'февруари', 'март', 'април', 'мај', 'јуни', 'јули', 'август', 'септември', 'октомври', 'ноември', 'декември'];
    return $days[(int) $s->format('w')] . ', ' . $s->format('j') . ' ' . $months[(int) $s->format('n') - 1] . ' ' . $s->format('Y') . ' · ' . $times;
}

/** To the mentor: a student proposed a time. */
function tplLessonRequest(string $name, string $studentName, string $when, string $note): array
{
    $subject = "Нов предлог за час: {$studentName}";
    $rows = [
        ['Ученик', $studentName],
        ['Предложено време', $when],
        ['Траење', '60 минути'],
    ];
    if (trim($note) !== '') {
        $rows[] = ['Порака од ученикот', $note, true];
    }
    $intro = "{$studentName} предлага час во време надвор од вашите слободни термини. Прифатете или одбијте го во вашиот панел.";
    $content = p(esc("Здраво {$name},"))
        . p(esc($intro))
        . emailFields($rows)
        . emailButton('https://peerup.mk/mentor', 'Отвори го панелот')
        . emailNote('Што следува', 'Ако прифатите, часот е веднаш закажан и двајцата добивате линк за Google Meet и покана за календар. Ако одбиете, ученикот ќе добие известување.')
        . '<div style="height:18px;"></div>'
        . p('PeerUp тимот', 'font-weight:bold;margin:0;');
    $html = emailLayout('mk', "Нов предлог за час – {$when}", 'Нов предлог', 'Ученик предлага време за час', $content,
        'Ја добивте оваа порака затоа што сте ментор на peerup.mk.');
    $text = "Здраво {$name},\n\n{$intro}\n\n";
    foreach ($rows as $row) {
        $text .= "{$row[0]}: " . (trim((string) $row[1]) === '' ? '–' : $row[1]) . "\n";
    }
    $text .= "\nОтвори го панелот: https://peerup.mk/mentor\n\nPeerUp тимот\n";
    return [$subject, $text, $html];
}

/** To the student: the mentor declined the proposed time. */
function tplLessonDeclined(string $name, string $mentorName, string $when): array
{
    $subject = 'Менторот не може во предложеното време';
    $intro = "{$mentorName} не може да одржи час во времето што го предложивте. Изберете еден од слободните термини или предложете друго време.";
    $rows = [
        ['Ментор', $mentorName],
        ['Предложено време', $when],
    ];
    $content = p(esc("Здраво {$name},"))
        . p(esc($intro))
        . emailFields($rows)
        . emailButton('https://peerup.mk/student', 'Избери друго време')
        . '<div style="height:18px;"></div>'
        . p('PeerUp тимот', 'font-weight:bold;margin:0;');
    $html = emailLayout('mk', $subject, 'Предлогот е одбиен', 'Пробајте друго време', $content,
        'Ја добивте оваа порака поради предлог за час на peerup.mk.');
    $text = "Здраво {$name},\n\n{$intro}\n\nМентор: {$mentorName}\nПредложено време: {$when}\n\nhttps://peerup.mk/student\n\nPeerUp тимот\n";
    return [$subject, $text, $html];
}

/** Labels and readable values for a mentor change request. */
function mentorChangeRows(string $kind, array $changes, array $current): array
{
    if ($kind === 'subject') {
        $rows = [
            ['Барање', ($changes['type'] ?? '') === 'change' ? 'Промена на предмет' : 'Нов предмет'],
            ['Сегашен предмет', (string) ($current['subject'] ?? '')],
            ['Нов предмет', (string) ($changes['subject'] ?? '')],
        ];
        if (!empty($changes['note'])) {
            $rows[] = ['Порака', (string) $changes['note'], true];
        }
        return $rows;
    }
    $labels = [
        'full_name' => 'Име и презиме',
        'bio' => 'Што точно предаваш',
        'achievements' => 'Награди и достигнувања',
        'education' => 'Образование',
        'level' => 'Ниво',
        'hourly_rate' => 'Цена по час',
    ];
    $levels = ['Beginner' => 'Почетник', 'Intermediate' => 'Средно ниво', 'Advanced' => 'Напредно'];
    $show = function (string $key, $v) use ($levels): string {
        if ($v === null || $v === '') return '–';
        if ($key === 'level') return $levels[$v] ?? (string) $v;
        if ($key === 'hourly_rate') return ((int) $v) . ' ден.';
        return (string) $v;
    };
    $rows = [];
    foreach ($labels as $key => $label) {
        if (!array_key_exists($key, $changes)) continue;
        $rows[] = [$label . ' – ново', $show($key, $changes[$key]), true];
        $rows[] = [$label . ' – досега', $show($key, $current[$key] ?? null), true];
    }
    return $rows;
}

/**
 * Mentor change request emails.
 * $stage: received (to mentor) | team (to PeerUp team) | approved | denied (to mentor)
 */
function tplMentorRequest(string $stage, string $name, string $kind, array $changes, array $current, string $adminNote = '', string $mentorEmail = ''): array
{
    $what = $kind === 'subject' ? 'за предмет' : 'за промена на профилот';
    $rows = mentorChangeRows($kind, $changes, $current);
    $hi = p(esc($name !== '' ? "Здраво {$name}," : 'Здраво,'));
    $team = p('PeerUp тимот', 'font-weight:bold;margin:0;');

    if ($stage === 'team') {
        $subject = "Ново барање {$what}: {$name}";
        $intro = "{$name}" . ($mentorEmail !== '' ? " ({$mentorEmail})" : '') . " испрати барање {$what}. Одобри или одбиј го во админ панелот.";
        $content = p(esc($intro)) . emailFields($rows) . emailButton('https://peerup.mk/admin', 'Отвори админ панел');
        $html = emailLayout('mk', $subject, 'Ново барање', 'Ментор бара промена', $content, 'Известување за PeerUp тимот.');
    } elseif ($stage === 'received') {
        $subject = "Го примивме вашето барање {$what}";
        $intro = "Вашето барање {$what} е испратено до PeerUp тимот. Ќе добиете порака штом биде одобрено или одбиено. Дотогаш учениците ги гледаат досегашните податоци.";
        $content = $hi . p(esc($intro)) . emailFields($rows) . '<div style="height:18px;"></div>' . $team;
        $html = emailLayout('mk', $subject, 'Барањето е примено', 'Го разгледуваме вашето барање', $content, 'Ја добивте оваа порака затоа што сте ментор на peerup.mk.');
    } elseif ($stage === 'approved') {
        $subject = "Вашето барање {$what} е одобрено";
        $intro = 'Промените се одобрени и веќе се видливи за учениците на вашиот профил.';
        $content = $hi . p(esc($intro)) . emailFields($rows)
            . ($adminNote !== '' ? emailNote('Порака од тимот', escMultiline($adminNote)) : '')
            . emailButton('https://peerup.mk/mentor', 'Отвори го панелот') . '<div style="height:18px;"></div>' . $team;
        $html = emailLayout('mk', $subject, 'Одобрено', 'Промените се објавени', $content, 'Ја добивте оваа порака затоа што сте ментор на peerup.mk.');
    } else {
        $subject = "Вашето барање {$what} е одбиено";
        $intro = 'За жал, барањето не е одобрено. Вашиот профил останува непроменет. Можете да го поправите и да испратите ново барање.';
        $content = $hi . p(esc($intro)) . emailFields($rows)
            . ($adminNote !== '' ? emailNote('Причина', escMultiline($adminNote)) : '')
            . emailButton('https://peerup.mk/mentor', 'Испрати ново барање') . '<div style="height:18px;"></div>' . $team;
        $html = emailLayout('mk', $subject, 'Одбиено', 'Барањето не е одобрено', $content, 'Ја добивте оваа порака затоа што сте ментор на peerup.mk.');
    }

    $text = ($stage === 'team' ? '' : ($name !== '' ? "Здраво {$name},\n\n" : "Здраво,\n\n")) . strip_tags($intro) . "\n\n";
    foreach ($rows as $row) {
        $text .= "{$row[0]}: {$row[1]}\n";
    }
    if ($adminNote !== '') $text .= "\nПорака од тимот: {$adminNote}\n";
    $text .= "\nPeerUp тимот\n";
    return [$subject, $text, $html];
}

/** Subjects are stored in English; show them in Macedonian (same as src/lib/subjects.js). */
function subjectMk(string $name): string
{
    $map = [
        'Mathematics' => 'Математика', 'Physics' => 'Физика', 'Chemistry' => 'Хемија',
        'Biology' => 'Биологија', 'English' => 'Англиски', 'German' => 'Германски',
        'Programming' => 'Програмирање', 'History' => 'Историја', 'Other' => 'Друго',
    ];
    return $map[trim($name)] ?? trim($name);
}

/** "Physics, Other (natural science)" -> "Физика, Друго (natural science)". */
function subjectsMk(string $list): string
{
    $out = [];
    foreach (array_filter(array_map('trim', explode(',', $list))) as $s) {
        if (preg_match('/^(\w+)\s*\((.*)\)$/u', $s, $m)) {
            $out[] = subjectMk($m[1]) . ' (' . $m[2] . ')';
        } else {
            $out[] = subjectMk($s);
        }
    }
    return implode(', ', $out);
}

/** To the applicant: the mentor application was accepted. */
function tplApplicationAccepted(string $name, string $email, string $subjects, bool $hasAccount): array
{
    $subject = 'Одобрени сте како ментор на PeerUp! 🎉';
    $hi = $name !== '' ? "Здраво {$name}," : 'Здраво,';
    $intro = 'Со задоволство ве известуваме дека вашата апликација е одобрена. Отсега сте ментор на PeerUp!';
    $login = $hasAccount
        ? "Најавете се на peerup.mk со истата е-пошта ({$email}) и веднаш ќе го видите вашиот менторски панел."
        : "Направете профил на peerup.mk со истата е-пошта ({$email}) со која аплициравте. Така системот ќе ве препознае како ментор.";
    $steps = ($hasAccount ? '1. Најавете се со ' : '1. Направете профил со ') . esc($email) . '.<br>'
        . '2. Во „Твој профил“ напишете што точно предавате и поставете цена.<br>'
        . '3. Во календарот додадете термини кога сте слободни. Учениците веднаш ќе можат да закажуваат.';
    $rows = [['Е-пошта за најава', $email]];
    if ($subjects !== '') {
        $rows[] = ['Предмети', subjectsMk($subjects)];
    }
    $button = $hasAccount ? 'https://peerup.mk/auth?next=/mentor' : 'https://peerup.mk/auth?mode=signup&next=/mentor';
    $content = p(esc($hi))
        . p(esc($intro))
        . p(esc($login))
        . emailFields($rows)
        . emailButton($button, $hasAccount ? 'Најави се' : 'Направи профил')
        . emailNote('Први чекори', $steps)
        . '<div style="height:18px;"></div>'
        . p('Имате прашања? Само одговорете на оваа порака.', 'margin:0;')
        . p('PeerUp тимот', 'font-weight:bold;margin:6px 0 0;');
    $html = emailLayout('mk', 'Вашата апликација е одобрена – најавете се со истата е-пошта.', 'Одобрено',
        'Добредојдовте во PeerUp тимот!', $content,
        'Ја добивте оваа порака затоа што аплициравте за ментор на peerup.mk.');
    $text = "{$hi}\n\n{$intro}\n\n{$login}\n\n" . str_replace('<br>', "\n", html_entity_decode($steps))
        . "\n\n{$button}\n\nPeerUp тимот\n";
    return [$subject, $text, $html];
}

/** To the applicant: the mentor application was not accepted. */
function tplApplicationDenied(string $name): array
{
    $subject = 'Одговор на вашата апликација за ментор';
    $hi = $name !== '' ? "Здраво {$name}," : 'Здраво,';
    $intro = 'Ви благодариме за интересот и за времето што го одвоивте да аплицирате за ментор на PeerUp. '
        . 'За жал, овој пат не сме во можност да ја прифатиме вашата апликација.';
    $more = 'Ви благодариме за поддршката! Доколку сакате, сè уште можете да закажете час кај некој од нашите ментори. '
        . 'Добредојдени сте да аплицирате повторно подоцна.';
    $content = p(esc($hi))
        . p(esc($intro))
        . p(esc($more))
        . emailButton('https://peerup.mk/mentori', 'Пронајди ментор')
        . '<div style="height:18px;"></div>'
        . p('Имате прашања? Само одговорете на оваа порака.', 'margin:0;')
        . p('PeerUp тимот', 'font-weight:bold;margin:6px 0 0;');
    $html = emailLayout('mk', 'Ви благодариме за апликацијата за ментор.', 'Апликација за ментор',
        'Ви благодариме за интересот', $content,
        'Ја добивте оваа порака затоа што аплициравте за ментор на peerup.mk.');
    $text = "{$hi}\n\n{$intro}\n\n{$more}\n\nhttps://peerup.mk/mentori\n\nPeerUp тимот\n";
    return [$subject, $text, $html];
}
