import pg from 'pg';
import { createHash, timingSafeEqual } from 'node:crypto';
import { ApiError, q, upsert, realDate } from './db.js';
import { hisConfig, admins, departments } from './env.js';

/*
 * iMed (HIS, PostgreSQL). Read only: sign-in, one patient by HN, and the gene tests of a visit.
 *
 *   patient.hn / hncode -> visit.patient_id -> order_item.visit_id (item.item_code) -> lab_test.order_item_id
 *
 * order date  = order_item.verify_date (the moment the order was confirmed)
 * result date = lab_test.modify_date of the reported lines
 */

const pool = hisConfig && new pg.Pool({
  ...hisConfig, max: 5, connectionTimeoutMillis: 8000, idleTimeoutMillis: 30000, application_name: 'adr-pgx',
  types: { getTypeParser: () => (v) => v }, // every value as text: iMed dates must not shift by time zone
});
pool?.on('connect', (c) => { c.query('SET default_transaction_read_only = on; SET statement_timeout = 15000').catch(() => {}); });
pool?.on('error', (e) => console.error('iMed connection:', e.message));

/** Rows of a query with $1, $2 ... ; an array fills = ANY($1). */
export const hisRows = async (sql, args) => (await pool.query(sql, args)).rows;

const trim = (v) => String(v ?? '').trim();
/** iMed dates may be text, empty or null. */
export const hisDate = (v) => (realDate(String(v ?? '')) ? String(v).slice(0, 10) : '');
export const hisPhone = (p) => trim(p.mobile) || trim(p.telephone);
export const hisHn = (p) => trim(p.hncode) || trim(p.hn);
/** "prename+firstname lastname" of a patient or employee row. */
export const hisFullName = (r) => `${trim(r.prename)}${trim(r.firstname)} ${trim(r.lastname)}`.trim();

/* ---------- sign-in: the same check as the rehab system; the iMed password is never stored ---------- */

export async function hisLogin(id, password) {
  if (!id || id.length > 20 || !password) return null;
  let e;
  try {
    [e] = await hisRows('SELECT employee_id, prename, firstname, lastname, password, active, base_med_department_id FROM employee WHERE employee_id = $1 LIMIT 1', [id]);
  } catch (err) {
    console.error('iMed sign-in:', err.message);
    throw new ApiError(503, 'เชื่อมต่อระบบ iMed ไม่ได้ ลองใหม่อีกครั้งหรือแจ้งฝ่าย IT');
  }
  // iMed keeps passwords as MD5
  const given = Buffer.from(createHash('md5').update(password).digest('hex'));
  const stored = Buffer.from(trim(e?.password).toLowerCase());
  if (!e || stored.length !== given.length || !timingSafeEqual(stored, given)) return null;

  const employeeId = trim(e.employee_id);
  const admin = admins.includes(employeeId);
  if (['0', 'f', 'false', 'n', 'no'].includes(trim(e.active).toLowerCase())) throw new ApiError(403, 'บัญชี iMed นี้ถูกปิดใช้งาน');
  if (departments.length && !admin && !departments.includes(trim(e.base_med_department_id))) throw new ApiError(403, 'แผนกของคุณยังไม่ได้รับสิทธิ์ใช้ระบบนี้');

  // Table staff keeps the role and lets an account be switched off (active = 0).
  // password_hash '!' marks an iMed account. An older local account with the same id does not pass on its role.
  const [s] = await q('SELECT password_hash, role, active FROM staff WHERE employee_id = ?', [employeeId]);
  if (s && !s.active) throw new ApiError(403, 'บัญชีนี้ถูกปิดการใช้งานในระบบติดตาม ADR');
  const role = admin ? 'admin' : s?.password_hash === '!' ? s.role : 'staff';
  const name = [trim(e.prename), trim(e.firstname), trim(e.lastname)].filter(Boolean).join(' ').replace(/\s+/g, ' ').slice(0, 150) || `พนักงาน ${employeeId}`;
  await upsert(q, 'staff', { employee_id: employeeId, password_hash: '!', name, role }, ['employee_id']);
  return { id: employeeId, name, role };
}

/* ---------- gene tests ---------- */

/** Gene tests that serve more than one drug, so they cannot be tied to one drug on the settings page. */
export const SHARED_GENE_CODES = ['O310'];

/** Lab codes to look for => their drug and gene: those on the settings page (M513, M321, ...) and the shared ones (gene ''). */
export async function geneCodes() {
  const rows = await q("SELECT c.item_code, d.name, d.gene FROM drug_codes c JOIN drugs d ON d.id = c.drug_id WHERE c.kind = 'lab' AND d.active = 1");
  const out = new Map(rows.map((r) => [r.item_code, { drug: r.name, gene: r.gene }]));
  SHARED_GENE_CODES.forEach((code) => out.set(code, { drug: '', gene: '' }));
  return out;
}

/**
 * Positive or Negative, only when the line of this gene says so in its first word; otherwise '' and a person reads the report.
 * HLA-B*58:01 on the settings page is "HLA-B*5801" in iMed, so only letters and digits are compared.
 */
export function geneResult(lines, gene) {
  const key = (s) => s.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!key(gene)) return '';
  const found = new Set();
  lines.filter((l) => key(l.name).includes(key(gene))).forEach((l) => {
    const m = /^(positive|negative)\b/i.exec(l.value);
    if (m) found.add(m[1].toLowerCase() === 'positive' ? 'Positive' : 'Negative');
  });
  return found.size === 1 ? [...found][0] : '';
}

/** Reported lab lines by order: Map order_item_id => { lines: [{ name, value }], date } */
export async function hisResults(orderIds) {
  const out = new Map();
  if (!orderIds.length) return out;
  // each order also carries unused template lines: reported = 0, active = 0
  const rows = await hisRows(`SELECT order_item_id, name, value, value_addition, comment, modify_date
    FROM lab_test WHERE order_item_id = ANY($1) AND active = '1' AND reported = '1'
    ORDER BY order_item_id, result_position`, [orderIds]);
  rows.forEach((t) => {
    const value = [t.value, t.value_addition, t.comment].map(trim).filter(Boolean).join('\n');
    if (!value) return;
    const r = out.get(t.order_item_id) || { lines: [], date: '' };
    r.lines.push({ name: trim(t.name), value });
    if (hisDate(t.modify_date) > r.date) r.date = hisDate(t.modify_date);
    out.set(t.order_item_id, r);
  });
  return out;
}

/** One patient with every visit and its gene tests. */
export async function hisPatient(rawHn) {
  const hn = String(rawHn ?? '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9-]{3,20}$/.test(hn)) throw new ApiError(400, 'รูปแบบ HN ไม่ถูกต้อง');
  const codes = await geneCodes();
  try {
    const [p] = await hisRows(`SELECT patient_id, hn, hncode, prename, firstname, lastname, birthdate, mobile, telephone
      FROM patient WHERE active = '1' AND (hn = $1 OR hncode = $1) LIMIT 1`, [hn]);
    if (!p) throw new ApiError(404, `ไม่พบ HN ${hn} ใน iMed`);
    const [visits, orders] = await Promise.all([
      hisRows(`SELECT visit_id, vn, an, visit_date, visit_time
        FROM visit WHERE patient_id = $1 AND active = '1' ORDER BY visit_date DESC, visit_time DESC`, [p.patient_id]),
      hisRows(`SELECT o.order_item_id, o.visit_id, o.verify_date, o.order_doctor_eid,
          i.item_code, i.common_name, e.prename, e.firstname, e.lastname
        FROM visit v
        JOIN order_item o ON o.visit_id = v.visit_id
        JOIN item i ON i.item_id = o.item_id
        LEFT JOIN employee e ON e.employee_id = o.order_doctor_eid
        WHERE v.patient_id = $1 AND v.active = '1' AND i.item_code = ANY($2)
        ORDER BY o.verify_date, o.verify_time`, [p.patient_id, [...codes.keys()]]),
    ]);
    const results = await hisResults(orders.map((o) => o.order_item_id));
    const genesOf = (visitId) => orders.filter((o) => o.visit_id === visitId).map((o) => {
      const r = results.get(o.order_item_id) || { lines: [], date: '' };
      return {
        id: o.order_item_id, code: o.item_code, name: o.common_name,
        doctor: hisFullName(o) || trim(o.order_doctor_eid),
        orderDate: hisDate(o.verify_date), resultDate: r.date,
        results: r.lines, result: geneResult(r.lines, codes.get(o.item_code).gene),
      };
    });
    return {
      hn: hisHn(p), name: hisFullName(p), dob: hisDate(p.birthdate), phone: hisPhone(p),
      visits: visits.map((v) => ({
        vn: trim(v.vn), an: trim(v.an), date: hisDate(v.visit_date), time: trim(v.visit_time).slice(0, 5), genes: genesOf(v.visit_id),
      })),
    };
  } catch (err) {
    if (err instanceof ApiError) throw err;
    console.error('iMed patient:', err.message);
    throw new ApiError(503, 'อ่านข้อมูลจาก iMed ไม่ได้ ลองใหม่อีกครั้ง หรือกรอกข้อมูลเอง');
  }
}
