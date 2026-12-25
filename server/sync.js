import { ApiError, q, tx, withConnection } from './db.js';
import { saveCase } from './cases.js';
import { SHARED_GENE_CODES, geneCodes, geneResult, hisRows, hisResults, hisDate, hisPhone, hisHn, hisFullName } from './his.js';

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

/** Local date, some days before now or before a 'YYYY-MM-DD hh:mm:ss' from the database. */
function daysBefore(when, days) {
  const d = when ? new Date(when.replace(' ', 'T')) : new Date();
  d.setDate(d.getDate() - days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export async function hisSync() {
  let changed = 0;
  const state = async () => (await q('SELECT tried_at, ok_at, TIMESTAMPDIFF(SECOND, tried_at, NOW()) AS age FROM his_sync WHERE id = 1'))[0] || { tried_at: null, ok_at: null, age: null };
  const due = (s) => s.age === null || s.age >= (s.ok_at && s.ok_at >= s.tried_at ? SYNC_EVERY : SYNC_RETRY);
  if (due(await state())) {
    // the lock belongs to its connection, so that one is kept until the end
    await withConnection(async (qx) => {
      const [{ got }] = await qx("SELECT GET_LOCK('adr_pgx_sync', 0) AS got");
      if (!got) return;
      try {
        const s = await state();
        if (!due(s)) return;
        await q('INSERT INTO his_sync (id, tried_at) VALUES (1, NOW()) ON DUPLICATE KEY UPDATE tried_at = NOW()');
        changed = await syncOrders(s.ok_at ? daysBefore(s.ok_at, SYNC_DAYS) : daysBefore(null, SYNC_FIRST_DAYS));
        await q('UPDATE his_sync SET ok_at = NOW() WHERE id = 1');
      } catch (e) {
        console.error('iMed sync:', e.message);
      } finally {
        await qx("SELECT RELEASE_LOCK('adr_pgx_sync')");
      }
    });
  }

  const s = await state();
  const review = {};
  for (const r of await q("SELECT h.case_id, h.item_code, h.result, h.result_date FROM his_orders h JOIN patient_cases c ON c.id = h.case_id WHERE c.pgx_result = 'Waiting'")) {
    if (SHARED_GENE_CODES.includes(r.item_code)) review[r.case_id] = 'choose';
    else if (r.result_date && !r.result) review[r.case_id] ??= 'unread';
  }
  return { changed, okAt: s.ok_at, error: !!s.tried_at && (!s.ok_at || s.ok_at < s.tried_at), review };
}

async function syncOrders(since) {
  const codes = await geneCodes();
  const items = new Map((await hisRows('SELECT item_id, item_code FROM item WHERE item_code = ANY($1)', [[...codes.keys()]])).map((i) => [i.item_id, i.item_code]));
  let orders = !items.size ? [] : await hisRows(`SELECT o.order_item_id, o.item_id, o.verify_date, o.order_doctor_eid, v.vn, v.patient_id
    FROM order_item o JOIN visit v ON v.visit_id = o.visit_id
    WHERE o.item_id = ANY($1) AND o.verify_date >= $2 AND v.active = '1'
    ORDER BY o.verify_date, o.verify_time`, [[...items.keys()], since]);
  if (orders.length) {
    const seen = new Set((await q('SELECT order_item_id FROM his_orders WHERE order_item_id IN (?)', [orders.map((o) => o.order_item_id)])).map((r) => r.order_item_id));
    orders = orders.filter((o) => !seen.has(o.order_item_id));
  }

  let changed = 0;
  for (const o of orders) {
    const code = items.get(o.item_id);
    const drug = codes.get(code).drug || SHARED_GENE_DRUG;
    const vn = String(o.vn ?? '').trim();
    try {
      const [known] = await q('SELECT c.id FROM patient_cases c JOIN drugs d ON d.id = c.drug_id WHERE c.vn = ? AND (d.name = ? OR ? = 1) ORDER BY d.name = ? DESC LIMIT 1',
        [vn, drug, SHARED_GENE_CODES.includes(code) ? 1 : 0, drug]);
      let caseId = known?.id;
      if (!caseId) {
        const [p] = await hisRows('SELECT hn, hncode, prename, firstname, lastname, birthdate, mobile, telephone FROM patient WHERE patient_id = $1', [o.patient_id]);
        if (!p) continue;
        const [e] = await hisRows('SELECT prename, firstname, lastname FROM employee WHERE employee_id = $1', [o.order_doctor_eid]);
        caseId = `h${o.order_item_id}`;
        await saveCase(caseId, {
          patientCategory: 'pending', pgxResult: 'Waiting', drug, hn: hisHn(p), vn,
          name: hisFullName(p), dob: hisDate(p.birthdate), phone: hisPhone(p).slice(0, 50),
          orderingDoctor: (e && hisFullName(e)) || o.order_doctor_eid, orderDate: hisDate(o.verify_date),
        });
        changed += 1;
      }
      await q('INSERT INTO his_orders (order_item_id, case_id, item_code) VALUES (?, ?, ?)', [o.order_item_id, caseId, code]);
    } catch (err) { // one bad row must not stop the others
      if (!(err instanceof ApiError)) throw err;
      console.error(`iMed order ${o.order_item_id}:`, err.message);
    }
  }

  const open = await q(`SELECT h.* FROM his_orders h JOIN patient_cases c ON c.id = h.case_id
    WHERE c.status = 'กำลังติดตาม' AND h.created_at > NOW() - INTERVAL 180 DAY ORDER BY h.created_at, h.order_item_id`);
  const results = await hisResults(open.map((h) => h.order_item_id));
  for (const h of open) {
    const r = results.get(h.order_item_id);
    if (!r) continue;
    const result = geneResult(r.lines, codes.get(h.item_code)?.gene ?? '') || null;
    const date = r.date || null;
    // only a change in iMed is written, so a result corrected in the app is not undone at the next run
    if (result === h.result && date === h.result_date) continue;
    await tx(async (qx) => {
      await qx('UPDATE his_orders SET result = ?, result_date = ? WHERE order_item_id = ?', [result, date, h.order_item_id]);
      await qx("UPDATE patient_cases SET lab_result_date = ? WHERE id = ? AND (category = 'pending' OR from_trigger = 1)", [date, h.case_id]);
      if (result && result !== h.result) {
        await qx('UPDATE patient_cases SET pgx_result = ?, refusal_type = NULL, refusal_reason = NULL, refusal_imed_done = NULL, refusal_form_signed = NULL WHERE id = ?', [result, h.case_id]);
      }
    });
    changed += 1;
  }
  return changed;
}
