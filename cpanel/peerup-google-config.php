<?php
// Google Meet settings for PeerUp. Upload to /home/peerupmk/ (NEXT TO public_html,
// not inside it), together with the OAuth client JSON from Google Cloud renamed to
// peerup-google-client.json.
return [
    // Long random password for the one-time setup page:
    // https://peerup.mk/api/google-connect.php?key=<setup_key>
    'setup_key'    => 'PUT-A-LONG-RANDOM-KEY-HERE',

    'client_file'  => 'peerup-google-client.json',
    'redirect_uri' => 'https://peerup.mk/api/google-connect.php',
    'timezone'     => 'Europe/Skopje',
];
