<?php
declare(strict_types=1);

/*
 * ADR · PGx API (JSON over a session cookie)
 *
 *   POST   /login          { id, password }  -> user   (iMed account when config.php has 'his', else table staff)
 *   GET    /login          -> { imed }  which account the login page should ask for
 *   POST   /logout
 *   GET    /data           -> { user, drugs, patients, imed }
 *   POST   /his/patient    { hn }            -> patient, visits and gene tests from iMed (read only)
 *   POST   /his/sync                         -> new gene tests become Trigger tool cases, results are updated
 *   PUT    /patients/{id}  case              -> saved case
 *   DELETE /patients/{id}  { rev }
 *   POST   /drugs          drug  (admin)     -> all drugs
 *   PUT    /drugs/{id}     drug  (admin)     -> all drugs
 */

require __DIR__ . '/db.php';
require __DIR__ . '/cases.php';
require __DIR__ . '/drugs.php';
require __DIR__ . '/his.php';
require __DIR__ . '/his-visits.php';
require __DIR__ . '/his-sync.php';

ini_set('display_errors', '0');
const SESSION_HOURS = 10;

function startSession(): void
{
    // own folder: other XAMPP sites clean the shared one after 24 minutes
    $dir = sys_get_temp_dir() . '/adr_pgx_sessions';
    if (!is_dir($dir)) @mkdir($dir, 0700, true);
    session_save_path($dir);
    ini_set('session.gc_maxlifetime', (string) (SESSION_HOURS * 3600));
    ini_set('session.use_strict_mode', '1');
    session_name('ADRPGX');
    session_set_cookie_params(['path' => '/', 'httponly' => true, 'samesite' => 'Strict', 'secure' => !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off']);
    session_start();
}

/** The signed-in user, checked against the staff table on every request. */
function currentUser(): array
{
    $id = $_SESSION['id'] ?? null;
    if ($id !== null && time() - ($_SESSION['seen'] ?? 0) < SESSION_HOURS * 3600) {
        $u = q('SELECT employee_id AS id, name, role FROM staff WHERE employee_id = ? AND active = 1', [$id])->fetch();
        if ($u) {
            $_SESSION['seen'] = time();
            return $u;
        }
    }
    throw new ApiError(401, 'กรุณาเข้าสู่ระบบใหม่');
}

function login(array $in): array
{
    $id = trim((string) text($in['id'] ?? null));
    $password = is_string($in['password'] ?? null) ? $in['password'] : '';
    $his = hisConfig();
    $u = $his ? hisLogin($his, $id, $password) : localLogin($id, $password);
    if (!$u) {
        usleep(500000);
        throw new ApiError(401, 'รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง');
    }
    session_regenerate_id(true);
    $_SESSION = ['id' => $u['id'], 'seen' => time()];
    return $u;
}

/** Accounts in table staff, used when iMed is not set up. */
function localLogin(string $id, string $password): ?array
{
    $u = q('SELECT * FROM staff WHERE employee_id = ? AND active = 1', [$id])->fetch();
    // verify against a dummy hash for unknown ids, so the answer takes as long either way
    $hash = $u['password_hash'] ?? '$2y$10$1iV98k5lR8UmxK0VP3t/sucTUI0TyNy2NxyZw1XYbfJ0xabgoB/sy';
    $ok = password_verify($password, $hash);
    return $u && $ok ? ['id' => $u['employee_id'], 'name' => $u['name'], 'role' => $u['role']] : null;
}

function handle(): mixed
{
    $method = $_SERVER['REQUEST_METHOD'];
    $path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH) ?: '/';
    $path = trim(preg_replace('#^.*?/api(?=/|$)#', '', $path), '/');
    [$what, $id] = array_pad(explode('/', $path, 2), 2, null);

    $in = [];
    if ($method !== 'GET') {
        // a form on another website cannot send this header
        if (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'adr-pgx') throw new ApiError(403, 'คำขอไม่ถูกต้อง');
        $raw = file_get_contents('php://input');
        $in = $raw === '' ? [] : json_decode($raw, true);
        if (!is_array($in)) throw new ApiError(400, 'รูปแบบข้อมูลไม่ถูกต้อง');
    }

    if ("$method $what" === 'GET login') return ['imed' => hisConfig() !== null];
    startSession();
    if ("$method $what" === 'POST login') return login($in);
    if ("$method $what" === 'POST logout') {
        $_SESSION = [];
        session_destroy();
        return ['ok' => true];
    }

    $user = currentUser();
    session_write_close(); // do not hold the session lock while reading data
    if ("$method $what" === 'GET data') return ['user' => $user, 'drugs' => readDrugs(), 'patients' => readCases(), 'imed' => hisConfig() !== null];
    if ("$method $what/$id" === 'POST his/sync') return hisSync(hisConfig() ?? throw new ApiError(503, 'ยังไม่ได้ตั้งค่าการเชื่อมต่อ iMed'));
    if ("$method $what/$id" === 'POST his/patient') { // POST keeps the HN out of the server's access log
        $his = hisConfig() ?? throw new ApiError(503, 'ยังไม่ได้ตั้งค่าการเชื่อมต่อ iMed');
        return hisPatient($his, (string) text($in['hn'] ?? null), geneCodes());
    }
    if ("$method $what" === 'PUT patients' && $id) return saveCase($id, $in);
    if ("$method $what" === 'DELETE patients' && $id) {
        deleteCase($id, $in['rev'] ?? null);
        return ['ok' => true];
    }
    if ($what === 'drugs' && ($method === 'POST' || ($method === 'PUT' && ctype_digit((string) $id)))) {
        if ($user['role'] !== 'admin') throw new ApiError(403, 'เฉพาะผู้ดูแลระบบเท่านั้น');
        saveDrug($method === 'PUT' ? (int) $id : null, $in);
        return readDrugs();
    }
    throw new ApiError(404, 'ไม่พบคำสั่งนี้');
}

$status = 200;
try {
    $body = handle();
} catch (ApiError $e) {
    $status = $e->status;
    $body = ['error' => $e->getMessage()];
} catch (PDOException $e) {
    error_log('adr-pgx: ' . $e->getMessage());
    $code = (int) ($e->errorInfo[1] ?? 0);
    [$status, $msg] = match (true) {
        $code === 1062 => [409, 'ชื่อยาหรือรหัส item_code นี้มีอยู่แล้ว'],
        $code === 1406 => [400, 'ข้อความยาวเกินกำหนด'],
        in_array($code, [1048, 1265, 1366, 4025], true) => [400, 'ข้อมูลไม่ถูกต้อง'],
        default => [500, 'ฐานข้อมูลขัดข้อง ลองใหม่อีกครั้งหรือแจ้งผู้ดูแลระบบ'],
    };
    $body = ['error' => $msg];
} catch (Throwable $e) {
    error_log('adr-pgx: ' . $e);
    $status = 500;
    $body = ['error' => 'ระบบขัดข้อง ลองใหม่อีกครั้งหรือแจ้งผู้ดูแลระบบ'];
}
http_response_code($status);
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
echo json_encode($body, JSON_UNESCAPED_UNICODE);
