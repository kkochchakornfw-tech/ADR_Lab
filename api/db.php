<?php
declare(strict_types=1);

/** Connection settings: config.php, or ADR_DB_* environment variables (used by the tests). */
function db(): PDO
{
    static $pdo = null;
    if ($pdo) return $pdo;
    $file = __DIR__ . '/config.php';
    if (getenv('ADR_DB_PORT')) {
        $c = ['host' => '127.0.0.1', 'port' => getenv('ADR_DB_PORT'), 'name' => 'adr_pgx', 'user' => getenv('ADR_DB_USER') ?: 'root', 'pass' => getenv('ADR_DB_PASS') ?: ''];
    } elseif (is_file($file)) {
        $c = require $file;
    } else {
        throw new ApiError(500, 'ยังไม่ได้ตั้งค่าฐานข้อมูล: คัดลอก api/config.sample.php เป็น api/config.php');
    }
    $pdo = new PDO("mysql:host={$c['host']};port={$c['port']};dbname={$c['name']};charset=utf8mb4", $c['user'], $c['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ]);
    // XAMPP is not strict by default: a wrong ENUM value or an over-long text would be stored cut off
    $pdo->exec("SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO'");
    return $pdo;
}

function q(string $sql, array $args = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute($args);
    return $st;
}

/** Run $fn in a transaction. */
function tx(callable $fn)
{
    db()->beginTransaction();
    try {
        $out = $fn();
        db()->commit();
        return $out;
    } catch (Throwable $e) {
        if (db()->inTransaction()) db()->rollBack();
        throw $e;
    }
}

/** INSERT ... ON DUPLICATE KEY UPDATE for one row. */
function upsert(string $table, array $row, array $keys): void
{
    $cols = array_keys($row);
    $set = implode(', ', array_map(fn($c) => "$c = VALUES($c)", array_diff($cols, $keys)));
    q("INSERT INTO $table (" . implode(', ', $cols) . ') VALUES (' . implode(', ', array_fill(0, count($cols), '?')) . ") ON DUPLICATE KEY UPDATE $set", array_values($row));
}

class ApiError extends Exception
{
    public function __construct(public int $status, string $message)
    {
        parent::__construct($message);
    }
}
