import { createHash } from 'node:crypto';
import { ApiError, q, tx, upsert, text, isoDate } from './db.js';

/* Patient cases: the app's JSON shape <-> tables patient_cases, case_weeks, case_call_attempts. */

const COLS = {
  hn: 'hn', vn: 'vn', name: 'name', dob: 'dob', phone: 'phone',
  regimen: 'regimen', start_date: 'startDate', ordering_doctor: 'orderingDoctor', order_date: 'orderDate',
  pgx_result: 'pgxResult', gene_order_date: 'geneOrderDate', lab_name: 'labName',
  expected_result_date: 'expectedResultDate', lab_result_date: 'labResultDate',
  notify_date: 'notifyDate', notify_pharm: 'notifyPharm',
  pos_imed_by: 'posImedBy', pos_imed_at: 'posImedAt', pos_imed_doctor: 'posImedDoctor', pos_imed_note: 'posImedNote',
  allergy_card_by: 'allergyCardBy', allergy_card_at: 'allergyCardAt', allergy_card_doctor: 'allergyCardDoctor', allergy_card_note: 'allergyCardNote',
  adr_summary: 'adrSummary', adr_summary_custom: 'adrSummaryCustom', adr_summary_note: 'adrSummaryNote',
  status: 'status', closed_at: 'closedAt',
};
const DATE_COLS = ['dob', 'start_date', 'order_date', 'gene_order_date', 'expected_result_date', 'lab_result_date', 'notify_date', 'pos_imed_at', 'allergy_card_at', 'closed_at'];
const KEY_DONE = ['Key Occurrence เรียบร้อยแล้ว', 'ยังไม่ Key Occurrence'];
const IMED_DONE = ['บันทึกแล้ว', 'ยังไม่ได้บันทึก'];
const FORM_SIGNED = ['เซ็นเรียบร้อย', 'ยังไม่ได้เซ็น'];

/** All cases, or just one, in the app's shape. */
export async function readCases(id = null, qx = q) {
  const args = id === null ? [] : [id];
  const wk = id === null ? '' : ' WHERE case_id = ?';
  const tries = {};
  for (const a of await qx(`SELECT case_id, week_no, attempt_date FROM case_call_attempts${wk} ORDER BY id`, args)) {
    (tries[`${a.case_id}/${a.week_no}`] ||= []).push(a.attempt_date);
  }
  const weeks = {};
  for (const w of await qx(`SELECT * FROM case_weeks${wk} ORDER BY week_no`, args)) {
    (weeks[w.case_id] ||= {})[`w${w.week_no}Data`] = {
      channel: w.channel, channelOther: w.channel_other ?? '',
      resp: w.respondent, rel: w.relation ?? '',
      adr: w.adr, pharm: w.pharmacist ?? '', note: w.note ?? '',
      callDate: w.call_date ?? '', due: w.due_date ?? '',
      done: !!w.done, lost: !!w.lost, lostNote: w.lost_note ?? '',
      tries: tries[`${w.case_id}/${w.week_no}`] || [],
    };
  }

  const rows = await qx(`SELECT c.*, d.name AS drug FROM patient_cases c JOIN drugs d ON d.id = c.drug_id${id === null ? '' : ' WHERE c.id = ?'} ORDER BY c.created_at, c.id`, args);
  return rows.map((c) => {
    const p = { id: c.id, patientCategory: c.category, drug: c.drug };
    for (const [col, key] of Object.entries(COLS)) p[key] = c[col] ?? '';
    if (c.start_date === null) p.startDate = '-';
    p.fromTrigger = !!c.from_trigger;
    p.notifyStatus = c.notify_date ? 'โทรแจ้งผลแล้ว' : 'ยังไม่ได้แจ้ง';
    p.posImedRecorded = !!c.pos_imed_recorded;
    p.allergyCardIssued = !!c.allergy_card_issued;

    const doctor = c.refusal_type === 'PhysicianRefusal';
    const patient = c.refusal_type === 'PatientRefusal';
    p.refusalType = c.refusal_type ?? 'N/A';
    p.docReason = doctor ? c.refusal_reason ?? '' : '';
    p.patReason = patient ? c.refusal_reason ?? '' : '';
    p.keyOccurrence = doctor ? KEY_DONE[c.refusal_imed_done ? 0 : 1] : 'N/A';
    p.imedRecorded = patient ? IMED_DONE[c.refusal_imed_done ? 0 : 1] : 'N/A';
    p.signedForm = patient ? FORM_SIGNED[c.refusal_form_signed ? 0 : 1] : 'N/A';

    Object.assign(p, weeks[c.id]);
    // fingerprint of the stored case: a save must quote the one it started from
    p.rev = createHash('md5').update(JSON.stringify(p)).digest('hex');
    return p;
  });
}

/** Create or update one case. Refuses when someone else saved it after this copy was read. */
export async function saveCase(id, p) {
  if (!/^[A-Za-z0-9_-]{1,32}$/.test(id)) throw new ApiError(400, 'id ไม่ถูกต้อง');
  if (text(p.hn) === null) throw new ApiError(400, 'กรอก HN');

  return tx(async (qx) => {
    const exists = (await qx('SELECT id FROM patient_cases WHERE id = ? FOR UPDATE', [id])).length > 0;
    if (exists && p.rev !== (await readCases(id, qx))[0].rev) {
      throw new ApiError(409, 'มีผู้ใช้อื่นแก้ไขเคสนี้หลังจากที่คุณเปิด จึงยังไม่ได้บันทึก กรุณาปิดแล้วเปิดเคสใหม่เพื่อดูข้อมูลล่าสุด');
    }
    if (!exists && p.rev) throw new ApiError(409, 'เคสนี้ถูกลบไปแล้วโดยผู้ใช้อื่น');

    const [drug] = await qx('SELECT id FROM drugs WHERE name = ?', [text(p.drug) ?? '']);
    if (!drug) throw new ApiError(400, 'ไม่พบยานี้ในระบบ');

    const row = { id, category: p.patientCategory === 'pending' ? 'pending' : 'started', drug_id: drug.id };
    for (const [col, key] of Object.entries(COLS)) row[col] = DATE_COLS.includes(col) ? isoDate(p[key]) : text(p[key]);
    if (row.pgx_result === null) throw new ApiError(400, 'เลือกผลตรวจยีน');
    if (row.category === 'started' && row.start_date === null) throw new ApiError(400, 'เลือกวันที่เริ่มยา');
    row.adr_summary ??= 'No ADR';
    row.status ??= 'กำลังติดตาม';
    row.from_trigger = p.fromTrigger ? 1 : 0;
    row.pos_imed_recorded = p.posImedRecorded ? 1 : 0;
    row.allergy_card_issued = p.allergyCardIssued ? 1 : 0;

    const type = row.pgx_result === 'Unknown' ? text(p.refusalType) : null;
    const doctor = type === 'PhysicianRefusal';
    row.refusal_type = type;
    row.refusal_reason = type ? text(doctor ? p.docReason : p.patReason) : null;
    row.refusal_imed_done = type ? +(doctor ? p.keyOccurrence === KEY_DONE[0] : p.imedRecorded === IMED_DONE[0]) : null;
    row.refusal_form_signed = type && !doctor ? +(p.signedForm === FORM_SIGNED[0]) : null;
    await upsert(qx, 'patient_cases', row, ['id']);

    await qx('DELETE FROM case_call_attempts WHERE case_id = ?', [id]);
    for (let n = 1; n <= 9; n += 1) {
      const w = p[`w${n}Data`];
      const tries = Array.isArray(w?.tries) ? w.tries : [];
      if (!w || typeof w !== 'object' || (!w.done && !w.lost && !text(w.due) && !tries.length)) {
        await qx('DELETE FROM case_weeks WHERE case_id = ? AND week_no = ?', [id, n]);
        continue;
      }
      await upsert(qx, 'case_weeks', {
        case_id: id, week_no: n, done: w.done ? 1 : 0,
        call_date: isoDate(w.callDate), due_date: isoDate(w.due),
        channel: text(w.channel) ?? 'Telephone', channel_other: text(w.channelOther),
        respondent: text(w.resp) ?? 'patient', relation: text(w.rel),
        adr: text(w.adr) ?? 'No ADR', pharmacist: text(w.pharm), note: text(w.note),
        lost: w.lost ? 1 : 0, lost_note: text(w.lostNote),
      }, ['case_id', 'week_no']);
      for (const t of tries) {
        const day = isoDate(t);
        if (day) await qx('INSERT INTO case_call_attempts (case_id, week_no, attempt_date) VALUES (?, ?, ?)', [id, n, day]);
      }
    }
    return (await readCases(id, qx))[0];
  });
}

export const deleteCase = (id, rev) => tx(async (qx) => {
  if (!(await qx('SELECT id FROM patient_cases WHERE id = ? FOR UPDATE', [id])).length) return;
  if (rev !== (await readCases(id, qx))[0].rev) throw new ApiError(409, 'มีผู้ใช้อื่นแก้ไขเคสนี้ไปแล้ว จึงยังไม่ได้ลบ ตรวจสอบข้อมูลล่าสุดก่อน');
  await qx('DELETE FROM patient_cases WHERE id = ?', [id]);
});
