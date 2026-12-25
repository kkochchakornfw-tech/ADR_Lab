<?php
declare(strict_types=1);

/*
 * Patient cases: the app's JSON shape <-> tables patient_cases, case_weeks, case_call_attempts.
 * The app writes '-', 'N/A' or '' for "nothing"; the database stores NULL.
 */

const DB_TO_APP_TEXT = [
    'hn' => 'hn', 'vn' => 'vn', 'name' => 'name', 'dob' => 'dob', 'phone' => 'phone',
    'regimen' => 'regimen', 'start_date' => 'startDate', 'ordering_doctor' => 'orderingDoctor', 'order_date' => 'orderDate',
    'pgx_result' => 'pgxResult', 'gene_order_date' => 'geneOrderDate', 'lab_name' => 'labName',
    'expected_result_date' => 'expectedResultDate', 'lab_result_date' => 'labResultDate',
    'notify_date' => 'notifyDate', 'notify_pharm' => 'notifyPharm',
    'pos_imed_by' => 'posImedBy', 'pos_imed_at' => 'posImedAt', 'pos_imed_doctor' => 'posImedDoctor', 'pos_imed_note' => 'posImedNote',
    'allergy_card_by' => 'allergyCardBy', 'allergy_card_at' => 'allergyCardAt', 'allergy_card_doctor' => 'allergyCardDoctor', 'allergy_card_note' => 'allergyCardNote',
    'adr_summary' => 'adrSummary', 'adr_summary_custom' => 'adrSummaryCustom', 'adr_summary_note' => 'adrSummaryNote',
    'status' => 'status', 'closed_at' => 'closedAt',
];
const DATE_COLS = ['dob', 'start_date', 'order_date', 'gene_order_date', 'expected_result_date', 'lab_result_date', 'notify_date', 'pos_imed_at', 'allergy_card_at', 'closed_at'];
const KEY_DONE = ['Key Occurrence เรียบร้อยแล้ว', 'ยังไม่ Key Occurrence'];
const IMED_DONE = ['บันทึกแล้ว', 'ยังไม่ได้บันทึก'];
const FORM_SIGNED = ['เซ็นเรียบร้อย', 'ยังไม่ได้เซ็น'];

function text($v): ?string
{
    if ($v === null) return null;
    if (!is_scalar($v)) throw new ApiError(400, 'รูปแบบข้อมูลไม่ถูกต้อง');
    $s = trim((string) $v);
    return in_array($s, ['', '-', 'N/A'], true) ? null : $s;
}

function isoDate($v): ?string
{
    $s = text($v);
    if ($s === null) return null;
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $s, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
        throw new ApiError(400, "วันที่ไม่ถูกต้อง: $s");
    }
    return $s;
}

/** All cases, or just one, in the app's shape. */
function readCases(?string $id = null): array
{
    $where = $id === null ? '' : ' WHERE c.id = ?';
    $wk = $id === null ? '' : ' WHERE case_id = ?';
    $args = $id === null ? [] : [$id];

    $tries = [];
    foreach (q("SELECT case_id, week_no, attempt_date FROM case_call_attempts$wk ORDER BY id", $args) as $a) {
        $tries[$a['case_id']][$a['week_no']][] = $a['attempt_date'];
    }
    $weeks = [];
    foreach (q("SELECT * FROM case_weeks$wk ORDER BY week_no", $args) as $w) {
        $weeks[$w['case_id']]["w{$w['week_no']}Data"] = [
            'channel' => $w['channel'], 'channelOther' => $w['channel_other'] ?? '',
            'resp' => $w['respondent'], 'rel' => $w['relation'] ?? '',
            'adr' => $w['adr'], 'pharm' => $w['pharmacist'] ?? '', 'note' => $w['note'] ?? '',
            'callDate' => $w['call_date'] ?? '', 'due' => $w['due_date'] ?? '',
            'done' => (bool) $w['done'], 'lost' => (bool) $w['lost'], 'lostNote' => $w['lost_note'] ?? '',
            'tries' => $tries[$w['case_id']][$w['week_no']] ?? [],
        ];
    }

    $out = [];
    foreach (q("SELECT c.*, d.name AS drug FROM patient_cases c JOIN drugs d ON d.id = c.drug_id$where ORDER BY c.created_at, c.id", $args) as $c) {
        $p = ['id' => $c['id'], 'patientCategory' => $c['category'], 'drug' => $c['drug']];
        foreach (DB_TO_APP_TEXT as $col => $key) $p[$key] = $c[$col] ?? '';
        if ($c['start_date'] === null) $p['startDate'] = '-';
        $p['fromTrigger'] = (bool) $c['from_trigger'];
        $p['notifyStatus'] = $c['notify_date'] ? 'โทรแจ้งผลแล้ว' : 'ยังไม่ได้แจ้ง';
        $p['posImedRecorded'] = (bool) $c['pos_imed_recorded'];
        $p['allergyCardIssued'] = (bool) $c['allergy_card_issued'];

        $doctor = $c['refusal_type'] === 'PhysicianRefusal';
        $patient = $c['refusal_type'] === 'PatientRefusal';
        $p['refusalType'] = $c['refusal_type'] ?? 'N/A';
        $p['docReason'] = $doctor ? $c['refusal_reason'] ?? '' : '';
        $p['patReason'] = $patient ? $c['refusal_reason'] ?? '' : '';
        $p['keyOccurrence'] = $doctor ? KEY_DONE[$c['refusal_imed_done'] ? 0 : 1] : 'N/A';
        $p['imedRecorded'] = $patient ? IMED_DONE[$c['refusal_imed_done'] ? 0 : 1] : 'N/A';
        $p['signedForm'] = $patient ? FORM_SIGNED[$c['refusal_form_signed'] ? 0 : 1] : 'N/A';

        $p += $weeks[$c['id']] ?? [];
        // fingerprint of the stored case: a save must quote the one it started from
        $p['rev'] = md5(json_encode($p, JSON_UNESCAPED_UNICODE));
        $out[] = $p;
    }
    return $out;
}

/** Create or update one case. Refuses when someone else saved it after this copy was read. */
function saveCase(string $id, array $p): array
{
    if (!preg_match('/^[A-Za-z0-9_-]{1,32}$/', $id)) throw new ApiError(400, 'id ไม่ถูกต้อง');
    if (text($p['hn'] ?? null) === null) throw new ApiError(400, 'กรอก HN');

    return tx(function () use ($id, $p) {
        $exists = q('SELECT id FROM patient_cases WHERE id = ? FOR UPDATE', [$id])->fetch();
        $rev = $p['rev'] ?? null;
        if ($exists && $rev !== readCases($id)[0]['rev']) {
            throw new ApiError(409, 'มีผู้ใช้อื่นแก้ไขเคสนี้หลังจากที่คุณเปิด จึงยังไม่ได้บันทึก กรุณาปิดแล้วเปิดเคสใหม่เพื่อดูข้อมูลล่าสุด');
        }
        if (!$exists && $rev) throw new ApiError(409, 'เคสนี้ถูกลบไปแล้วโดยผู้ใช้อื่น');

        $drug = q('SELECT id FROM drugs WHERE name = ?', [(string) text($p['drug'] ?? null)])->fetchColumn();
        if (!$drug) throw new ApiError(400, 'ไม่พบยานี้ในระบบ');

        $row = ['id' => $id, 'category' => ($p['patientCategory'] ?? '') === 'pending' ? 'pending' : 'started', 'drug_id' => $drug];
        foreach (DB_TO_APP_TEXT as $col => $key) {
            $row[$col] = in_array($col, DATE_COLS, true) ? isoDate($p[$key] ?? null) : text($p[$key] ?? null);
        }
        if ($row['pgx_result'] === null) throw new ApiError(400, 'เลือกผลตรวจยีน');
        if ($row['category'] === 'started' && $row['start_date'] === null) throw new ApiError(400, 'เลือกวันที่เริ่มยา');
        $row['adr_summary'] ??= 'No ADR';
        $row['status'] ??= 'กำลังติดตาม';
        $row['from_trigger'] = (int) !empty($p['fromTrigger']);
        $row['pos_imed_recorded'] = (int) !empty($p['posImedRecorded']);
        $row['allergy_card_issued'] = (int) !empty($p['allergyCardIssued']);

        $type = $row['pgx_result'] === 'Unknown' ? text($p['refusalType'] ?? null) : null;
        $doctor = $type === 'PhysicianRefusal';
        $row['refusal_type'] = $type;
        $row['refusal_reason'] = $type ? text($p[$doctor ? 'docReason' : 'patReason'] ?? null) : null;
        $row['refusal_imed_done'] = $type ? (int) ($doctor ? ($p['keyOccurrence'] ?? '') === KEY_DONE[0] : ($p['imedRecorded'] ?? '') === IMED_DONE[0]) : null;
        $row['refusal_form_signed'] = $type && !$doctor ? (int) (($p['signedForm'] ?? '') === FORM_SIGNED[0]) : null;
        upsert('patient_cases', $row, ['id']);

        q('DELETE FROM case_call_attempts WHERE case_id = ?', [$id]);
        for ($n = 1; $n <= 9; $n++) {
            $w = $p["w{$n}Data"] ?? null;
            $tries = is_array($w['tries'] ?? null) ? $w['tries'] : [];
            if (!is_array($w) || (empty($w['done']) && empty($w['lost']) && !text($w['due'] ?? null) && !$tries)) {
                q('DELETE FROM case_weeks WHERE case_id = ? AND week_no = ?', [$id, $n]);
                continue;
            }
            upsert('case_weeks', [
                'case_id' => $id, 'week_no' => $n, 'done' => (int) !empty($w['done']),
                'call_date' => isoDate($w['callDate'] ?? null), 'due_date' => isoDate($w['due'] ?? null),
                'channel' => text($w['channel'] ?? null) ?? 'Telephone', 'channel_other' => text($w['channelOther'] ?? null),
                'respondent' => text($w['resp'] ?? null) ?? 'patient', 'relation' => text($w['rel'] ?? null),
                'adr' => text($w['adr'] ?? null) ?? 'No ADR', 'pharmacist' => text($w['pharm'] ?? null), 'note' => text($w['note'] ?? null),
                'lost' => (int) !empty($w['lost']), 'lost_note' => text($w['lostNote'] ?? null),
            ], ['case_id', 'week_no']);
            foreach ($tries as $t) {
                if ($day = isoDate($t)) q('INSERT INTO case_call_attempts (case_id, week_no, attempt_date) VALUES (?, ?, ?)', [$id, $n, $day]);
            }
        }
        return readCases($id)[0];
    });
}

function deleteCase(string $id, ?string $rev): void
{
    tx(function () use ($id, $rev) {
        if (!q('SELECT id FROM patient_cases WHERE id = ? FOR UPDATE', [$id])->fetch()) return;
        if ($rev !== readCases($id)[0]['rev']) throw new ApiError(409, 'มีผู้ใช้อื่นแก้ไขเคสนี้ไปแล้ว จึงยังไม่ได้ลบ ตรวจสอบข้อมูลล่าสุดก่อน');
        q('DELETE FROM patient_cases WHERE id = ?', [$id]);
    });
}
