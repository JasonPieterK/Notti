<?php
return [
    // Who may sign in. Empty means anyone who finds the server. Example: ['you@example.com']
    'allow' => [],
    // Sender of the code emails. Empty means noreply@your-domain.
    'from' => '',
    // Where data is kept. Empty means the folder notti-data in your home folder.
    'data' => '',
    // Most bytes for each person.
    'quota' => 1024 * 1024 * 1024,
    // "Continue with Google / GitHub". A button shows only when both of its values are filled in. See docs/sync.md.
    'google_id' => 'REPLACE_ME_GOOGLE_CLIENT_ID',
    'google_secret' => 'REPLACE_ME_GOOGLE_CLIENT_SECRET',
    'github_id' => 'REPLACE_ME_GITHUB_CLIENT_ID',
    'github_secret' => 'REPLACE_ME_GITHUB_CLIENT_SECRET',
    // Addresses of the web app that may use them, such as ['https://example.com/notti/']. The Android app needs none.
    'web' => [],
];
