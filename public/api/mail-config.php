<?php
// Mail settings for send-mail.php. Edit these after uploading to cPanel.
// No password is needed: the script uses the hosting's built-in mail sending.
return [
    // Mailbox the emails are sent FROM. Create it in cPanel -> Email Accounts.
    'from_email' => 'noreply@peerup.mk',
    'from_name'  => 'PeerUp',

    // Inbox that receives contact messages, bookings and mentor applications.
    'team_email' => 'info@peerup.mk',

    // Sites allowed to call this script. Add your real domain(s) here.
    'allowed_origins' => [
        'https://peerup.mk',
        'https://www.peerup.mk',
        'http://localhost:5173',
    ],

    // Spam protection: max submissions per visitor (IP) per time window.
    'rate_limit_max'     => 5,
    'rate_limit_seconds' => 600,

    // Supabase project (public URL + publishable key, the same ones the website uses).
    // Used by create-meet.php to check who is logged in. Never put the secret key here.
    'supabase_url' => 'https://auipgmqvgqcbbbcdznsa.supabase.co',
    'supabase_key' => 'sb_publishable_upNkk1m0XlhcNBCoINJHkA_KbyCVCBI',
];
