<?php
/*
 * One-time setup after copying the app to htdocs:  C:\xampp\php\php.exe tools\setup-xampp.php
 *
 * 1. asks for new passwords for accounts that still use "demo"
 * 2. creates the database user adr_app (random password, read/write on adr_pgx only)
 * 3. writes config.php last, so the app cannot be opened before the demo passwords are gone
 */
if (PHP_SAPI !== 'cli') exit;
$port = getenv('ADR_SETUP_PORT') ?: '3306';
$targets = array_filter([getenv('ADR_SETUP_TARGET') ?: 'C:/xampp/htdocs/adr-pgx/api', __DIR__ . '/../api'], 'is_dir');

function ask(string $q): string
{
    echo $q;
    $line = fgets(STDIN);
    if ($line === false) exit("\nStopped, setup is not finished\n");
    return rtrim($line, "\r\n");
}
function connect(string $port, string $user, string $pass): PDO
{
    return new PDO("mysql:host=127.0.0.1;port=$port;dbname=adr_pgx;charset=utf8mb4", $user, $pass, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
}

try {
    try {
        $db = connect($port, 'root', '');
    } catch (PDOException $e) {
        if ((int) $e->getCode() !== 1045) throw $e;
        $db = connect($port, 'root', ask('MariaDB root password: '));
    }
} catch (PDOException $e) {
    exit("Cannot open database adr_pgx. Is MySQL started in XAMPP and adr_pgx.sql imported?\n" . $e->getMessage() . "\n");
}

foreach ($db->query('SELECT employee_id, password_hash FROM staff WHERE active = 1')->fetchAll(PDO::FETCH_ASSOC) as $u) {
    if (!password_verify('demo', $u['password_hash'])) continue;
    do {
        $pw = ask("New password for account {$u['employee_id']} (at least 8 characters, visible while typing): ");
    } while (strlen($pw) < 8 && print("Too short\n"));
    $db->prepare('UPDATE staff SET password_hash = ? WHERE employee_id = ?')->execute([password_hash($pw, PASSWORD_BCRYPT), $u['employee_id']]);
}

$secret = bin2hex(random_bytes(20));
foreach (['localhost', '127.0.0.1'] as $host) {
    $db->exec("CREATE USER IF NOT EXISTS 'adr_app'@'$host' IDENTIFIED BY '$secret'");
    $db->exec("ALTER USER 'adr_app'@'$host' IDENTIFIED BY '$secret'");
    $db->exec("GRANT SELECT, INSERT, UPDATE, DELETE ON adr_pgx.* TO 'adr_app'@'$host'");
}
connect($port, 'adr_app', $secret)->query('SELECT 1 FROM staff LIMIT 1');

$config = "<?php\nreturn " . var_export(['host' => '127.0.0.1', 'port' => (int) $port, 'name' => 'adr_pgx', 'user' => 'adr_app', 'pass' => $secret], true) . ";\n";
foreach ($targets as $dir) {
    if (file_put_contents("$dir/config.php", $config) === false) exit("Cannot write $dir/config.php\n");
}
echo "Done. Open http://localhost/adr-pgx/\n";
