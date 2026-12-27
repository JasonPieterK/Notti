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
];
