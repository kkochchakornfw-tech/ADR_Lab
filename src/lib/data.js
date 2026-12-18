// Data layer: storage, protocol schedule, Thai date helpers, sample data.
// Storage key is shared with the original ADRedit.html so existing records carry over.

export const STORAGE_KEY = 'adr_app_patients_v5';
const PHARM_KEY = 'adr_app_last_pharmacist';

import { DRUGS, DRUG_LIST, drugWeeks, usedWeekIds } from './drugs.js';
export { DRUGS, DRUG_LIST };

export const WEEKS = [
  { id: 'w1', label: 'W1', day: 7 },
  { id: 'w2', label: 'W2', day: 14 },
  { id: 'w3', label: 'W3', day: 21 },
  { id: 'w4', label: 'W4', day: 28 },
  { id: 'w5', label: 'W5', day: 35 },
  { id: 'w6', label: 'W6', day: 42 },
  { id: 'w7', label: 'W7', day: 49 },
  { id: 'w8', label: 'W8', day: 56 },
  { id: 'w9', label: 'W9', day: 63 },
];
/**
 * Weeks that at least one drug schedules, plus any week already recorded for the given patients
 * (so a call saved before a schedule change still shows). Tables, the calendar legend and the report use this.
 */
export const weeksInUse = (patients = []) => {
  const used = usedWeekIds();
  patients.forEach((p) => WEEKS.forEach((w) => { const x = p[`${w.id}Data`]; if (x && (x.done || x.lost)) used.add(w.id); }));
  return WEEKS.filter((w) => used.has(w.id));
};

/* `value` is what gets stored and must not change; `label` is shown in forms, `short` in tight table cells */
export const ADR_OUTCOMES = [
  { value: 'No ADR', th: 'ไม่พบอาการ', report: 'ผู้ป่วยปฏิเสธอาการไม่พึงประสงค์จากยา', tone: 'ok' },
  { value: 'Side effects', th: 'อาการข้างเคียง', report: 'ผู้ป่วยเกิดอาการข้างเคียงจากการใช้ยา', tone: 'side' },
  { value: 'Allergy (minor)', th: 'แพ้ยาไม่รุนแรง', report: 'ผู้ป่วยสงสัยแพ้ยาชนิดไม่รุนแรง', tone: 'minor' },
  { value: 'Allergy (major)', label: 'Allergy (Seriously:Anaphylaxis, SJS, TEN, DRESS)', short: 'Allergy (Seriously)', th: 'แพ้ยารุนแรง', report: 'ผู้ป่วยสงสัยแพ้ยาชนิดรุนแรง', tone: 'major' },
];
/** Overall-summary choices: the weekly results plus "could not follow up" and a free-text "other". */
export const SUMMARY_OUTCOMES = [
  ...ADR_OUTCOMES,
  { value: 'Lost to follow-up', label: 'ไม่สามารถติดตามผู้ป่วยได้', short: 'ติดตามไม่ได้', th: 'ไม่สามารถติดตามผู้ป่วยได้', report: 'ไม่สามารถติดตามผู้ป่วยได้', tone: 'lost' },
  { value: 'Other', label: 'อื่น ๆ (พิมพ์เอง)', short: 'อื่น ๆ', th: 'อื่น ๆ (พิมพ์เอง)', report: '', tone: 'other' },
];
export const adrMeta = (v) => SUMMARY_OUTCOMES.find((o) => o.value === v) || ADR_OUTCOMES[0];
/** Starting text for the overall summary; "…" is the part the pharmacist fills in. */
const SUMMARY_TEMPLATE = {
  'No ADR': 'จากการติดตามผู้ป่วย…ไม่เกิดอาการไม่พึงประสงค์',
  'Side effects': 'จากการติดตามผู้ป่วย…เกิดอาการข้างเคียงจากยา',
  'Allergy (minor)': 'จากการติดตามผู้ป่วย…สงสัยแพ้ยาชนิดไม่รุนแรง',
  'Allergy (major)': 'จากการติดตามผู้ป่วย…สงสัยแพ้ยาชนิดรุนแรง',
};
export const summaryTemplate = (adr) => SUMMARY_TEMPLATE[adr] || SUMMARY_TEMPLATE['No ADR'];
export const isSummaryTemplate = (text) => Object.values(SUMMARY_TEMPLATE).includes(text);
/** The summary sentence for a patient: what was typed, or the template if the field was never filled. */
export const summaryTextOf = (p) => (p.adrSummaryText == null ? summaryTemplate(p.adrSummary) : p.adrSummaryText);
/** Overall result as printed on the report: the full sentence of the picked option, or the typed text for "อื่น ๆ". */
export const summaryText = (p) => (p.adrSummary === 'Other' ? (p.adrSummaryCustom || '').trim() : adrMeta(p.adrSummary).report);
/**
 * The report sentence used to be free text. Text a pharmacist wrote there (not a template, not empty)
 * moves into the note so it still prints; the note is the one free-text field now.
 */
export function noteWithOldSummary(p) {
  const old = (p.adrSummaryText || '').trim();
  const note = p.adrSummaryNote || '';
  if (!old || isSummaryTemplate(old) || note.includes(old)) return note;
  return note.trim() ? `${old}\n${note}` : old;
}
export const adrLabel = (v) => adrMeta(v).label || adrMeta(v).value;
export const adrShort = (v) => adrMeta(v).short || adrMeta(v).value;

/**
 * Quick-pick chips asked on every follow-up call (same as the original form).
 * Picking a chip writes its text at the front of the note, so the note stays the single record:
 * "กินยาสม่ำเสมอ, ปกติ, ทานยาต่อเนื่องได้".
 */
export const COMPLIANCE = [
  { value: 'กินยาสม่ำเสมอ', label: 'สม่ำเสมอ', tone: 'ok' },
  { value: 'กินยาไม่สม่ำเสมอ', label: 'ไม่สม่ำเสมอ', tone: 'side' },
  { value: 'หยุดยาเอง', label: 'หยุดยาเอง', tone: 'minor' },
];
export const MONITOR_NORMAL = 'ปกติ';
/** Auto text written into the note next to "ปกติ", and removed again when ปกติ is unpicked. */
export const NORMAL_TEXT = 'ไม่มีผื่น ไม่มีไข้ ไม่มีอาการอักเสบของเยื่อบุ';
export const MONITOR_SYMPTOMS = ['ไข้', 'ปวดกล้ามเนื้อ', 'ปวดศีรษะ', 'ไอ', 'น้ำมูกไหล', 'เจ็บคอ', 'ผื่น'];
const CHIP_VALUES = [...COMPLIANCE.map((c) => c.value), MONITOR_NORMAL, ...MONITOR_SYMPTOMS];

const noteParts = (note) => (note || '').split(',').map((s) => s.trim()).filter(Boolean);
/** Chips currently picked in a note. */
export const chipsOf = (note) => noteParts(note).filter((s) => CHIP_VALUES.includes(s));
/** Toggle one chip in the note, keeping the free text. Compliance is single-choice; ปกติ excludes symptoms. */
export function toggleChip(note, value) {
  const parts = noteParts(note);
  const custom = parts.filter((s) => !CHIP_VALUES.includes(s) && s !== NORMAL_TEXT);
  let picked = parts.filter((s) => CHIP_VALUES.includes(s));
  if (picked.includes(value)) picked = picked.filter((s) => s !== value);
  else {
    if (COMPLIANCE.some((c) => c.value === value)) picked = picked.filter((s) => !COMPLIANCE.some((c) => c.value === s));
    if (value === MONITOR_NORMAL) picked = picked.filter((s) => !MONITOR_SYMPTOMS.includes(s));
    if (MONITOR_SYMPTOMS.includes(value)) picked = picked.filter((s) => s !== MONITOR_NORMAL);
    picked.push(value);
  }
  picked.sort((a, b) => CHIP_VALUES.indexOf(a) - CHIP_VALUES.indexOf(b));
  const auto = picked.includes(MONITOR_NORMAL) ? [NORMAL_TEXT] : [];
  return [...picked, ...auto, ...custom].join(', ');
}
/** Symptoms picked in a week's note. */
export const symptomsOf = (w) => chipsOf(w && w.note).filter((s) => MONITOR_SYMPTOMS.includes(s));
/** Kept for the printed report: the note already carries the chips, so nothing extra to print. */
export const symptomText = () => '';

/* Printed wording: compliance reads "ทานยา…"; "ปกติ" expands to the standard no-symptom sentence. */
const COMPLIANCE_PRINT = { 'กินยาสม่ำเสมอ': 'ทานยาสม่ำเสมอ', 'กินยาไม่สม่ำเสมอ': 'ทานยาไม่สม่ำเสมอ', 'หยุดยาเอง': 'หยุดยาเอง' };
/**
 * Bullet lines for one recorded week on the printed report:
 * compliance · "ADR sentence : symptoms + typed note" (auto text for "ปกติ").
 */
export function reportLines(w) {
  const parts = noteParts(w && w.note);
  const lines = [];
  const comp = parts.find((s) => COMPLIANCE_PRINT[s]);
  if (comp) lines.push(COMPLIANCE_PRINT[comp]);
  const sym = parts.filter((s) => MONITOR_SYMPTOMS.includes(s));
  const symText = sym.length ? `มีอาการ ${sym.join(', ')}` : parts.includes(MONITOR_NORMAL) ? NORMAL_TEXT : '';
  const adr = adrMeta(w && w.adr).report;
  /* the typed note is part of what the patient reported, so it follows the symptoms on the same line */
  const free = parts.filter((s) => !CHIP_VALUES.includes(s) && s !== NORMAL_TEXT).join(', ');
  const detail = [symText, free].filter(Boolean).join(' ');
  lines.push(detail ? `${adr} : ${detail}` : adr);
  return lines;
}

export const CHANNELS = [
  { value: 'Telephone', th: 'โทรศัพท์' },
  { value: 'OPD', th: 'ผู้ป่วยนอก (OPD)' },
  { value: 'IPD', th: 'ผู้ป่วยใน (IPD)' },
  { value: 'Others', th: 'อื่น ๆ' },
];
export const channelTh = (w) => {
  if (!w) return '-';
  if (w.channel === 'Others') return `อื่น ๆ (${w.channelOther || '-'})`;
  return (CHANNELS.find((c) => c.value === w.channel) || {}).th || w.channel || '-';
};

export const STATUSES = ['กำลังติดตาม', 'ปิดเคส', 'ปิดเคส ติดตามไม่ได้', 'หยุดยา/เปลี่ยนยา'];
export const statusLabel = (s) => (s === 'ปิดเคส' ? 'ปิดเคสสำเร็จ' : s);

export const PGX = {
  Negative: { th: 'Negative', tone: 'neg' },
  Unknown: { th: 'Unknown', tone: 'unk' },
  Waiting: { th: 'Waiting', tone: 'wait' },
  Positive: { th: 'Positive', tone: 'pos' },
};

// ---------- dates ----------
const pad = (n) => String(n).padStart(2, '0');
export const toIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseIso = (s) => {
  if (!s || s === '-' || typeof s !== 'string') return null;
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return new Date(+m[1], +m[2] - 1, +m[3]);
};
export const todayIso = () => toIso(new Date());
export const addDays = (iso, n) => {
  const d = parseIso(iso);
  if (!d) return null;
  d.setDate(d.getDate() + n);
  return toIso(d);
};
export const daysBetween = (aIso, bIso) => {
  const a = parseIso(aIso), b = parseIso(bIso);
  if (!a || !b) return null;
  return Math.round((b - a) / 86400000);
};

export const MONTHS_TH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
export const MONTHS_TH_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export const DAYS_TH = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];
export const DAYS_TH_SHORT = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];

/** dd/mm/yyyy, Christian-era year (27/11/2026) — the one date format used across the app */
export const thDate = (iso) => {
  const d = parseIso(iso);
  if (!d) return '-';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
};
export const thShort = thDate;
/** Read what a person typed as dd/mm/yyyy back into an ISO date (also takes yy, or a BE year like 2569). */
export const parseThDate = (text) => {
  const m = String(text || '').trim().match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{2}|\d{4})$/);
  if (!m) return null;
  const day = +m[1], month = +m[2];
  let year = +m[3];
  if (m[3].length === 2) {
    /* yy is CE: 26 → 2026; one that would land far in the future is last century (55 → 1955) */
    year += year + 2000 > new Date().getFullYear() + 20 ? 1900 : 2000;
  }
  if (year > 2400) year -= 543;
  const d = new Date(year, month - 1, day);
  if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return null;
  return toIso(d);
};
export const thLong = (iso) => {
  const d = parseIso(iso);
  if (!d) return '-';
  return `วัน${DAYS_TH[d.getDay()]}ที่ ${d.getDate()} ${MONTHS_TH[d.getMonth()]} ${d.getFullYear()}`;
};

// ---------- patient helpers ----------
export const categoryOf = (p) => p.patientCategory || (p.startDate === '-' ? 'pending' : 'started');
export const isActive = (p) => (p.status || 'กำลังติดตาม') === 'กำลังติดตาม';
export const geneOf = (drug) => (DRUGS[drug] || {}).gene || '';

/** Weeks scheduled for this drug and PGx result: the drug's setting on the admin page (drugs.js). */
export const scheduledWeeks = (pgx, drug) => drugWeeks(drug, pgx);

/** A week counts as recorded when it was explicitly saved, or (legacy data) carries a pharmacist or note. */
export const isRecorded = (w) => !!(w && (w.done || (w.pharm && w.pharm.trim()) || (w.note && w.note.trim())));

/**
 * State of each compartment in a patient's organizer.
 * skip   – protocol does not schedule this week (lid closed)
 * hold   – PGx still Waiting, follow-up not started
 * done   – call recorded
 * due    – due today
 * over   – past due, not recorded, case still active
 * missed – past due, not recorded, case closed
 * lost   – pharmacist marked this week "ติดตามไม่ได้"; every week after it becomes skip (afterLost)
 * later  – not due yet
 */
/**
 * Call date for one week. The protocol date comes from the start date; when the patient
 * did not pick up, the pharmacist can move just this week (`due`). Later weeks keep their
 * own protocol dates.
 */
export const plannedDate = (p, wk) => addDays(p.startDate, wk.day);
export const weekDate = (p, wk) => {
  const d = p[`${wk.id}Data`];
  return (d && d.due) || plannedDate(p, wk);
};

export function organizer(p, today = todayIso()) {
  const sched = scheduledWeeks(p.pgxResult, p.drug);
  let cut = false; // a scheduled week was marked lost: the follow-up stops there
  return WEEKS.map((wk) => {
    const data = p[`${wk.id}Data`] || null;
    const planned = plannedDate(p, wk);
    const date = weekDate(p, wk);
    const moved = !!(data && data.due && data.due !== planned);
    let state;
    if (cut) return { ...wk, date, planned, moved, data, state: 'skip', afterLost: true };
    if (!sched.includes(wk.id)) state = 'skip';
    else if (data && data.lost) { state = 'lost'; cut = true; }
    else if (isRecorded(data)) state = 'done';
    else if (p.pgxResult === 'Waiting') state = 'hold';
    else if (!date) state = 'later';
    else if (date === today) state = 'due';
    else if (date < today) state = isActive(p) ? 'over' : 'missed';
    else state = 'later';
    return { ...wk, date, planned, moved, data, state };
  });
}

export const emptyWeek = () => ({ channel: 'Telephone', channelOther: '', resp: 'patient', rel: '', adr: 'No ADR', pharm: '', note: '', callDate: '', done: false, lost: false, lostNote: '' });

/** Date the call actually happened; older records without one fall back to the scheduled date. */
export const callDateOf = (p, wk) => {
  const d = p[`${wk.id}Data`];
  return (d && d.callDate) || weekDate(p, wk);
};

export const blankPatient = () => ({
  id: uid(),
  patientCategory: 'started',
  hn: '', vn: '', name: '', dob: '', phone: '',
  drug: 'Allopurinol', regimen: '', startDate: '',
  orderingDoctor: '', orderDate: '',
  pgxResult: '', allergyCardIssued: false, posImedRecorded: false, labName: '', expectedResultDate: '',
  allergyCardDoctor: '', allergyCardNote: '', posImedDoctor: '', posImedNote: '',
  allergyCardBy: '', allergyCardAt: '', posImedBy: '', posImedAt: '',
  labResultDate: '', notifyStatus: 'ยังไม่ได้แจ้ง', notifyPharm: '', notifyDate: '',
  refusalType: 'PhysicianRefusal', docReason: '', keyOccurrence: 'Key Occurrence เรียบร้อยแล้ว',
  patReason: '', imedRecorded: 'บันทึกแล้ว', signedForm: 'เซ็นเรียบร้อย',
  w1Data: emptyWeek(), w2Data: emptyWeek(), w3Data: emptyWeek(), w4Data: emptyWeek(), w6Data: emptyWeek(), w9Data: emptyWeek(),
  adrSummary: 'No ADR', adrSummaryCustom: '', adrSummaryNote: '', status: 'กำลังติดตาม',
});

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

/** Worst ADR seen across recorded weeks, used to suggest the case summary. */
export function worstAdr(p) {
  const order = ADR_OUTCOMES.map((o) => o.value);
  let worst = 0;
  WEEKS.forEach((wk) => {
    const w = p[`${wk.id}Data`];
    if (isRecorded(w)) worst = Math.max(worst, order.indexOf(w.adr));
  });
  return order[Math.max(0, worst)];
}

// ---------- storage ----------
export function loadPatients() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (Array.isArray(raw)) return raw.map((p) => (p.id ? p : { ...p, id: uid() }));
  } catch { /* fall through */ }
  return null;
}
export function savePatients(list) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ }
}
export const lastPharmacist = () => { try { return localStorage.getItem(PHARM_KEY) || ''; } catch { return ''; } };
export const rememberPharmacist = (n) => { try { if (n) localStorage.setItem(PHARM_KEY, n); } catch { /* ignore */ } };

// ---------- sample data (synthetic) ----------
export function samplePatients() {
  const t = todayIso();
  const d = (n) => addDays(t, n);
  const wk = (o = {}) => ({ ...emptyWeek(), ...o });
  const base = blankPatient;
  return [
    {
      ...base(), hn: '69-11-004812', name: 'นายสมชาย ใจดี', dob: '1965-04-15', phone: '081-234-5678',
      drug: 'Allopurinol', regimen: '100 mg รับประทานครั้งละ 1 เม็ด วันละ 1 ครั้ง หลังอาหารเช้า',
      startDate: d(-7), orderingDoctor: 'นพ.ประเสริฐ ศรีวิไล', orderDate: d(-7), pgxResult: 'Unknown',
      refusalType: 'PhysicianRefusal', docReason: 'เคยใช้ยา Allopurinol มาก่อนและมีอาการปวดข้อเฉียบพลัน จำเป็นต้องเริ่มยาทันที',
      notifyStatus: 'N/A', notifyPharm: 'N/A', notifyDate: '-', labResultDate: '-',
      adrSummaryNote: 'ผู้ป่วยเข้าใจคำแนะนำในการสังเกตอาการแพ้ยารุนแรง (SCARs) เป็นอย่างดี',
    },
    {
      ...base(), hn: '69-11-005190', name: 'นางสาววิภาดา สุขสันต์', dob: '1980-08-22', phone: '089-876-5432',
      drug: 'Carbamazepine', regimen: '200 mg รับประทานครั้งละ 1 เม็ด วันละ 2 ครั้ง เช้า-เย็น',
      startDate: d(-14), orderingDoctor: 'พญ.กมลวรรณ จิตต์งาม', orderDate: d(-16), pgxResult: 'Negative',
      notifyStatus: 'N/A', notifyPharm: 'N/A', notifyDate: '-', labResultDate: '-',
      w1Data: wk({ adr: 'Side effects', pharm: 'ภญ.สายธาร รักษ์ยา', note: 'กินยาสม่ำเสมอ, ปกติ, ง่วงซึมเล็กน้อยช่วง 3 วันแรก ปัจจุบันดีขึ้น ไม่มีผื่น', done: true }),
      adrSummary: 'Side effects', adrSummaryNote: 'ง่วงซึมช่วงเริ่มยา ไม่พบผื่นแพ้ยา',
    },
    {
      ...base(), hn: '69-10-003377', name: 'นายบุญเลิศ ทองคำ', dob: '1952-11-03', phone: '082-111-2299',
      drug: 'Allopurinol', regimen: '100 mg วันละ 1 ครั้ง หลังอาหารเช้า',
      startDate: d(-23), orderingDoctor: 'นพ.ประเสริฐ ศรีวิไล', orderDate: d(-24), pgxResult: 'Unknown',
      refusalType: 'PatientRefusal', patReason: 'ไม่สะดวกเรื่องค่าใช้จ่าย', imedRecorded: 'บันทึกแล้ว', signedForm: 'เซ็นเรียบร้อย',
      notifyStatus: 'N/A', notifyPharm: 'N/A', notifyDate: '-', labResultDate: '-',
      w1Data: wk({ pharm: 'ภก.ธีรวัฒน์ ใจงาม', note: 'กินยาสม่ำเสมอ, ปกติ, ไม่มีผื่น ไม่มีไข้', done: true }),
      w2Data: wk({ resp: 'relative', rel: 'บุตรสาว', pharm: 'ภก.ธีรวัฒน์ ใจงาม', note: 'กินยาสม่ำเสมอ, ปกติ, ทานยาต่อเนื่องได้', done: true }),
    },
    {
      ...base(), hn: '69-09-001845', name: 'นางมาลี ศรีสุข', dob: '1970-02-14', phone: '090-345-6712',
      drug: 'Carbamazepine', regimen: '200 mg วันละ 2 ครั้ง',
      startDate: d(-63), orderingDoctor: 'พญ.กมลวรรณ จิตต์งาม', orderDate: d(-66), pgxResult: 'Unknown',
      refusalType: 'PhysicianRefusal', docReason: 'ผู้ป่วยชักบ่อย จำเป็นต้องเริ่มยาด่วน', keyOccurrence: 'ยังไม่ Key Occurrence',
      notifyStatus: 'N/A', notifyPharm: 'N/A', notifyDate: '-', labResultDate: '-',
      w1Data: wk({ pharm: 'ภญ.สายธาร รักษ์ยา', note: 'กินยาสม่ำเสมอ, ปกติ', done: true }),
      w2Data: wk({ adr: 'Allergy (minor)', pharm: 'ภญ.สายธาร รักษ์ยา', note: 'กินยาสม่ำเสมอ, ผื่น, ผื่นแดงคันบริเวณแขน ไม่มีแผลในปาก แนะนำพบแพทย์', done: true }),
      w3Data: wk({ channel: 'OPD', pharm: 'ภญ.สายธาร รักษ์ยา', note: 'ผื่นยุบลงหลังได้ยาแก้แพ้', done: true }),
      w4Data: wk({ pharm: 'ภก.ธีรวัฒน์ ใจงาม', note: 'กินยาสม่ำเสมอ, ปกติ, ไม่มีอาการผิดปกติ', done: true }),
      adrSummary: 'Allergy (minor)', adrSummaryNote: 'ผื่นแพ้ยาไม่รุนแรงในสัปดาห์ที่ 2 หายดี',
    },
    {
      /* followed every week (W1–W4, W9) with nothing abnormal: a closed, clean case */
      ...base(), hn: '69-09-002266', name: 'นางสุนีย์ แก้วประเสริฐ', dob: '1962-07-19', phone: '081-902-3345',
      drug: 'Allopurinol', regimen: '100 mg รับประทานครั้งละ 1 เม็ด วันละ 1 ครั้ง หลังอาหารเช้า',
      startDate: d(-65), orderingDoctor: 'นพ.ประเสริฐ ศรีวิไล', orderDate: d(-66), pgxResult: 'Unknown',
      refusalType: 'PatientRefusal', patReason: 'ไม่สมัครใจตรวจ', imedRecorded: 'บันทึกแล้ว', signedForm: 'เซ็นเรียบร้อย',
      notifyStatus: 'N/A', notifyPharm: 'N/A', notifyDate: '-', labResultDate: '-',
      w1Data: wk({ pharm: 'ภญ.สายธาร รักษ์ยา', callDate: d(-58), note: 'กินยาสม่ำเสมอ, ปกติ, ไม่มีผื่น ไม่มีไข้', done: true }),
      w2Data: wk({ pharm: 'ภญ.สายธาร รักษ์ยา', callDate: d(-51), note: 'กินยาสม่ำเสมอ, ปกติ, ไม่มีอาการผิดปกติ', done: true }),
      w3Data: wk({ pharm: 'ภก.ธีรวัฒน์ ใจงาม', callDate: d(-44), note: 'กินยาสม่ำเสมอ, ปกติ, ไม่มีอาการผิดปกติ', done: true }),
      w4Data: wk({ resp: 'relative', rel: 'สามี', pharm: 'ภก.ธีรวัฒน์ ใจงาม', callDate: d(-37), note: 'กินยาสม่ำเสมอ, ปกติ, ไม่มีอาการผิดปกติ', done: true }),
      w9Data: wk({ pharm: 'ภญ.สายธาร รักษ์ยา', callDate: d(-2), note: 'กินยาสม่ำเสมอ, ปกติ, ทานยาต่อเนื่องได้ ไม่มีอาการผิดปกติ', done: true }),
      adrSummary: 'No ADR', status: 'ปิดเคส', adrSummaryNote: 'ติดตามครบ 5 ครั้ง ไม่พบอาการไม่พึงประสงค์จากยา',
    },
    {
      ...base(), patientCategory: 'pending', hn: '69-11-006305', vn: '6912-0071', name: 'นายวิชัย มั่นคง', dob: '1958-01-10', phone: '086-555-1234',
      drug: 'Allopurinol', regimen: 'N/A', startDate: '-', orderingDoctor: 'นพ.ธนกร วงศ์สุวรรณ', orderDate: d(-2),
      pgxResult: 'Waiting', labResultDate: '', notifyStatus: 'ยังไม่ได้แจ้ง',
    },
    {
      ...base(), patientCategory: 'pending', hn: '69-11-006011', vn: '6911-1184', name: 'นางสาวปิยะนุช แสงทอง', dob: '1991-06-30', phone: '087-220-4411',
      drug: 'Carbamazepine', regimen: 'N/A', startDate: '-', orderingDoctor: 'นพ.ธนกร วงศ์สุวรรณ', orderDate: d(-9),
      pgxResult: 'Positive', labResultDate: d(-1), notifyStatus: 'ยังไม่ได้แจ้ง', allergyCardIssued: false,
    },
    {
      ...base(), patientCategory: 'pending', hn: '69-10-005522', vn: '6911-0957', name: 'นายอนุชา พรหมมา', dob: '1975-09-09', phone: '085-998-1200',
      drug: 'Allopurinol', regimen: 'N/A', startDate: '-', orderingDoctor: 'พญ.ศิริพร เกษมสุข', orderDate: d(-12),
      pgxResult: 'Negative', labResultDate: d(-4), notifyStatus: 'โทรแจ้งผลแล้ว', notifyPharm: 'ภญ.สายธาร รักษ์ยา', notifyDate: d(-3),
    },
    {
      ...base(), patientCategory: 'pending', hn: '69-11-006420', vn: '6912-0012', name: 'นายสุรชัย ศรีงาม', dob: '1969-03-21', phone: '084-771-2093',
      drug: 'Allopurinol', regimen: 'N/A', startDate: '-', orderingDoctor: 'พญ.ศิริพร เกษมสุข', orderDate: d(-8),
      pgxResult: 'Positive', labResultDate: d(-3), notifyStatus: 'โทรแจ้งผลแล้ว', notifyPharm: 'ภญ.สายธาร รักษ์ยา', notifyDate: d(-2),
      allergyCardIssued: true, posImedRecorded: true,
      allergyCardDoctor: 'พญ.ศิริพร เกษมสุข', allergyCardNote: 'ให้บัตรที่ห้องยา OPD',
      posImedDoctor: 'พญ.ศิริพร เกษมสุข', posImedNote: 'บันทึก HLA-B*58:01 positive',
      allergyCardBy: 'ภญ.สายธาร รักษ์ยา', allergyCardAt: d(-2), posImedBy: 'ภญ.สายธาร รักษ์ยา', posImedAt: d(-2),
    },
  ];
}
