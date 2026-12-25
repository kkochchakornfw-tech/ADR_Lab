<?php
// Set a staff password:  C:\xampp\php\php.exe tools\set-password.php 000001
if (PHP_SAPI !== 'cli') exit;
// the installed app first, else this project
$api = getenv('ADR_SETUP_TARGET') ?: (is_dir('C:/xampp/htdocs/adr-pgx/api') ? 'C:/xampp/htdocs/adr-pgx/api' : __DIR__ . '/../api');
require "$api/db.php";
$id = $argv[1] ?? '';
if ($id === '' || !q('SELECT 1 FROM staff WHERE employee_id = ?', [$id])->fetch()) exit("Employee id not found in table staff\n");
echo "New password for $id (at least 8 characters, shown while typing): ";
$pw = rtrim((string) fgets(STDIN), "\r\n");
if (strlen($pw) < 8) exit("Too short, nothing changed\n");
q('UPDATE staff SET password_hash = ? WHERE employee_id = ?', [password_hash($pw, PASSWORD_BCRYPT), $id]);
echo "Password changed\n";
