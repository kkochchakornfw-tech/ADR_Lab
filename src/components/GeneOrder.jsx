import { thDate } from '../lib/data.js';

/** Gene tests found in the chosen iMed visit. The form takes Positive or Negative from it; other reports are for the pharmacist to read. */
export default function GeneOrder({ genes, picked, onPick }) {
  if (!genes.length) return <div className="callout plain">visit นี้ไม่มีรายการตรวจยีนใน iMed</div>;
  return (
    <div className="gene-orders">
      {genes.length > 1 && !picked && <p className="note-line">visit นี้ตรวจยีน {genes.length} รายการ เลือกรายการของเคสนี้</p>}
      {genes.map((g) => (
        <article key={g.id} className="gene-order">
          <div className="gene-order-head">
            <b><span className="tabular">{g.code}</span> · {g.name}</b>
            {genes.length > 1 && (g.id === picked
              ? <span className="badge">ใช้กับเคสนี้</span>
              : <button type="button" className="btn btn-secondary btn-sm" onClick={() => onPick(g.id)}>เลือกรายการนี้</button>)}
          </div>
          <p className="note-line">
            ส่งตรวจ {g.orderDate ? thDate(g.orderDate) : '-'} โดย {g.doctor || '-'} · {g.resultDate ? `ผลออก ${thDate(g.resultDate)}` : 'ยังไม่มีผลใน iMed'}
          </p>
          {g.results.length > 0 && !g.result && <p className="his-warn">ระบบสรุปผลนี้ไม่ได้ อ่านแล้วเลือกผลตรวจยีนเอง</p>}
          {g.results.length > 0 && (
            <dl>{g.results.map((r, i) => <div key={i}><dt>{r.name}</dt><dd>{r.value}</dd></div>)}</dl>
          )}
        </article>
      ))}
    </div>
  );
}
