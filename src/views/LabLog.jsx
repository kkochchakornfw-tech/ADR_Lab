import { useEffect, useRef, useState } from 'react';
import { Pencil, Trash2, IdCard, Play, CheckCircle2, RotateCcw, CalendarDays, X } from 'lucide-react';
import { PgxBadge, Empty, DateInput } from '../components/ui.jsx';
import { categoryOf, isActive, thDate, geneOf, daysBetween, todayIso } from '../lib/data.js';
import { DRUG_LIST } from '../lib/drugs.js';

const hasDate = (v) => !!v && v !== '-';
/**
 * Work still to do on an open Trigger-tool case:
 * waiting for the result, a Negative/Unknown result not yet told to the patient,
 * or a Positive not yet recorded in IMED (Positive patients are not usually called).
 */
export function hasPendingWork(p) {
  if (!isActive(p)) return false;
  if (p.pgxResult === 'Waiting') return true;
  if (p.pgxResult === 'Positive') return !p.posImedRecorded;
  return !hasDate(p.notifyDate);
}

const REVIEW = { choose: 'O310 · ตรวจตัวยาและเลือกผลเอง', unread: 'มีผลใน iMed แล้ว ต้องอ่านและเลือกผลเอง' };

function NotifyState({ p }) {
  if (p.pgxResult !== 'Waiting' && p.pgxResult !== 'Positive' && isActive(p) && !hasDate(p.notifyDate)) {
    return <span className="badge over">ผลออกแล้ว ยังไม่แจ้งผล</span>;
  }
  if (p.pgxResult === 'Waiting') {
    const n = daysBetween(p.orderDate, todayIso());
    const late = p.expectedResultDate && p.expectedResultDate < todayIso() ? daysBetween(p.expectedResultDate, todayIso()) : 0;
    return (
      <>
        <span className="badge wait">รอผล{n != null ? ` · ${n} วัน` : ''}</span>
        {late > 0 && <span className="badge over">เลยวันคาดผลออก {late} วัน</span>}
      </>
    );
  }
  return null;
}

const DATE_FIELDS = [['orderDate', 'ส่งตรวจ'], ['labResultDate', 'ผลออก'], ['notifyDate', 'แจ้งผล']];
const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const shift = (iso, n) => { const d = new Date(`${iso}T00:00:00`); d.setDate(d.getDate() + n); return isoOf(d); };

/** Calendar-icon button that opens a small panel: which date, from–to, quick picks. */
function DateFilter({ value, onChange }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  const t = todayIso();
  const monthStart = `${t.slice(0, 7)}-01`;
  const quick = [
    ['วันนี้', t, t],
    ['เมื่อวาน', shift(t, -1), shift(t, -1)],
    ['7 วันล่าสุด', shift(t, -6), t],
    ['เดือนนี้', monthStart, t],
  ];
  const active = value.from || value.to;
  const fieldName = DATE_FIELDS.find(([k]) => k === value.field)[1];
  const label = !active ? 'ทุกวันที่'
    : value.from === value.to ? `${fieldName} ${thDate(value.from)}`
    : `${fieldName} ${value.from ? thDate(value.from) : '…'} – ${value.to ? thDate(value.to) : '…'}`;
  const set = (patch) => onChange({ ...value, ...patch });

  return (
    <div className="date-filter" ref={ref}>
      <button type="button" className={`btn btn-secondary df-btn${active ? ' on' : ''}`} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((o) => !o)} title="กรองตามวันที่">
        <CalendarDays size={16} aria-hidden /> <span>{label}</span>
      </button>
      {active && (
        <button type="button" className="icon-btn df-clear" onClick={() => onChange({ ...value, from: '', to: '' })} aria-label="ล้างตัวกรองวันที่" title="ล้างตัวกรองวันที่"><X size={16} /></button>
      )}
      {open && (
        <div className="df-pop" role="dialog" aria-label="กรองตามวันที่">
          <div className="df-row">
            <span className="filter-label">ตามวันที่</span>
            <div className="segmented" role="group" aria-label="กรองตามวันที่ใด">
              {DATE_FIELDS.map(([k, l]) => <button type="button" key={k} aria-pressed={value.field === k} onClick={() => set({ field: k })}>{l}</button>)}
            </div>
          </div>
          <div className="df-chips">
            {quick.map(([l, f, to]) => (
              <button type="button" key={l} className="chip-pick" aria-pressed={value.from === f && value.to === to} onClick={() => set({ from: f, to })}>{l}</button>
            ))}
          </div>
          <div className="df-range">
            <label><span className="filter-label">ตั้งแต่</span><DateInput value={value.from} max={value.to || undefined} onChange={(v) => set({ from: v })} /></label>
            <label><span className="filter-label">ถึง</span><DateInput value={value.to} min={value.from || undefined} onChange={(v) => set({ to: v })} /></label>
          </div>
          <div className="df-foot">
            <button type="button" className="btn btn-secondary" onClick={() => onChange({ ...value, from: '', to: '' })}>ล้าง</button>
            <button type="button" className="btn btn-primary" onClick={() => setOpen(false)}>เสร็จ</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function LabLog({ patients, sync, onEdit, onDelete, onStart, onClose, onReopen }) {
  const [view, setView] = useState('todo');
  const [drug, setDrug] = useState('all');
  /* opens on yesterday's gene tests; ✕ or “ล้าง” goes back to every date */
  const [range, setRange] = useState(() => { const y = shift(todayIso(), -1); return { field: 'orderDate', from: y, to: y }; });
  const pending = patients.filter((p) => categoryOf(p) === 'pending');
  /* a case stays open until someone presses "ปิดเคส" */
  const isOpen = isActive;
  const inRange = (p) => {
    if (!range.from && !range.to) return true;
    const d = p[range.field];
    if (!d || d === '-') return false;
    return (!range.from || d >= range.from) && (!range.to || d <= range.to);
  };
  const inView = pending.filter((p) => (drug === 'all' || p.drug === drug) && (view === 'all' ? true : view === 'todo' ? hasPendingWork(p) : view === 'open' ? isOpen(p) : !isOpen(p)));
  const rows = inView.filter(inRange);
  const hidden = inView.length - rows.length;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Trigger tool</h1>
          <p>ส่งตรวจยีนแล้ว แพทย์ยังไม่เริ่มยา · รายการค้างไว้จนกว่าจะกดปิดเคส · “รอดำเนินการ” = รอผล, ผลออกแล้วยังไม่แจ้งผล หรือ Positive ยังไม่บันทึก IMED</p>
          {sync && (sync.error
            ? <p className="his-warn" role="status">ดึงข้อมูลจาก iMed ไม่สำเร็จ ระบบจะลองใหม่เอง{sync.okAt ? ` · ข้อมูลล่าสุด ${thDate(sync.okAt.slice(0, 10))} ${sync.okAt.slice(11, 16)}` : ''}</p>
            : sync.okAt && <p className="small muted">ดึงจาก iMed ล่าสุด {thDate(sync.okAt.slice(0, 10))} {sync.okAt.slice(11, 16)}</p>)}
        </div>
      </header>

      <section className="panel">
        <div className="toolbar">
          <div className="segmented" role="group" aria-label="กรองตามตัวยา">
            {[['all', 'ทุกยา'], ...DRUG_LIST.map((n) => [n, n])].map(([v, l]) => (
              <button key={v} aria-pressed={drug === v} onClick={() => setDrug(v)}>{l}</button>
            ))}
          </div>
          <div className="segmented" role="group" aria-label="แสดงรายการ">
            {[['todo', 'รอดำเนินการ'], ['open', 'ยังไม่ปิดเคส'], ['done', 'ปิดเคสแล้ว'], ['all', 'ทั้งหมด']].map(([v, l]) => (
              <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{l}</button>
            ))}
          </div>
          <DateFilter value={range} onChange={setRange} />
          <span className="small muted" style={{ marginLeft: 'auto' }}>
            {rows.length} รายการ
            {hidden > 0 && (
              <> · <button type="button" className="link-btn" onClick={() => setRange((r) => ({ ...r, from: '', to: '' }))}>อีก {hidden} รายการอยู่นอกช่วงวันที่ · ดูทุกวันที่</button></>
            )}
          </span>
        </div>
        {rows.length === 0 ? (
          <Empty title={!pending.length ? 'ยังไม่มีรายการส่งตรวจยีน' : hidden > 0 ? 'ไม่มีรายการในวันที่เลือก' : view === 'todo' ? 'ไม่มีงานค้าง' : 'ไม่มีรายการในมุมมองนี้'}>
            {!pending.length ? 'เพิ่มผู้ป่วยแล้วเลือก “ส่งตรวจยีนแล้ว ยังไม่เริ่มยา”'
              : hidden > 0 ? <>มีอีก {hidden} รายการในวันอื่น · <button type="button" className="link-btn" onClick={() => setRange((r) => ({ ...r, from: '', to: '' }))}>ดูทุกวันที่</button></>
              : 'เลือกมุมมองหรือช่วงวันที่อื่นด้านบน'}
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>ผู้ป่วย</th>
                  <th>ยา / ยีน</th>
                  <th>แพทย์ผู้ส่งตรวจ</th>
                  <th>ส่งตรวจ</th>
                  <th>ผลยีน</th>
                  <th>ผลออก</th>
                  <th>สถานะ</th>
                  <th>วันที่แจ้งผล</th>
                  <th><span className="sr-only">จัดการ</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="pt-name">{p.name}</div>
                      <div className="pt-meta"><span>HN {p.hn}</span>{p.vn && <span>VN {p.vn}</span>}<span>{p.phone}</span></div>
                    </td>
                    <td><div className="drug-name">{p.drug}</div><div className="drug-gene">{geneOf(p.drug)}</div></td>
                    <td className="small">{p.orderingDoctor || '-'}</td>
                    <td className="tabular">{thDate(p.orderDate)}</td>
                    <td><PgxBadge value={p.pgxResult} /></td>
                    <td className="tabular">
                      {thDate(p.labResultDate)}
                      {p.pgxResult === 'Waiting' && p.expectedResultDate && <div className="small muted">คาด {thDate(p.expectedResultDate)}</div>}
                      {p.labName && <div className="small muted">{p.labName}</div>}
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, alignItems: 'flex-start' }}>
                        {!isOpen(p) && <span className="badge plain"><CheckCircle2 size={16} aria-hidden /> ปิดเคส{p.closedAt ? ` ${thDate(p.closedAt)}` : ''}</span>}
                        <NotifyState p={p} />
                        {isOpen(p) && p.pgxResult === 'Waiting' && sync?.review?.[p.id] && <button type="button" className="link-btn" onClick={() => onEdit(p)}>{REVIEW[sync.review[p.id]]}</button>}
                        {p.pgxResult === 'Positive' && (p.allergyCardIssued
                          ? <span className="badge plain"><IdCard size={16} aria-hidden /> ให้บัตรแพ้ยาแล้ว</span>
                          : <span className="badge over"><IdCard size={16} aria-hidden /> ยังไม่ได้ให้บัตรแพ้ยา</span>)}
                        {p.pgxResult === 'Positive' && (p.posImedRecorded
                          ? <span className="badge plain">บันทึก IMED แล้ว</span>
                          : <span className="badge over">ยังไม่บันทึก IMED</span>)}
                      </div>
                    </td>
                    <td className="tabular">{thDate(p.notifyDate)}</td>
                    <td>
                      <div className="row-actions">
                        {p.pgxResult !== 'Waiting' && p.pgxResult !== 'Positive' && (
                          <button className="icon-btn" onClick={() => onStart(p)} aria-label={`แพทย์เริ่มยาแล้ว: ย้าย ${p.name} ไปติดตาม ADR`} title="แพทย์เริ่มยาแล้ว → ติดตาม ADR"><Play size={16} /></button>
                        )}
                        <button className="icon-btn" onClick={() => onEdit(p)} aria-label={`แก้ไข ${p.name}`} title="แก้ไข"><Pencil size={16} /></button>
                        {isOpen(p)
                          ? <button className="icon-btn" onClick={() => onClose(p)} aria-label={`ปิดเคส ${p.name}`} title="ปิดเคส"><CheckCircle2 size={16} /></button>
                          : <button className="icon-btn" onClick={() => onReopen(p)} aria-label={`เปิดเคส ${p.name} อีกครั้ง`} title="เปิดเคสอีกครั้ง"><RotateCcw size={16} /></button>}
                        <button className="icon-btn danger" onClick={() => onDelete(p)} aria-label={`ลบ ${p.name}`} title="ลบ"><Trash2 size={16} /></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
