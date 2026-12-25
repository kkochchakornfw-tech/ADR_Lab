<?php
declare(strict_types=1);

/*
 * iMed -> Trigger tool, without anyone typing:
 *   1. gene tests ordered in iMed become cases (category pending)
 *   2. results of open cases follow iMed
 * Table his_orders remembers every order taken in, so a deleted case does not come back.
 * iMed is only read. Started by the open app; asks iMed at most once per SYNC_EVERY seconds for everybody.
 */

const SYNC_EVERY = 300;
const SYNC_RETRY = 60;
const SYNC_FIRST_DAYS = 30; // how far back the first run looks
const SYNC_DAYS = 7;        // later runs, counted back from the last good one
/** O310 is taken in under this drug (HLA-A*3101 concerns carbamazepine) and marked for a person to check. */
const SHARED_GENE_DRUG = 'Carbamazepine';

function hisSync(array $his): array
{
    $changed = 0;
    $s = q('SELECT tried_at, ok_at, TIMESTAMPDIFF(SECOND, tried_at, NOW()) AS age FROM his_sync WHERE id = 1')->fetch();
    $wait = $s && $s['ok_at'] !== null && $s['ok_at'] >= $s['tried_at'] ? SYNC_EVERY : SYNC_RETRY;
    if ((!$s || $s['age'] === null || $s['age'] >= $wait) && q("SELECT GET_LOCK('adr_pgx_sync', 0)")->fetchColumn()) {
        try {
            q('INSERT INTO his_sync (id, tried_at) VALUES (1, NOW()) ON DUPLICATE KEY UPDATE tried_at = NOW()');
            $since = $s && $s['ok_at'] ? strtotime($s['ok_at']) - SYNC_DAYS * 86400 : time() - SYNC_FIRST_DAYS * 86400;
            $changed = syncOrders($his, date('Y-m-d', $since));
            q('UPDATE his_sync SET ok_at = NOW() WHERE id = 1');
        } catch (Throwable $e) {
            error_log('adr-pgx iMed sync: ' . $e->getMessage());
        } finally {
            q("SELECT RELEASE_LOCK('adr_pgx_sync')");
        }
    }

    $s = q('SELECT tried_at, ok_at FROM his_sync WHERE id = 1')->fetch() ?: ['tried_at' => null, 'ok_at' => null];
    $review = [];
    foreach (q("SELECT h.case_id, h.item_code FROM his_orders h JOIN patient_cases c ON c.id = h.case_id
        WHERE c.pgx_result = 'Waiting' AND h.result_date IS NOT NULL AND h.result IS NULL") as $r) $review[$r['case_id']] = 'unread';
    foreach (q("SELECT h.case_id, h.item_code FROM his_orders h JOIN patient_cases c ON c.id = h.case_id WHERE c.pgx_result = 'Waiting'") as $r) {
        if (in_array($r['item_code'], SHARED_GENE_CODES, true)) $review[$r['case_id']] = 'choose';
    }
    return ['changed' => $changed, 'okAt' => $s['ok_at'], 'error' => $s['tried_at'] !== null && ($s['ok_at'] === null || $s['ok_at'] < $s['tried_at']), 'review' => (object) $review];
}

function syncOrders(array $his, string $since): int
{
    $codes = geneCodes();
    $db = hisConnect($his);
    $db->exec('SET statement_timeout = 15000');
    $in = fn(array $a) => implode(', ', array_fill(0, count($a), '?'));

    $items = array_column(hisRows($db, "SELECT item_id, item_code FROM item WHERE item_code IN ({$in($codes)})", array_map('strval', array_keys($codes))), 'item_code', 'item_id');
    $orders = !$items ? [] : hisRows($db, "SELECT o.order_item_id, o.item_id, o.verify_date, o.order_doctor_eid, v.vn, v.patient_id
        FROM order_item o JOIN visit v ON v.visit_id = o.visit_id
        WHERE o.item_id IN ({$in($items)}) AND o.verify_date >= ? AND v.active = '1'
        ORDER BY o.verify_date, o.verify_time", [...array_map('strval', array_keys($items)), $since]);
    if ($orders) {
        $ids = array_column($orders, 'order_item_id');
        $seen = array_flip(q("SELECT order_item_id FROM his_orders WHERE order_item_id IN ({$in($ids)})", $ids)->fetchAll(PDO::FETCH_COLUMN));
        $orders = array_filter($orders, fn($o) => !isset($seen[$o['order_item_id']]));
    }

    $changed = 0;
    foreach ($orders as $o) {
        $code = $items[$o['item_id']];
        $drug = $codes[$code]['drug'] ?: SHARED_GENE_DRUG;
        try {
            $caseId = q('SELECT c.id FROM patient_cases c JOIN drugs d ON d.id = c.drug_id WHERE c.vn = ? AND (d.name = ? OR ? = 1) ORDER BY d.name = ? DESC LIMIT 1',
                [trim((string) $o['vn']), $drug, (int) in_array($code, SHARED_GENE_CODES, true), $drug])->fetchColumn();
            if (!$caseId) {
                $p = hisRows($db, 'SELECT hn, hncode, prename, firstname, lastname, birthdate, mobile, telephone FROM patient WHERE patient_id = ?', [$o['patient_id']])[0] ?? null;
                if (!$p) continue;
                $e = hisRows($db, 'SELECT prename, firstname, lastname FROM employee WHERE employee_id = ?', [$o['order_doctor_eid']])[0] ?? null;
                $caseId = 'h' . $o['order_item_id'];
                saveCase($caseId, [
                    'patientCategory' => 'pending', 'pgxResult' => 'Waiting', 'drug' => $drug,
                    'hn' => trim((string) $p['hncode']) ?: trim((string) $p['hn']), 'vn' => trim((string) $o['vn']),
                    'name' => hisFullName($p), 'dob' => hisDate($p['birthdate']), 'phone' => mb_substr(trim((string) $p['mobile']) ?: trim((string) $p['telephone']), 0, 50),
                    'orderingDoctor' => ($e ? hisFullName($e) : '') ?: trim((string) $o['order_doctor_eid']), 'orderDate' => hisDate($o['verify_date']),
                ]);
                $changed++;
            }
            q('INSERT INTO his_orders (order_item_id, case_id, item_code) VALUES (?, ?, ?)', [$o['order_item_id'], $caseId, $code]);
        } catch (ApiError $err) { // one bad row must not stop the others
            error_log("adr-pgx iMed order {$o['order_item_id']}: " . $err->getMessage());
        }
    }

    $open = q("SELECT h.* FROM his_orders h JOIN patient_cases c ON c.id = h.case_id
        WHERE c.status = 'กำลังติดตาม' AND h.created_at > NOW() - INTERVAL 180 DAY ORDER BY h.created_at, h.order_item_id")->fetchAll();
    $results = hisResults($db, array_column($open, 'order_item_id'));
    foreach ($open as $h) {
        $r = $results[$h['order_item_id']] ?? null;
        if (!$r) continue;
        $result = geneResult($r['lines'], $codes[$h['item_code']]['gene'] ?? '') ?: null;
        $date = $r['date'] ?: null;
        // only a change in iMed is written, so a result corrected in the app is not undone at the next run
        if ($result === $h['result'] && $date === $h['result_date']) continue;
        tx(function () use ($h, $result, $date) {
            q('UPDATE his_orders SET result = ?, result_date = ? WHERE order_item_id = ?', [$result, $date, $h['order_item_id']]);
            q("UPDATE patient_cases SET lab_result_date = ? WHERE id = ? AND (category = 'pending' OR from_trigger = 1)", [$date, $h['case_id']]);
            if ($result && $result !== $h['result']) {
                q('UPDATE patient_cases SET pgx_result = ?, refusal_type = NULL, refusal_reason = NULL, refusal_imed_done = NULL, refusal_form_signed = NULL WHERE id = ?', [$result, $h['case_id']]);
            }
        });
        $changed++;
    }
    return $changed;
}
