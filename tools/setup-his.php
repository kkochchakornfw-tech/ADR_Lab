<?php
/*
 * Turn on iMed sign-in, with the HIS connection the rehab system already uses:
 *   C:\xampp\php\php.exe -d extension=pdo_pgsql tools\setup-his.php "<rehab folder>\.env.local"
 *
 * Without a file it asks for the connection instead.
 * Reads HIS_DB_* from that file, asks who the admins are, tests the connection,
 * then adds 'his' to config.php. Nothing is written to iMed.
 */
if (PHP_SAPI !== 'cli') exit;
if (!extension_loaded('pdo_pgsql')) exit("Run with:  php.exe -d extension=pdo_pgsql tools\\setup-his.php <.env.local>\n");
// the installed app first, else this project
$api = getenv('ADR_SETUP_TARGET') ?: (is_dir('C:/xampp/htdocs/adr-pgx/api') ? 'C:/xampp/htdocs/adr-pgx/api' : __DIR__ . '/../api');
require "$api/his.php";

$env = [];
$file = $argv[1] ?? '';
if ($file !== '' && !is_file($file)) exit("File not found: $file\n");
if ($file === '') {
    foreach (['HIS_DB_HOST' => 'iMed server address', 'HIS_DB_PORT' => 'Port (Enter = 5432)', 'HIS_DB_NAME' => 'Database name (Enter = imed_pih)', 'HIS_DB_USER' => 'User', 'HIS_DB_PASSWORD' => 'Password (visible while typing)'] as $k => $label) {
        echo "$label: ";
        $v = fgets(STDIN);
        if ($v === false) exit("\nStopped, nothing changed\n");
        $env[$k] = rtrim($v, "\r\n");
    }
    $env['HIS_DB_PORT'] = $env['HIS_DB_PORT'] ?: '5432';
    $env['HIS_DB_NAME'] = $env['HIS_DB_NAME'] ?: 'imed_pih';
}
foreach ($file === '' ? [] : file($file, FILE_IGNORE_NEW_LINES) as $line) {
    if (!preg_match('/^\s*(HIS_DB_\w+)\s*=\s*(.*?)\s*$/', $line, $m)) continue;
    $v = preg_match('/^([\'"])(.*)\1$/', $m[2], $x) ? $x[2] : $m[2];
    $env[$m[1]] = str_replace('\$', '$', $v); // Next.js needs $ escaped
}
foreach (['HIS_DB_HOST', 'HIS_DB_NAME', 'HIS_DB_USER', 'HIS_DB_PASSWORD'] as $k) if (($env[$k] ?? '') === '') exit("$k is missing\n");
$his = ['host' => $env['HIS_DB_HOST'], 'port' => (int) ($env['HIS_DB_PORT'] ?? 5432), 'name' => $env['HIS_DB_NAME'], 'user' => $env['HIS_DB_USER'], 'pass' => $env['HIS_DB_PASSWORD']];

try {
    $db = hisConnect($his);
    echo "Connected to iMed\n";
    do {
        echo 'Employee id of the admin (several: separate with a comma): ';
        $line = fgets(STDIN);
        if ($line === false) exit("\nStopped, nothing changed\n");
        $ids = array_values(array_filter(array_map('trim', explode(',', $line)), 'strlen'));
        $missing = array_filter($ids, fn($id) => !hisEmployee($db, $id));
        if ($missing) echo 'Not found in iMed: ' . implode(', ', $missing) . "\n";
    } while (!$ids || $missing);
} catch (PDOException $e) {
    exit("Cannot read iMed, nothing changed\n" . $e->getMessage() . "\n");
}
$his += ['admins' => $ids, 'departments' => []];

$dirs = getenv('ADR_SETUP_TARGET') ? [getenv('ADR_SETUP_TARGET')] : ['C:/xampp/htdocs/adr-pgx/api', __DIR__ . '/../api'];
$done = 0;
foreach ($dirs as $dir) {
    $file = "$dir/config.php";
    if (!is_file($file)) continue;
    $c = require $file;
    if (isset($c['his']['departments'])) $his['departments'] = $c['his']['departments'];
    if (file_put_contents($file, "<?php\nreturn " . var_export(['his' => $his] + $c, true) . ";\n") === false) exit("Cannot write $file\n");
    $done++;
}
echo $done ? "Done. Sign in with the iMed account from now on.\n" : "config.php not found, run tools\\setup-xampp.php first\n";
