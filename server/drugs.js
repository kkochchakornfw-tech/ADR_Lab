import { ApiError, q, tx, text } from './db.js';

/** Drug registry in the app's shape: { id, name, gene, short, active, codes[], weeks: { Negative[], Unknown[] } } */
export async function readDrugs() {
  const [drugs, codes, weeks] = await Promise.all([
    q('SELECT * FROM drugs ORDER BY sort_order, id'),
    q('SELECT * FROM drug_codes ORDER BY item_code'),
    q('SELECT * FROM drug_schedules ORDER BY week_no'),
  ]);
  const weeksOf = (d, result) => weeks.filter((s) => s.drug_id === d.id && s.pgx_result === result).map((s) => `w${s.week_no}`);
  return drugs.map((d) => ({
    id: d.id, name: d.name, gene: d.gene, short: d.short_name ?? '', active: !!d.active,
    codes: codes.filter((c) => c.drug_id === d.id).map((c) => ({ code: c.item_code, kind: c.kind, name: c.item_name ?? '' })),
    weeks: { Negative: weeksOf(d, 'Negative'), Unknown: weeksOf(d, 'Unknown') },
  }));
}

/** Create (id null) or update one drug with its HIS codes and call weeks. */
export async function saveDrug(id, d) {
  const name = text(d.name);
  const gene = text(d.gene);
  if (!name || !gene) throw new ApiError(400, 'กรอกชื่อยาและชื่อยีน');
  const active = d.active ? 1 : 0;

  await tx(async (qx) => {
    let drugId = id;
    if (drugId === null) {
      const [{ next }] = await qx('SELECT COALESCE(MAX(sort_order), 0) + 1 AS next FROM drugs');
      drugId = (await qx('INSERT INTO drugs (name, gene, short_name, active, sort_order) VALUES (?, ?, ?, ?, ?)', [name, gene, text(d.short), active, next])).insertId;
    } else {
      const [old] = await qx('SELECT name FROM drugs WHERE id = ? FOR UPDATE', [drugId]);
      if (!old) throw new ApiError(404, 'ไม่พบยานี้ในระบบ');
      if (old.name !== name && (await qx('SELECT 1 FROM patient_cases WHERE drug_id = ? LIMIT 1', [drugId])).length) {
        throw new ApiError(409, 'เปลี่ยนชื่อยาไม่ได้ เพราะมีผู้ป่วยใช้ยานี้อยู่');
      }
      await qx('UPDATE drugs SET name = ?, gene = ?, short_name = ?, active = ? WHERE id = ?', [name, gene, text(d.short), active, drugId]);
    }

    await qx('DELETE FROM drug_codes WHERE drug_id = ?', [drugId]);
    for (const c of Array.isArray(d.codes) ? d.codes : []) {
      await qx('INSERT INTO drug_codes (item_code, drug_id, kind, item_name) VALUES (?, ?, ?, ?)', [text(c?.code), drugId, text(c?.kind) ?? 'other', text(c?.name)]);
    }
    await qx('DELETE FROM drug_schedules WHERE drug_id = ?', [drugId]);
    for (const result of ['Negative', 'Unknown']) {
      const weeks = [...new Set(Array.isArray(d.weeks?.[result]) ? d.weeks[result] : [])];
      if (!weeks.length) throw new ApiError(400, 'เลือกอย่างน้อย 1 สัปดาห์ในทุกผลยีน');
      for (const w of weeks) {
        if (!/^w[1-9]$/.test(w)) throw new ApiError(400, 'สัปดาห์ไม่ถูกต้อง');
        await qx('INSERT INTO drug_schedules (drug_id, pgx_result, week_no) VALUES (?, ?, ?)', [drugId, result, Number(w[1])]);
      }
    }
  });
}
