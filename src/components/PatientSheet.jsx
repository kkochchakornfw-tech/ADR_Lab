import { useEffect, useMemo, useRef, useState } from 'react';
import { X, Dna, User, ClipboardCheck, IdCard, CalendarClock, FileWarning } from 'lucide-react';
import { useDialog, Field, PhoneLink, DateInput } from './ui.jsx';
import { WeekCard } from './WeekForm.jsx';
import GeneOrder from './GeneOrder.jsx';
import { findPatient } from '../lib/his.js';
import {
  blankPatient, emptyWeek, categoryOf, scheduledWeeks, WEEKS, DRUGS, DRUG_LIST, STATUSES, statusLabel,
  todayIso, worstAdr, isRecorded, organizer, thDate,
  noteWithOldSummary, summaryText, SUMMARY_OUTCOMES,
} from '../lib/data.js';

const val = (v) => (v === '-' || v === 'N/A' ? '' : v || '');

export function toDraft(p) {
  const d = { ...blankPatient(), ...p };
  d.patientCategory = categoryOf(p);
  ['startDate', 'labResultDate', 'notifyDate', 'notifyPharm', 'orderDate', 'dob'].forEach((k) => { d[k] = val(d[k]); });
  d.adrSummaryNote = noteWithOldSummary(d);
  delete d.adrSummaryText;
  if (d.regimen === 'N/A' || (d.regimen || '').startsWith('N/A')) d.regimen = '';
  if (!d.notifyStatus || d.notifyStatus === 'N/A') d.notifyStatus = 'ยังไม่ได้แจ้ง';
  if (!d.refusalType || d.refusalType === 'N/A') d.refusalType = 'PhysicianRefusal';
  if (!d.keyOccurrence || d.keyOccurrence === 'N/A') d.keyOccurrence = 'Key Occurrence เรียบร้อยแล้ว';
  if (!d.imedRecorded || d.imedRecorded === 'N/A') d.imedRecorded = 'บันทึกแล้ว';
  if (!d.signedForm || d.signedForm === 'N/A') d.signedForm = 'เซ็นเรียบร้อย';
  WEEKS.forEach((w) => {
    const k = `${w.id}Data`;
    const legacy = p[w.id];
    d[k] = { ...emptyWeek(), ...(p[k] || (legacy ? { note: legacy } : {})) };
    d[k].done = isRecorded(d[k]);
  });
  return d;
}

/** Same stored shape as the original app, so data stays compatible. */
export function fromDraft(d) {
  const started = d.patientCategory === 'started';
  const pgx = d.pgxResult;
  const ref = pgx === 'Unknown' ? d.refusalType : 'N/A';
  return {
    ...d,
    regimen: started ? d.regimen : 'N/A',
    startDate: started ? d.startDate : '-',
    orderingDoctor: d.orderingDoctor || 'ไม่ระบุแพทย์',
    orderDate: d.orderDate || todayIso(),
    allergyCardIssued: pgx === 'Positive' ? !!d.allergyCardIssued : false,
    posImedRecorded: pgx === 'Positive' ? !!d.posImedRecorded : false,
    allergyCardDoctor: pgx === 'Positive' ? d.allergyCardDoctor || '' : '',
    allergyCardNote: pgx === 'Positive' ? d.allergyCardNote || '' : '',
    posImedDoctor: pgx === 'Positive' ? d.posImedDoctor || '' : '',
    posImedNote: pgx === 'Positive' ? d.posImedNote || '' : '',
    posImedBy: pgx === 'Positive' && d.posImedRecorded ? d.posImedBy || '' : '',
    posImedAt: pgx === 'Positive' && d.posImedRecorded ? d.posImedAt || '' : '',
    allergyCardBy: pgx === 'Positive' && d.allergyCardIssued ? d.allergyCardBy || '' : '',
    allergyCardAt: pgx === 'Positive' && d.allergyCardIssued ? d.allergyCardAt || '' : '',
    labName: started ? d.labName || '' : d.labName,
    expectedResultDate: pgx === 'Waiting' || !started ? d.expectedResultDate || '' : '',
    /* a case that came from the Trigger tool keeps its gene-test dates for the Action positive gene counts */
    labResultDate: started && !d.fromTrigger ? '-' : d.labResultDate,
    notifyStatus: started && !d.fromTrigger ? 'N/A' : d.notifyStatus,
    notifyPharm: started && !d.fromTrigger ? 'N/A' : d.notifyPharm,
    notifyDate: started && !d.fromTrigger ? '-' : d.notifyDate,
    refusalType: ref,
    docReason: ref === 'PhysicianRefusal' ? d.docReason : '',
    keyOccurrence: ref === 'PhysicianRefusal' ? d.keyOccurrence : 'N/A',
    patReason: ref === 'PatientRefusal' ? d.patReason : '',
    imedRecorded: ref === 'PatientRefusal' ? d.imedRecorded : 'N/A',
    signedForm: ref === 'PatientRefusal' ? d.signedForm : 'N/A',
  };
}

/** What an iMed gene order fills in. A started case keeps its own fields: there the doctor and date are those of the drug order. */
function geneFields(order, category) {
  if (!order) return {};
  const drug = Object.values(DRUGS).find((x) => (x.codes || []).some((c) => c.code === order.code))?.name;
  return {
    ...(order.result ? { pgxResult: order.result } : {}),
    ...(drug ? { drug } : {}), // O310 covers both drugs, so the choice stays with the pharmacist
    ...(category === 'pending' ? { orderingDoctor: order.doctor, orderDate: order.orderDate, labResultDate: order.resultDate } : {}),
  };
}

const visitLabel = (v) => [`${thDate(v.date)} ${v.time}`.trim(), `VN ${v.vn}`, v.an && `AN ${v.an}`, v.genes.length && `ตรวจยีน ${v.genes.map((g) => g.code).join(', ')}`].filter(Boolean).join(' · ');

export default function PatientSheet({ user, imed, open, patient, focusWeek, onClose, onSave }) {
  const ref = useDialog(open, onClose, { animatedClose: true });
  const [d, setD] = useState(() => toDraft(blankPatient()));
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const isEdit = !!patient;
  const [his, setHis] = useState({}); // iMed answer: { loading, error, visits, geneId }
  const filled = useRef({});          // values that came from iMed, so they leave with the visit or HN they belong to
  const lookup = useRef(0);           // only the latest search may answer

  useEffect(() => {
    if (!open) return;
    setD(toDraft(patient || blankPatient()));
    setTried(false);
    setSaveError('');
    lookup.current += 1;
    filled.current = {};
    setHis({});
    if (focusWeek) {
      const t = setTimeout(() => (document.getElementById(`form-${focusWeek}-card`) || followRef.current)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 260);
      return () => clearTimeout(t);
    }
  }, [open, patient, focusWeek]);
  const followRef = useRef(null);

  const set = (k, v) => setD((s) => ({ ...s, [k]: v }));

  /** Put iMed values in the form. A `keys` field iMed has no value for is emptied only if iMed filled it before. */
  const fill = (values, keys, extra = {}) => {
    const old = filled.current;
    const next = { ...old };
    keys.forEach((k) => { if (values[k]) next[k] = values[k]; else delete next[k]; });
    filled.current = next;
    setD((s) => {
      const out = { ...s, ...extra };
      keys.forEach((k) => { if (values[k]) out[k] = values[k]; else if (old[k] && s[k] === old[k]) out[k] = k === 'pgxResult' && s.patientCategory === 'pending' ? 'Waiting' : ''; });
      if (values.drug) out.drug = values.drug;
      return out;
    });
  };
  const PERSON = ['name', 'dob', 'phone'];
  const ORDER = ['orderingDoctor', 'orderDate', 'labResultDate', 'pgxResult'];

  const changeHn = (hn) => {
    lookup.current += 1;
    if (his.visits) fill({}, [...PERSON, ...ORDER], { hn, vn: '' }); // the visit belongs to the HN searched before
    else set('hn', hn);
    setHis({});
  };
  const searchHn = async () => {
    const hn = d.hn.trim();
    if (!hn || his.loading) return;
    const mine = ++lookup.current;
    setHis({ loading: true });
    try {
      const p = await findPatient(hn);
      if (mine !== lookup.current) return;
      const known = p.visits.find((v) => v.vn === d.vn);
      /* a phone number typed here may be newer than the one in iMed */
      fill({ name: p.name, dob: p.dob, phone: d.phone || p.phone }, PERSON, { hn: p.hn });
      setHis({ visits: p.visits, geneId: known?.genes.length === 1 ? known.genes[0].id : '' });
    } catch (e) {
      if (mine === lookup.current) setHis({ error: e.message });
    }
  };
  /* a case still waiting opens with its iMed report, to read a result the system could not */
  useEffect(() => {
    if (!open || !imed || !patient?.vn || patient.pgxResult !== 'Waiting') return;
    const mine = lookup.current;
    findPatient(patient.hn).then((p) => {
      if (mine !== lookup.current) return;
      const genes = p.visits.find((v) => v.vn === patient.vn)?.genes || [];
      setHis({ visits: p.visits, geneId: genes.length === 1 ? genes[0].id : '' });
    }).catch(() => { /* the form works without it */ });
  }, [open, imed, patient]);
  const visit = his.visits?.find((v) => v.vn === d.vn);
  const pickVisit = (vn) => {
    const genes = his.visits.find((v) => v.vn === vn)?.genes || [];
    const only = genes.length === 1 ? genes[0] : null;
    setHis((h) => ({ ...h, geneId: only?.id || '' }));
    fill(geneFields(only, d.patientCategory), ORDER, { vn });
  };
  const pickGene = (id) => {
    setHis((h) => ({ ...h, geneId: id }));
    fill(geneFields(visit.genes.find((g) => g.id === id), d.patientCategory), ORDER);
  };

  /* marking a week "ติดตามไม่ได้" closes the case; undoing it reopens a case closed that way */
  const setWeek = (id, v) => setD((s) => {
    const was = !!s[`${id}Data`]?.lost;
    const status = v.lost && !was ? 'ปิดเคส ติดตามไม่ได้'
      : !v.lost && was && s.status === 'ปิดเคส ติดตามไม่ได้' ? 'กำลังติดตาม' : s.status;
    return { ...s, [`${id}Data`]: v, status };
  });
  const setSummary = (adr) => set('adrSummary', adr);
  const started = d.patientCategory === 'started';
  const gene = DRUGS[d.drug]?.gene;
  const sched = scheduledWeeks(d.pgxResult, d.drug);
  const showFollow = started && d.pgxResult !== 'Waiting';

  const setCategory = (c) => {
    setD((s) => ({
      ...s,
      patientCategory: c,
      pgxResult: c === 'pending' ? 'Waiting' : (s.pgxResult === 'Waiting' ? '' : s.pgxResult),
    }));
    const order = visit?.genes.find((g) => g.id === his.geneId);
    if (order) fill(geneFields(order, c), ORDER);
  };

  const errors = useMemo(() => {
    const e = {};
    if (!d.hn.trim()) e.hn = 'กรอก HN';
    if (!(d.vn || '').trim()) e.vn = 'กรอก VN';
    if (!d.pgxResult) e.pgxResult = 'เลือกผลตรวจยีน';
    if (started && d.adrSummary === 'Other' && !(d.adrSummaryCustom || '').trim()) e.adrSummaryCustom = 'พิมพ์สรุปผลภาพรวม';
    if (started && !d.startDate) e.startDate = 'เลือกวันที่เริ่มยา';
    return e;
  }, [d, started]);

  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setTried(true);
    if (Object.keys(errors).length) {
      const first = e.currentTarget.querySelector('[aria-invalid="true"]');
      first?.focus();
      return;
    }
    /* the sheet stays open with everything typed when the save fails */
    setSaving(true);
    setSaveError('');
    const problem = await onSave(fromDraft(d));
    setSaving(false);
    if (problem) setSaveError(problem);
  };

  const err = (k) => (tried ? errors[k] : undefined);
  /** Who ticked an action: kept from the saved record when it was already done, otherwise the logged-in account. Not editable. */
  const stampOf = (k, by, at, isOn = Boolean) => (patient && isOn(patient[k]) && val(patient[by])
    ? { [by]: patient[by], [at]: val(patient[at]) || todayIso() }
    : { [by]: user?.name || '', [at]: todayIso() });
  const posActs = [d.posImedRecorded, d.allergyCardIssued];
  const posDone = posActs.filter(Boolean).length;
  const worst = worstAdr(d);

  return (
    <dialog ref={ref} className="sheet" aria-labelledby="sheet-title">
      <form onSubmit={submit} noValidate style={{ display: 'contents' }}>
        <div className="sheet-head">
          <h2 id="sheet-title">{isEdit ? `แก้ไขข้อมูล · ${patient.name}` : 'เพิ่มผู้ป่วยใหม่'}</h2>
          <button type="button" className="icon-btn x" onClick={onClose} aria-label="ปิด"><X size={16} /></button>
        </div>

        <div className="sheet-body">
          <div className="choice-cards" role="radiogroup" aria-label="ประเภทเคส">
            <label className="choice">
              <input type="radio" name="cat" checked={started} onChange={() => setCategory('started')} />
              <span><b>เริ่มยาแล้ว</b><small>ติดตาม ADR รายสัปดาห์ตามผลยีน</small></span>
            </label>
            <label className="choice">
              <input type="radio" name="cat" checked={!started} onChange={() => setCategory('pending')} />
              <span><b>ส่งตรวจยีนแล้ว ยังไม่เริ่มยา</b><small>ติดตามผลแล็บและโทรแจ้งผล</small></span>
            </label>
          </div>

          <section className="fs">
            <h3><User size={16} aria-hidden /> ข้อมูลผู้ป่วยและยา</h3>
            <div className="grid-3">
              <Field label="HN" required error={err('hn')}>
                <span className="hn-row">
                  <input
                    className="input tabular" value={d.hn} placeholder="67-13-027371" aria-invalid={!!err('hn')}
                    onChange={(e) => changeHn(e.target.value)}
                    onKeyDown={(e) => { if (imed && e.key === 'Enter') { e.preventDefault(); searchHn(); } }}
                  />
                  {imed && <button type="button" className="btn btn-secondary" onClick={searchHn} disabled={!d.hn.trim() || his.loading}>{his.loading ? 'กำลังค้น…' : 'ค้นหา'}</button>}
                </span>
              </Field>
              <Field label="VN" required error={err('vn')} className={his.visits?.length ? 'span-2' : ''}>
                {/* HN is the person; VN pins the visit, so a gene test repeated another year is not mixed up */}
                {his.visits?.length ? (
                  <select className="select tabular" value={d.vn || ''} onChange={(e) => pickVisit(e.target.value)} aria-invalid={!!err('vn')}>
                    <option value="" disabled>— เลือก visit ({his.visits.length}) —</option>
                    {d.vn && !visit && <option value={d.vn}>VN {d.vn} (ไม่พบใน iMed)</option>}
                    {his.visits.map((v) => <option key={v.vn} value={v.vn}>{visitLabel(v)}</option>)}
                  </select>
                ) : (
                  <input className="input tabular" value={d.vn || ''} onChange={(e) => set('vn', e.target.value)} placeholder={imed ? 'ค้นหา HN เพื่อเลือก visit' : 'เลข visit ที่ส่งตรวจยีน'} aria-invalid={!!err('vn')} />
                )}
              </Field>
              <Field label="ชื่อ-นามสกุล">
                <input className="input" value={d.name} onChange={(e) => set('name', e.target.value)} />
              </Field>
              <Field label="วันเดือนปีเกิด">
                <DateInput className="input" value={d.dob} onChange={(v) => set('dob', v)} />
              </Field>
              <Field label="เบอร์โทรศัพท์">
                <input className="input tabular" inputMode="tel" value={d.phone} onChange={(e) => set('phone', e.target.value)} placeholder="08x-xxx-xxxx" />
              </Field>
              <Field label="ตัวยา">
                <select className="select" value={d.drug} onChange={(e) => set('drug', e.target.value)}>
                  {[...new Set([...DRUG_LIST, d.drug])].filter(Boolean).map((k) => <option key={k} value={k}>{k}{DRUGS[k] ? ` (${DRUGS[k].gene})` : ''}</option>)}
                </select>
              </Field>
              {started ? (
                <Field label="วันที่เริ่มทานยา" required error={err('startDate')}>
                  <DateInput className="input" value={d.startDate} onChange={(v) => set('startDate', v)} aria-invalid={!!err('startDate')} />
                </Field>
              ) : (
                <Field label="วันที่เริ่มทานยา">
                  <input className="input" disabled value="ยังไม่เริ่มยา" />
                </Field>
              )}
              {started && (
                <Field label="ขนาดและวิธีใช้" className="span-3">
                  <input className="input" value={d.regimen} onChange={(e) => set('regimen', e.target.value)} placeholder="เช่น 100 mg วันละ 1 ครั้ง หลังอาหารเช้า" />
                </Field>
              )}
            </div>
            <div aria-live="polite">
              {his.error && <div className="callout over his-block">{his.error}</div>}
              {his.visits?.length === 0 && <div className="callout plain his-block">ไม่พบ visit ของผู้ป่วยรายนี้ใน iMed กรอก VN เองได้</div>}
            </div>
          </section>

          <section className="fs">
            <h3><Dna size={16} aria-hidden /> การตรวจยีน {gene}</h3>
            {visit && <div style={{ marginBottom: 16 }}><GeneOrder genes={visit.genes} picked={his.geneId} onPick={pickGene} /></div>}
            <div className="grid-3">
              <Field label={started ? 'แพทย์ผู้สั่งใช้ยา' : 'แพทย์ผู้ส่งตรวจ'}>
                <input className="input" value={d.orderingDoctor === 'ไม่ระบุแพทย์' ? '' : d.orderingDoctor} onChange={(e) => set('orderingDoctor', e.target.value)} placeholder="เช่น นพ.สมชาย รักดี" />
              </Field>
              <Field label={started ? 'วันที่แพทย์สั่งยา' : 'วันที่ส่งตรวจ'}>
                <DateInput className="input" value={d.orderDate} onChange={(v) => set('orderDate', v)} />
              </Field>
              <Field label="ผลตรวจยีน" required error={err('pgxResult')}>
                <select className="select" value={d.pgxResult} onChange={(e) => set('pgxResult', e.target.value)} aria-invalid={!!err('pgxResult')}>
                  <option value="" disabled>— เลือกผลตรวจยีน —</option>
                  <option value="Negative">Negative — ตรวจแล้ว ไม่พบยีนเสี่ยง</option>
                  <option value="Unknown">Unknown — ไม่ได้ตรวจยีน</option>
                  <option value="Waiting">Waiting — รอผลตรวจ</option>
                  <option value="Positive">Positive — พบยีนแพ้ยา</option>
                </select>
              </Field>
            </div>
            {started && (
              <p className="note-line" style={{ marginTop: 12 }}>
                {d.pgxResult === 'Waiting' ? 'ยังไม่เริ่มบันทึกการติดตามจนกว่าผลยีนจะออก'
                  : d.pgxResult === 'Positive' ? 'ผล Positive ไม่ต้องโทรติดตาม ADR'
                  : `ตารางติดตาม ${d.drug}: ${WEEKS.filter((w) => sched.includes(w.id)).map((w) => `${w.label} (Day ${w.day})`).join(', ')}`}
              </p>
            )}

            {!started && (
              <div className="grid-4" style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
                <Field label="วันที่ผลตรวจออก">
                  <DateInput className="input" value={d.labResultDate} onChange={(v) => set('labResultDate', v)} />
                </Field>
                <Field label="วันที่แจ้งผล">
                  {/* a notify date means the patient has been told; the signed-in pharmacist is recorded behind the scenes */}
                  <DateInput className="input" value={d.notifyDate} onChange={(v) => setD((s) => ({
                    ...s,
                    notifyDate: v,
                    notifyStatus: v ? 'โทรแจ้งผลแล้ว' : 'ยังไม่ได้แจ้ง',
                    notifyPharm: v ? (s.notifyStatus === 'โทรแจ้งผลแล้ว' && s.notifyPharm) || user?.name || '' : '',
                  }))} />
                </Field>
              </div>
            )}
          </section>

          {d.pgxResult === 'Positive' && (
            <section className="fs danger">
              <h3 style={{ color: 'var(--over-ink)' }}>
                <IdCard size={16} aria-hidden /> Action กรณี Positive · พบยีนแพ้ยา {gene}
                <span className="pos-act-count">{posDone}/{posActs.length}</span>
              </h3>
              <div className="pos-acts">
                {[
                  { k: 'posImedRecorded', by: 'posImedBy', at: 'posImedAt', note: 'posImedNote', icon: ClipboardCheck, label: 'ลงบันทึกใน IMED + ออกบัตรแพ้ยา', ph: 'เช่น บันทึก HLA-B positive ในประวัติแพ้ยา' },
                  { k: 'allergyCardIssued', by: 'allergyCardBy', at: 'allergyCardAt', note: 'allergyCardNote', icon: IdCard, label: 'ให้บัตรแพ้ยา', ph: 'เช่น ให้บัตรที่ห้องยา OPD' },
                ].map(({ k, by, at, note, icon: Icon, label, ph }) => (
                  <div key={k} className={`pos-act${d[k] ? ' on' : ''}`}>
                    <label>
                      <input
                        type="checkbox"
                        checked={!!d[k]}
                        onChange={(e) => {
                          const on = e.target.checked;
                          setD((s) => ({
                            ...s,
                            [k]: on,
                            ...(on ? stampOf(k, by, at) : { [by]: '', [at]: '' }),
                          }));
                        }}
                      />
                      <Icon size={16} aria-hidden />
                      <span className="pos-act-l">
                        {label}
                        {d[k] && d[at] && <small>{thDate(d[at])}</small>}
                      </span>
                    </label>
                    <input className="input" readOnly aria-label={`ผู้บันทึก · ${label}`} value={d[k] ? d[by] || '' : ''} placeholder="ใส่ชื่ออัตโนมัติเมื่อติ้ก" title="บันทึกตามบัญชีที่ล็อกอิน แก้ไขไม่ได้" />
                    <input className="input" aria-label={`โน้ต · ${label}`} value={d[note] || ''} onChange={(e) => set(note, e.target.value)} placeholder={ph} />
                  </div>
                ))}
              </div>
              {!started && (
                <p className="note-line" style={{ marginTop: 8 }}>
                  KPI นับเมื่อบันทึก IMED แล้ว
                </p>
              )}
            </section>
          )}

          {d.pgxResult === 'Unknown' && (
            <section className="fs">
              <h3><FileWarning size={16} aria-hidden /> สาเหตุที่ไม่ได้ตรวจยีน</h3>
              <div className="radio-row" role="radiogroup" aria-label="สาเหตุที่ไม่ได้ตรวจยีน" style={{ marginBottom: 12 }}>
                <label className="radio-pill"><input type="radio" name="ref" checked={d.refusalType === 'PhysicianRefusal'} onChange={() => set('refusalType', 'PhysicianRefusal')} />แพทย์ปฏิเสธการตรวจยีน</label>
                <label className="radio-pill"><input type="radio" name="ref" checked={d.refusalType === 'PatientRefusal'} onChange={() => set('refusalType', 'PatientRefusal')} />ผู้ป่วยปฏิเสธการตรวจยีน</label>
              </div>
              {d.refusalType === 'PhysicianRefusal' ? (
                <div className="grid-2">
                  <Field label="เหตุผลประกอบของแพทย์">
                    <input className="input" value={d.docReason} onChange={(e) => set('docReason', e.target.value)} placeholder="เช่น จำเป็นต้องเริ่มยาด่วน / เคยใช้ยาแล้ว" />
                  </Field>
                  <Field label="Key Occurrence + Note ใน IMED">
                    <select className="select" value={d.keyOccurrence} onChange={(e) => set('keyOccurrence', e.target.value)}>
                      <option value="Key Occurrence เรียบร้อยแล้ว">เรียบร้อยแล้ว</option>
                      <option value="ยังไม่ Key Occurrence">ยังไม่ทำ</option>
                    </select>
                  </Field>
                </div>
              ) : (
                <div className="grid-3">
                  <Field label="เหตุผลของผู้ป่วย">
                    <input className="input" value={d.patReason} onChange={(e) => set('patReason', e.target.value)} placeholder="เช่น ไม่สมัครใจตรวจ / ค่าใช้จ่าย" />
                  </Field>
                  <Field label="Key Occurrence + Note ใน IMED">
                    <select className="select" value={d.imedRecorded} onChange={(e) => set('imedRecorded', e.target.value)}>
                      <option value="บันทึกแล้ว">เรียบร้อยแล้ว</option>
                      <option value="ยังไม่ได้บันทึก">ยังไม่ทำ</option>
                    </select>
                  </Field>
                  <Field label="หนังสือแสดงเจตจำนง">
                    <select className="select" value={d.signedForm} onChange={(e) => set('signedForm', e.target.value)}>
                      <option value="เซ็นเรียบร้อย">ผู้ป่วยลงชื่อในหนังสือแล้ว</option>
                      <option value="ยังไม่ได้เซ็น">ยังไม่ได้ลงชื่อ</option>
                    </select>
                  </Field>
                </div>
              )}
            </section>
          )}

          {showFollow && d.pgxResult !== 'Positive' && (
            <section className="fs" ref={followRef} style={{ scrollMarginTop: 8 }}>
              <div className="wk-section-head">
                <h3><CalendarClock size={16} aria-hidden /> บันทึกผลการติดตามรายสัปดาห์</h3>
                <span className="wk-plan">แผนติดตาม {d.pgxResult}: {sched.map((w) => w.toUpperCase()).join(', ')}</span>
                {d.phone && <PhoneLink phone={d.phone} />}
              </div>
              {!d.startDate ? (
                <div className="callout plain">เลือกวันที่เริ่มทานยาก่อน ระบบจะคำนวณวันโทรติดตามให้</div>
              ) : (
                <div className="wk-list">
                  {organizer(d).filter((c) => c.state !== 'skip').map((c, i, all) => (
                    <WeekCard
                      canLose={!all.slice(i + 1).some((n) => n.state === 'done')}
                      key={c.id}
                      wk={c}
                      cell={c}
                      idPrefix={`form-${c.id}`}
                      value={d[`${c.id}Data`]}
                      onChange={(v) => setWeek(c.id, v)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}

          {showFollow && (
            <section className="fs">
              <h3><ClipboardCheck size={16} aria-hidden /> สรุปผลและสถานะเคส</h3>
              <div className="grid-2">
                <Field label="สรุปผลภาพรวม">
                  <select className="select" value={d.adrSummary} onChange={(e) => setSummary(e.target.value)}>
                    {SUMMARY_OUTCOMES.map((o) => <option key={o.value} value={o.value}>{o.label || o.value}{o.label === o.th ? '' : ` — ${o.th}`}</option>)}
                  </select>
                </Field>
                <Field label="สถานะเคส">
                  <select className="select" value={d.status} onChange={(e) => set('status', e.target.value)}>
                    {/* an open case keeps the stored value กำลังติดตาม, but the word is not shown: pick a status only to close */}
                    {STATUSES.map((s) => <option key={s} value={s}>{s === 'กำลังติดตาม' ? '— ยังไม่ปิดเคส —' : statusLabel(s)}</option>)}
                  </select>
                </Field>
              </div>
              {worst !== d.adrSummary && worst !== 'No ADR' && (
                <p className="note-line" style={{ marginTop: 8 }}>
                  ผลติดตามรายสัปดาห์พบ {worst}{' '}
                  <button type="button" className="btn btn-quiet btn-sm" onClick={() => setSummary(worst)}>ใช้เป็นสรุปผล</button>
                </p>
              )}
              {d.adrSummary === 'Other' ? (
                <Field label="สรุปผลภาพรวม (พิมพ์เอง)" required error={err('adrSummaryCustom')} className="summary-custom">
                  <input className="input" value={d.adrSummaryCustom || ''} onChange={(e) => set('adrSummaryCustom', e.target.value)} placeholder="ข้อความที่จะพิมพ์ในรายงาน" aria-invalid={!!err('adrSummaryCustom')} />
                </Field>
              ) : (
                <p className="note-line" style={{ margin: '12px 0 16px' }}>ข้อความในรายงาน: {summaryText(d)}</p>
              )}
              <Field label="บันทึกสรุปภาพรวม (Note ในรายงาน)">
                <textarea className="textarea" rows={3} value={d.adrSummaryNote} onChange={(e) => set('adrSummaryNote', e.target.value)} placeholder="อาการหรือรายละเอียดเพิ่มเติม พิมพ์ได้อิสระ" />
              </Field>
            </section>
          )}
        </div>

        <div className="sheet-foot">
          {tried && Object.keys(errors).length > 0 && (
            <span className="small" style={{ color: 'var(--over-ink)', marginRight: 'auto', alignSelf: 'center' }}>
              กรอกช่องที่มีเครื่องหมาย * ให้ครบ ({Object.keys(errors).length} ช่อง)
            </span>
          )}
          {saveError && <span className="small" role="alert" style={{ color: 'var(--over-ink)', marginRight: 'auto', alignSelf: 'center' }}>{saveError}</span>}
          <button type="button" className="btn btn-secondary" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'กำลังบันทึก…' : isEdit ? 'บันทึกการแก้ไข' : 'เพิ่มผู้ป่วย'}</button>
        </div>
      </form>
    </dialog>
  );
}
