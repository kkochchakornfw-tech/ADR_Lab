<?php
declare(strict_types=1);

/*
 * iMed (read only): one patient by HN, all visits, and the gene tests ordered in them.
 *
 *   patient.hn / hncode -> visit.patient_id -> order_item.visit_id (item.item_code) -> lab_test.order_item_id
 *
 * order date  = order_item.verify_date (the moment the order was confirmed)
 * result date = lab_test.modify_date of the reported lines
 */

/** Gene tests that serve more than one drug, so they cannot be tied to one drug on the settings page. */
const SHARED_GENE_CODES = ['O310'];

/** Lab codes to look for => their drug and gene: those on the settings page (M513, M321, ...) and the shared ones (gene ''). */
function geneCodes(): array
{
    $out = [];
    foreach (q("SELECT c.item_code, d.name, d.gene FROM drug_codes c JOIN drugs d ON d.id = c.drug_id WHERE c.kind = 'lab' AND d.active = 1") as $r) {
        $out[$r['item_code']] = ['drug' => $r['name'], 'gene' => $r['gene']];
    }
    foreach (SHARED_GENE_CODES as $code) $out[$code] = ['drug' => '', 'gene' => ''];
    return $out;
}

/**
 * Positive or Negative, only when the line of this gene says so in its first word; otherwise '' and a person reads the report.
 * HLA-B*58:01 on the settings page is "HLA-B*5801" in iMed, so only letters and digits are compared.
 */
function geneResult(array $lines, string $gene): string
{
    $key = fn(string $s) => strtoupper((string) preg_replace('/[^A-Za-z0-9]/', '', $s));
    if ($key($gene) === '') return '';
    $found = [];
    foreach ($lines as $l) {
        if (str_contains($key($l['name']), $key($gene)) && preg_match('/^(positive|negative)\b/i', $l['value'], $m)) $found[ucfirst(strtolower($m[1]))] = true;
    }
    return count($found) === 1 ? (string) array_key_first($found) : '';
}

/** Reported lab lines by order: [order_item_id => ['lines' => [{ name, value }], 'date' => ...]] */
function hisResults(PDO $db, array $orderIds): array
{
    $out = [];
    foreach (array_chunk($orderIds, 500) as $ids) {
        $in = implode(', ', array_fill(0, count($ids), '?'));
        // each order also carries unused template lines: reported = 0, active = 0
        $rows = hisRows($db, "SELECT order_item_id, name, value, value_addition, comment, modify_date
            FROM lab_test WHERE order_item_id IN ($in) AND active = '1' AND reported = '1'
            ORDER BY order_item_id, result_position", $ids);
        foreach ($rows as $t) {
            $id = $t['order_item_id'];
            $text = array_filter(array_map(fn($k) => trim((string) $t[$k]), ['value', 'value_addition', 'comment']), 'strlen');
            if (!$text) continue;
            $out[$id]['lines'][] = ['name' => trim((string) $t['name']), 'value' => implode("\n", $text)];
            $out[$id]['date'] = max($out[$id]['date'] ?? '', hisDate($t['modify_date']));
        }
    }
    return $out;
}

/** "prename+firstname lastname" of a patient or employee row. */
function hisFullName(array $r): string
{
    return trim(trim((string) $r['prename']) . trim((string) $r['firstname']) . ' ' . trim((string) $r['lastname']));
}

function hisRows(PDO $db, string $sql, array $args): array
{
    $st = $db->prepare($sql);
    $st->execute($args);
    return $st->fetchAll();
}

/** iMed dates may be text, empty or null. */
function hisDate($v): string
{
    return preg_match('/^(\d{4})-(\d{2})-(\d{2})/', (string) $v, $m) && checkdate((int) $m[2], (int) $m[3], (int) $m[1]) ? $m[0] : '';
}

/** $codes: from geneCodes() */
function hisPatient(array $c, string $hn, array $codes): array
{
    $hn = (string) preg_replace('/\s+/', '', $hn);
    if (!preg_match('/^[A-Za-z0-9-]{3,20}$/', $hn)) throw new ApiError(400, 'รูปแบบ HN ไม่ถูกต้อง');
    try {
        $db = hisConnect($c);
        $p = hisRows($db, "SELECT patient_id, hn, hncode, prename, firstname, lastname, birthdate, mobile, telephone
            FROM patient WHERE active = '1' AND (hn = ? OR hncode = ?) LIMIT 1", [$hn, $hn])[0] ?? null;
        if (!$p) throw new ApiError(404, "ไม่พบ HN $hn ใน iMed");

        $visits = hisRows($db, "SELECT visit_id, vn, an, visit_date, visit_time
            FROM visit WHERE patient_id = ? AND active = '1' ORDER BY visit_date DESC, visit_time DESC", [$p['patient_id']]);
        $in = fn(array $a) => implode(', ', array_fill(0, count($a), '?'));
        $orders = !$codes ? [] : hisRows($db, "SELECT o.order_item_id, o.visit_id, o.verify_date, o.order_doctor_eid,
                i.item_code, i.common_name, e.prename, e.firstname, e.lastname
            FROM visit v
            JOIN order_item o ON o.visit_id = v.visit_id
            JOIN item i ON i.item_id = o.item_id
            LEFT JOIN employee e ON e.employee_id = o.order_doctor_eid
            WHERE v.patient_id = ? AND v.active = '1' AND i.item_code IN ({$in($codes)})
            ORDER BY o.verify_date, o.verify_time", [$p['patient_id'], ...array_map('strval', array_keys($codes))]);
        $results = hisResults($db, array_column($orders, 'order_item_id'));
    } catch (PDOException $err) {
        error_log('adr-pgx iMed: ' . $err->getMessage());
        throw new ApiError(503, 'อ่านข้อมูลจาก iMed ไม่ได้ ลองใหม่อีกครั้ง หรือกรอกข้อมูลเอง');
    }

    $genes = [];
    foreach ($orders as $o) {
        $id = $o['order_item_id'];
        $lines = $results[$id]['lines'] ?? [];
        $genes[$o['visit_id']][] = [
            'id' => (string) $id, 'code' => $o['item_code'], 'name' => $o['common_name'],
            'doctor' => hisFullName($o) ?: trim((string) $o['order_doctor_eid']),
            'orderDate' => hisDate($o['verify_date']), 'resultDate' => $results[$id]['date'] ?? '',
            'results' => $lines, 'result' => geneResult($lines, $codes[$o['item_code']]['gene']),
        ];
    }
    return [
        'hn' => trim((string) $p['hncode']) ?: trim((string) $p['hn']),
        'name' => hisFullName($p),
        'dob' => hisDate($p['birthdate']),
        'phone' => trim((string) $p['mobile']) ?: trim((string) $p['telephone']),
        'visits' => array_map(fn($v) => [
            'vn' => trim((string) $v['vn']), 'an' => trim((string) $v['an']),
            'date' => hisDate($v['visit_date']), 'time' => substr((string) $v['visit_time'], 0, 5),
            'genes' => $genes[$v['visit_id']] ?? [],
        ], $visits),
    ];
}
