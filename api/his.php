<?php
declare(strict_types=1);

/*
 * Sign-in with the iMed account (HIS, PostgreSQL table employee), the same check as the rehab system.
 * Only one row of employee is read. The iMed password is never stored here.
 * Settings: 'his' in config.php, written by tools/setup-his.php
 */

function hisConfig(): ?array
{
    $file = getenv('ADR_HIS_CONFIG') ?: __DIR__ . '/config.php'; // the variable is for the tests
    $c = is_file($file) ? require $file : [];
    return $c['his'] ?? null;
}

function hisConnect(array $c): PDO
{
    $db = new PDO("pgsql:host={$c['host']};port={$c['port']};dbname={$c['name']};connect_timeout=8", $c['user'], $c['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
    $db->exec("SET client_encoding = 'UTF8'; SET default_transaction_read_only = on; SET statement_timeout = 8000");
    return $db;
}

function hisEmployee(PDO $db, string $id): ?array
{
    $st = $db->prepare('SELECT employee_id, prename, firstname, lastname, password, active, base_med_department_id FROM employee WHERE employee_id = ? LIMIT 1');
    $st->execute([$id]);
    return $st->fetch() ?: null;
}

function hisName(array $e): string
{
    $name = trim(($e['prename'] ?? '') . ' ' . ($e['firstname'] ?? '') . ' ' . ($e['lastname'] ?? ''));
    return $name === '' ? "พนักงาน {$e['employee_id']}" : (string) preg_replace('/\s+/u', ' ', $name);
}

/** The user, or null when the id or password is wrong. */
function hisLogin(array $c, string $id, string $password): ?array
{
    if ($id === '' || strlen($id) > 20 || $password === '') return null;
    try {
        $e = hisEmployee(hisConnect($c), $id);
    } catch (PDOException $err) {
        error_log('adr-pgx iMed: ' . $err->getMessage());
        throw new ApiError(503, 'เชื่อมต่อระบบ iMed ไม่ได้ ลองใหม่อีกครั้งหรือแจ้งฝ่าย IT');
    }
    // iMed keeps passwords as MD5
    if (!$e || !hash_equals(strtolower(trim((string) $e['password'])), md5($password))) return null;

    $id = trim((string) $e['employee_id']);
    $admin = in_array($id, array_map('strval', $c['admins'] ?? []), true);
    $off = in_array(strtolower(trim((string) ($e['active'] ?? ''))), ['0', 'f', 'false', 'n', 'no'], true) || $e['active'] === false;
    if ($off) throw new ApiError(403, 'บัญชี iMed นี้ถูกปิดใช้งาน');
    $departments = array_map('strval', $c['departments'] ?? []);
    if ($departments && !$admin && !in_array(trim((string) $e['base_med_department_id']), $departments, true)) {
        throw new ApiError(403, 'แผนกของคุณยังไม่ได้รับสิทธิ์ใช้ระบบนี้');
    }

    // Table staff keeps the role and lets an account be switched off (active = 0).
    // password_hash '!' marks an iMed account. An older local account with the same id does not pass on its role.
    $s = q('SELECT password_hash, role, active FROM staff WHERE employee_id = ?', [$id])->fetch();
    $imed = $s && $s['password_hash'] === '!';
    if ($s && !$s['active']) throw new ApiError(403, 'บัญชีนี้ถูกปิดการใช้งานในระบบติดตาม ADR');
    $role = $admin ? 'admin' : ($imed ? $s['role'] : 'staff');
    $name = mb_substr(hisName($e), 0, 150);
    upsert('staff', ['employee_id' => $id, 'password_hash' => '!', 'name' => $name, 'role' => $role], ['employee_id']);
    return ['id' => $id, 'name' => $name, 'role' => $role];
}
