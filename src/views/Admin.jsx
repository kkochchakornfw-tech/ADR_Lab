import { useState } from 'react';
import { Plus, Search, X, Pencil, Power } from 'lucide-react';
import { Field, Empty, useToast } from '../components/ui.jsx';
import { WEEKS, isActive, loadPatients, samplePatients } from '../lib/data.js';
import { RESULTS, PRESETS } from '../lib/drugs.js';
import { useServer } from '../lib/api.js';
import { toDraft, fromDraft } from '../components/PatientSheet.jsx';
import { findItem, itemKind, guessFromName, isDemoHis } from '../lib/his.js';

const KIND_TH = { lab: 'Lab', drug: 'ยา', other: 'อื่น ๆ' };
const weekLabel = (ids) => WEEKS.filter((w) => ids.includes(w.id)).map((w) => w.label).join(', ');
const blank = () => ({
  name: '', gene: '', short: '', codes: [], active: true,
  weeks: { Negative: [...PRESETS[1].weeks], Unknown: [...PRESETS[0].weeks] },
});
const order = (ids) => WEEKS.map((w) => w.id).filter((id) => ids.includes(id));
const sameWeeks = (a = {}, b = {}) => RESULTS.every((r) => (a[r.key] || []).join() === (b[r.key] || []).join());

/* Older entries kept codes as plain strings in labCodes / drugCodes. */
const codesOf = (d) => d.codes || [
  ...(d.labCodes || []).map((c) => ({ code: c, kind: 'lab', name: '' })),
  ...(d.drugCodes || []).map((c) => ({ code: c, kind: 'drug', name: '' })),
];

function ScheduleText({ d }) {
  return RESULTS.map((r) => (
    <div key={r.key} className="sched-line"><span className="muted">{r.label}:</span> {weekLabel((d.weeks || {})[r.key] || []) || '—'}</div>
  ));
}

/** Search one item_code in HIS table `ite` and offer to attach it. */
function HisSearch({ taken, onAdd }) {
  const [code, setCode] = useState('');
  const [state, setState] = useState({ status: 'idle' }); // idle | loading | found | missing | error
  const search = async (e) => {
    e.preventDefault();
    if (!code.trim()) return;
    setState({ status: 'loading' });
    try {
      const row = await findItem(code);
      setState(row ? { status: 'found', row } : { status: 'missing', code: code.trim() });
    } catch (err) {
      setState({ status: 'error', message: err.message });
    }
  };
  const row = state.row;
  const owner = row && taken(row.item_code);
  return (
    <div className="his-search">
      <form className="his-search-row" onSubmit={search}>
        <input className="input tabular" value={code} onChange={(e) => setCode(e.target.value)} placeholder="รหัส item_code เช่น M572" aria-label="รหัส item_code" />
        <button className="btn btn-secondary" type="submit" disabled={state.status === 'loading'}>
          <Search size={16} aria-hidden /> {state.status === 'loading' ? 'กำลังค้นหา…' : 'ค้นหาใน HIS'}
        </button>
      </form>
      <div aria-live="polite">
        {state.status === 'missing' && <div className="callout over">ไม่พบรหัส {state.code} ในตาราง ite ตรวจสอบรหัสอีกครั้ง</div>}
        {state.status === 'error' && <div className="callout over">ค้นหาใน HIS ไม่สำเร็จ: {state.message}</div>}
        {state.status === 'found' && (
          <div className="his-result">
            <div className="his-result-main">
              <div className="his-result-title"><b className="tabular">{row.item_code}</b> · {row.common_name}</div>
              <div className="small muted">
                {KIND_TH[itemKind(row)]} · item_id {row.item_id}{row.modify_date ? ` · แก้ไขล่าสุดใน HIS ${row.modify_date}` : ''}
              </div>
              {String(row.active) !== '1' && <div className="his-warn">รหัสนี้ปิดใช้งานใน HIS แล้ว (active = 0) ตรวจสอบว่ายังใช้สั่งอยู่จริง</div>}
              {owner && <div className="his-warn">ผูกกับ {owner} อยู่แล้ว</div>}
            </div>
            <button type="button" className="btn btn-primary btn-sm" disabled={!!owner} onClick={() => { onAdd(row); setCode(''); setState({ status: 'idle' }); }}>
              <Plus size={16} aria-hidden /> เพิ่มรหัสนี้
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Editor({ initial, isNew, drugs, usedBy, onSave, onCancel }) {
  const [d, setD] = useState(() => ({ ...blank(), ...initial, codes: codesOf(initial || {}) }));
  const [tried, setTried] = useState(false);
  const [problem, setProblem] = useState('');
  const set = (k, v) => setD((s) => ({ ...s, [k]: v }));
  const locked = !isNew && usedBy.total > 0; // renaming would detach the patients already on this drug

  const taken = (code) => {
    if (d.codes.some((c) => c.code.toLowerCase() === code.toLowerCase())) return 'รายการนี้';
    const other = drugs.find((x) => x.name !== initial?.name && codesOf(x).some((c) => c.code.toLowerCase() === code.toLowerCase()));
    return other ? other.name : '';
  };
  const addCode = (row) => setD((s) => {
    const kind = itemKind(row);
    const g = kind === 'lab' ? guessFromName(row.common_name) : { drug: row.drug_generic_name || '', gene: '' };
    return {
      ...s,
      codes: [...s.codes, { code: row.item_code, kind, name: row.common_name }],
      name: s.name || (isNew ? g.drug : s.name),
      gene: s.gene || g.gene,
    };
  });

  const name = d.name.trim();
  const errors = {
    name: !name ? 'กรอกชื่อยา' : drugs.some((x) => x.name.toLowerCase() === name.toLowerCase() && x.name !== initial?.name) ? 'มีชื่อยานี้อยู่แล้ว' : '',
    gene: !d.gene.trim() ? 'กรอกชื่อยีน' : '',
    codes: !d.codes.length ? 'เพิ่มรหัสจาก HIS อย่างน้อย 1 รหัส' : '',
    weeks: RESULTS.some((r) => !(d.weeks[r.key] || []).length) ? 'เลือกอย่างน้อย 1 สัปดาห์ในทุกผลยีน' : '',
  };
  const err = (k) => (tried ? errors[k] : '');
  const save = async () => {
    setTried(true);
    if (Object.values(errors).some(Boolean)) return;
    const { labCodes, drugCodes, ...rest } = d;
    setProblem((await onSave({ ...rest, name, gene: d.gene.trim(), short: d.short.trim() || name.slice(0, 5) })) || '');
  };

  const scheduleChanged = !isNew && !sameWeeks(d.weeks, initial.weeks);
  const setWeeks = (key, ids) => set('weeks', { ...d.weeks, [key]: order(ids) });

  return (
    <section className="panel admin-editor" aria-labelledby="editor-title">
      <div className="panel-head"><h2 id="editor-title">{isNew ? 'เพิ่มยา / ยีน' : `แก้ไข ${initial.name}`}</h2></div>
      <div className="panel-body admin-editor-body">
        <div className="admin-step">
          <h3>1. รหัสจาก HIS</h3>
          <p className="small muted">ใส่ item_code ของรายการตรวจยีน (Lab) หรือของยา ระบบจะค้นในตาราง ite แล้วแสดงชื่อให้ตรวจก่อนเพิ่ม · ยาตัวเดียวใส่ได้หลายรหัส เช่น คนละความแรงหรือคนละ lab</p>
          <HisSearch taken={taken} onAdd={addCode} />
          {d.codes.length > 0 && (
            <ul className="code-list">
              {d.codes.map((c) => (
                <li key={c.code}>
                  <span className={`code-kind ${c.kind}`}>{KIND_TH[c.kind] || c.kind}</span>
                  <b className="tabular">{c.code}</b>
                  <span className="code-name">{c.name || '—'}</span>
                  <button type="button" className="icon-btn" aria-label={`เอารหัส ${c.code} ออก`} onClick={() => set('codes', d.codes.filter((x) => x.code !== c.code))}><X size={16} /></button>
                </li>
              ))}
            </ul>
          )}
          {err('codes') && <div className="field-err">{err('codes')}</div>}
        </div>

        <div className="admin-step">
          <h3>2. ชื่อยาและยีน</h3>
          <div className="grid-3">
            <Field label="ชื่อยา" required error={err('name')}>
              <input className="input" value={d.name} disabled={locked} onChange={(e) => set('name', e.target.value)} placeholder="เช่น Clopidogrel" aria-invalid={!!err('name')} />
            </Field>
            <Field label="ยีนที่ตรวจ" required error={err('gene')}>
              <input className="input" value={d.gene} onChange={(e) => set('gene', e.target.value)} placeholder="เช่น CYP2C19" aria-invalid={!!err('gene')} />
            </Field>
            <Field label="ชื่อย่อ (ใช้ในกราฟ)">
              <input className="input" value={d.short} onChange={(e) => set('short', e.target.value)} placeholder={name.slice(0, 5) || 'เช่น Clopi'} />
            </Field>
          </div>
          {locked && <p className="small muted" style={{ marginTop: 8 }}>เปลี่ยนชื่อยาไม่ได้ เพราะมีผู้ป่วยใช้ยานี้อยู่ {usedBy.total} ราย</p>}
        </div>

        <fieldset className="admin-step">
          <legend><h3>3. ตารางโทรติดตาม</h3></legend>
          <p className="small muted">เลือกสัปดาห์ที่ต้องโทรแยกตามผลตรวจยีน · กดชุดสำเร็จรูป หรือติ๊กเองทีละสัปดาห์ · ผล Waiting รอจนกว่าผลจะออก · ผล Positive ไม่ต้องโทรติดตาม</p>
          <div className="sched-table">
            {RESULTS.map((r) => {
              const cur = d.weeks[r.key] || [];
              return (
                <div key={r.key} className="sched-row" role="group" aria-label={`สัปดาห์ที่ต้องโทร ผล ${r.label}`}>
                  <div className="sched-head">
                    <b>{r.label}</b> <span className="small muted">{r.hint}</span>
                    <span className="sched-presets">
                      {PRESETS.map((pr) => (
                        <button key={pr.label} type="button" className="chip-pick" aria-pressed={cur.join() === pr.weeks.join()} onClick={() => setWeeks(r.key, pr.weeks)}>{pr.label}</button>
                      ))}
                    </span>
                  </div>
                  <div className="week-ticks">
                    {WEEKS.map((w) => (
                      <label key={w.id} className="opt">
                        <input type="checkbox" checked={cur.includes(w.id)} onChange={(e) => setWeeks(r.key, e.target.checked ? [...cur, w.id] : cur.filter((id) => id !== w.id))} />
                        {w.label} <span className="muted small">(Day {w.day})</span>
                      </label>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          {err('weeks') && <div className="field-err">{err('weeks')}</div>}
          {scheduleChanged && usedBy.active > 0 && (
            <div className="callout over" style={{ marginTop: 12 }}>ผู้ป่วย {initial.name} ที่กำลังติดตาม {usedBy.active} รายจะใช้ตารางใหม่ทันทีหลังบันทึก สัปดาห์ที่เพิ่มเข้ามาและเลยกำหนดแล้วจะขึ้นเป็น “เกินกำหนด”</div>
          )}
        </fieldset>

        <div className="admin-foot">
          {problem && <span className="small" role="alert" style={{ color: 'var(--over-ink)', marginRight: 'auto', alignSelf: 'center' }}>{problem}</span>}
          <button type="button" className="btn btn-secondary" onClick={onCancel}>ยกเลิก</button>
          <button type="button" className="btn btn-primary" onClick={save}>{isNew ? 'เพิ่มรายการ' : 'บันทึก'}</button>
        </div>
      </div>
    </section>
  );
}

/** Copy cases saved in this browser by the demo version into the database. Nothing is removed from the browser. */
function BrowserImport({ patients, drugs, onImport }) {
  const [local] = useState(() => {
    const samples = new Set(samplePatients().map((p) => p.hn));
    return (loadPatients() || []).filter((p) => !samples.has(p.hn));
  });
  const [state, setState] = useState({ busy: false, done: 0, errors: [] });
  const todo = local.filter((p) => !patients.some((x) => x.id === p.id));
  if (!todo.length && !state.done && !state.errors.length) return null;
  const missing = [...new Set(todo.map((p) => p.drug))].filter((n) => !drugs.some((d) => d.name === n));
  const run = async () => {
    const errors = [];
    let done = 0;
    setState({ busy: true, done, errors });
    for (const p of todo) {
      try { await onImport(fromDraft(toDraft(p))); done += 1; } catch (e) { errors.push(`HN ${p.hn || '-'} ${p.name || ''}: ${e.message}`); }
    }
    setState({ busy: false, done, errors });
  };
  return (
    <section className="callout plain" style={{ marginBottom: 16 }} aria-live="polite">
      {state.done > 0 && <p>นำเข้าแล้ว {state.done} เคส</p>}
      {todo.length > 0 && (
        <>
          <p>เบราว์เซอร์นี้มีเคสที่ยังไม่อยู่ในฐานข้อมูล {todo.length} เคส (ไม่นับข้อมูลตัวอย่าง): {todo.map((p) => p.name || p.hn).join(', ')}</p>
          {missing.length > 0 && <p>เพิ่มยาเหล่านี้ในหน้านี้ก่อน: {missing.join(', ')}</p>}
          <button className="btn btn-secondary btn-sm" style={{ marginTop: 8 }} disabled={state.busy} onClick={run}>{state.busy ? 'กำลังนำเข้า…' : `นำเข้า ${todo.length} เคส`}</button>
        </>
      )}
      {state.errors.map((e) => <p key={e} style={{ color: 'var(--over-ink)' }}>{e}</p>)}
    </section>
  );
}

/** Admin-only: the drugs/genes the app follows, their HIS item codes and call schedule. */
export default function Admin({ drugs, patients, onChange, onImport }) {
  const toast = useToast();
  const [editing, setEditing] = useState(null); // { initial?, isNew }
  const usage = (name) => {
    const l = patients.filter((p) => p.drug === name);
    return { total: l.length, active: l.filter(isActive).length };
  };

  const save = async (entry) => {
    const list = editing.isNew ? [...drugs, entry] : drugs.map((x) => (x.name === editing.initial.name ? entry : x));
    const problem = await onChange(list);
    if (problem) return problem;
    setEditing(null);
    toast(editing.isNew ? `เพิ่ม ${entry.name} แล้ว` : `บันทึก ${entry.name} แล้ว`);
    return undefined;
  };
  const toggle = async (d) => {
    const problem = await onChange(drugs.map((x) => (x.name === d.name ? { ...x, active: !x.active } : x)));
    if (problem) { toast(problem); return; }
    toast(d.active ? `ปิดใช้งาน ${d.name} แล้ว` : `เปิดใช้งาน ${d.name} แล้ว`, { label: 'เลิกทำ', run: async () => { const p = await onChange(drugs); if (p) toast(p); } });
  };

  return (
    <>
      <header className="page-head">
        <div>
          <h1>ตั้งค่ายาและยีน</h1>
          <p>สำหรับผู้ดูแลระบบ · เพิ่มยาหรือยีนด้วยรหัส item_code จาก HIS แล้วเลือกตารางโทรติดตาม</p>
        </div>
        {!editing && <button className="btn btn-primary" onClick={() => setEditing({ isNew: true })}><Plus size={16} aria-hidden /> เพิ่มยา / ยีน</button>}
      </header>

      {isDemoHis && (
        <div className="callout plain" style={{ marginBottom: 16 }}>
          โหมดสาธิต: ค้นจากข้อมูลตัวอย่างของตาราง ite (เช่น M513, M321, M572, O310) ยังไม่ได้เชื่อม HIS จริง{useServer ? '' : ' · การตั้งค่าเก็บในเบราว์เซอร์เครื่องนี้'}
        </div>
      )}

      {useServer && <BrowserImport patients={patients} drugs={drugs} onImport={onImport} />}

      {editing && (
        <Editor
          key={editing.initial?.name || 'new'}
          initial={editing.initial}
          isNew={editing.isNew}
          drugs={drugs}
          usedBy={editing.initial ? usage(editing.initial.name) : { total: 0, active: 0 }}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      )}

      <section className="panel">
        {drugs.length === 0 ? <Empty title="ยังไม่มีรายการยา">กด “เพิ่มยา / ยีน” เพื่อเริ่ม</Empty> : (
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>ยา</th>
                  <th>ยีน</th>
                  <th>รหัส HIS (item_code)</th>
                  <th>ตารางโทร</th>
                  <th>ผู้ป่วย</th>
                  <th>สถานะ</th>
                  <th><span className="sr-only">จัดการ</span></th>
                </tr>
              </thead>
              <tbody>
                {drugs.map((d) => {
                  const u = usage(d.name);
                  return (
                    <tr key={d.name} className={d.active ? '' : 'row-off'}>
                      <td><div className="drug-name">{d.name}</div><div className="drug-gene">{d.short}</div></td>
                      <td>{d.gene}</td>
                      <td>
                        {codesOf(d).map((c) => (
                          <div key={c.code} className="code-line" title={c.name}><span className={`code-kind ${c.kind}`}>{KIND_TH[c.kind] || c.kind}</span> <span className="tabular">{c.code}</span></div>
                        ))}
                      </td>
                      <td><ScheduleText d={d} /></td>
                      <td className="tabular">{u.active} กำลังติดตาม<div className="small muted">ทั้งหมด {u.total}</div></td>
                      <td>{d.active ? <span className="badge neg">ใช้งาน</span> : <span className="badge plain">ปิดใช้งาน</span>}</td>
                      <td className="col-actions">
                        <div className="row-actions">
                          <button className="icon-btn" aria-label={`แก้ไข ${d.name}`} title="แก้ไข" onClick={() => setEditing({ initial: d, isNew: false })}><Pencil size={16} /></button>
                          <button className="icon-btn" aria-label={d.active ? `ปิดใช้งาน ${d.name}` : `เปิดใช้งาน ${d.name}`} title={d.active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'} onClick={() => toggle(d)}><Power size={16} /></button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="small muted" style={{ marginTop: 12 }}>ยาที่ปิดใช้งานจะไม่อยู่ในตัวเลือกตอนเพิ่มผู้ป่วยและตัวกรอง แต่ประวัติผู้ป่วยเดิมยังอยู่ครบ · ไม่มีปุ่มลบ เพื่อไม่ให้ข้อมูลย้อนหลังและ KPI เสีย</p>
    </>
  );
}
