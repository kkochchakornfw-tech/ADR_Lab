<?php
declare(strict_types=1);

/** Drug registry in the app's shape: { id, name, gene, short, active, codes[], weeks: { Negative[], Unknown[] } } */
function readDrugs(): array
{
    $codes = $weeks = [];
    foreach (q('SELECT * FROM drug_codes ORDER BY item_code') as $c) {
        $codes[$c['drug_id']][] = ['code' => $c['item_code'], 'kind' => $c['kind'], 'name' => $c['item_name'] ?? ''];
    }
    foreach (q('SELECT * FROM drug_schedules ORDER BY week_no') as $s) $weeks[$s['drug_id']][$s['pgx_result']][] = "w{$s['week_no']}";
    return array_map(fn($d) => [
        'id' => $d['id'], 'name' => $d['name'], 'gene' => $d['gene'], 'short' => $d['short_name'] ?? '', 'active' => (bool) $d['active'],
        'codes' => $codes[$d['id']] ?? [],
        'weeks' => ['Negative' => $weeks[$d['id']]['Negative'] ?? [], 'Unknown' => $weeks[$d['id']]['Unknown'] ?? []],
    ], q('SELECT * FROM drugs ORDER BY sort_order, id')->fetchAll());
}

/** Create ($id null) or update one drug with its HIS codes and call weeks. */
function saveDrug(?int $id, array $d): void
{
    $name = text($d['name'] ?? null);
    $gene = text($d['gene'] ?? null);
    if (!$name || !$gene) throw new ApiError(400, 'กรอกชื่อยาและชื่อยีน');
    $active = (int) !empty($d['active']);

    tx(function () use ($id, $d, $name, $gene, $active) {
        if ($id === null) {
            $next = (int) q('SELECT COALESCE(MAX(sort_order), 0) + 1 FROM drugs')->fetchColumn();
            q('INSERT INTO drugs (name, gene, short_name, active, sort_order) VALUES (?, ?, ?, ?, ?)', [$name, $gene, text($d['short'] ?? null), $active, $next]);
            $id = (int) db()->lastInsertId();
        } else {
            $old = q('SELECT name FROM drugs WHERE id = ? FOR UPDATE', [$id])->fetchColumn();
            if ($old === false) throw new ApiError(404, 'ไม่พบยานี้ในระบบ');
            if ($old !== $name && q('SELECT 1 FROM patient_cases WHERE drug_id = ? LIMIT 1', [$id])->fetch()) {
                throw new ApiError(409, 'เปลี่ยนชื่อยาไม่ได้ เพราะมีผู้ป่วยใช้ยานี้อยู่');
            }
            q('UPDATE drugs SET name = ?, gene = ?, short_name = ?, active = ? WHERE id = ?', [$name, $gene, text($d['short'] ?? null), $active, $id]);
        }

        q('DELETE FROM drug_codes WHERE drug_id = ?', [$id]);
        foreach ((array) ($d['codes'] ?? []) as $c) {
            q('INSERT INTO drug_codes (item_code, drug_id, kind, item_name) VALUES (?, ?, ?, ?)', [text($c['code'] ?? null), $id, $c['kind'] ?? 'other', text($c['name'] ?? null)]);
        }
        q('DELETE FROM drug_schedules WHERE drug_id = ?', [$id]);
        foreach (['Negative', 'Unknown'] as $result) {
            $weeks = array_unique((array) ($d['weeks'][$result] ?? []));
            if (!$weeks) throw new ApiError(400, 'เลือกอย่างน้อย 1 สัปดาห์ในทุกผลยีน');
            foreach ($weeks as $w) {
                if (!preg_match('/^w[1-9]$/', (string) $w)) throw new ApiError(400, 'สัปดาห์ไม่ถูกต้อง');
                q('INSERT INTO drug_schedules (drug_id, pgx_result, week_no) VALUES (?, ?, ?)', [$id, $result, (int) substr($w, 1)]);
            }
        }
    });
}
