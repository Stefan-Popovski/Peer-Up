<?php
// Shared email sending for PeerUp's PHP scripts (send-mail.php, create-meet.php).
// SMTP login lives outside public_html: /home/<account>/peerup-smtp-config.php

declare(strict_types=1);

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
