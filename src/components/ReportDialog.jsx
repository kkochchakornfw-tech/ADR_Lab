import { Printer, X } from 'lucide-react';
import { useDialog } from './ui.jsx';
import { organizer, weeksInUse, reportLines, channelTh, thDate, geneOf, summaryText, noteWithOldSummary } from '../lib/data.js';

function pgxText(p) {
  if (p.pgxResult !== 'Unknown') return p.pgxResult;
  if (p.refusalType === 'PhysicianRefusal') return `Unknown (แพทย์ปฏิเสธการตรวจยีน${p.docReason ? ' – เหตุผล: ' + p.docReason : ''})`;
  if (p.refusalType === 'PatientRefusal') return `Unknown (ผู้ป่วยปฏิเสธการตรวจยีน${p.patReason ? ' – เหตุผล: ' + p.patReason : ''})`;
  return 'Unknown (ไม่ระบุสาเหตุ)';
}

export default function ReportDialog({ patient: p, onClose }) {
  const ref = useDialog(!!p, onClose);
  const inUse = new Set(weeksInUse(p ? [p] : []).map((w) => w.id));

  const print = () => {
    document.body.classList.add('printing-report');
    const done = () => { document.body.classList.remove('printing-report'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    window.print();
  };

  return (
    <dialog ref={ref} className="report" aria-labelledby="report-title">
      {p && (
        <>
          <div className="report-scroll">
            <article className="report-doc">
              <header className="rd-head">
                <h1 id="report-title">แบบรายงานผลการติดตามและเฝ้าระวังการใช้ยา {p.drug}</h1>
                <div className="org">โรงพยาบาลกรุงเทพสิริโรจน์ แผนกเภสัชกรรม</div>
              </header>

              <div className="rd-info">
                <div className="rd-col">
                  <div><b>HN:</b> {p.hn || '-'}</div>
                  <div><b>ชื่อ-นามสกุล:</b> {p.name || '-'}</div>
                  <div><b>วันเดือนปีเกิด:</b> {thDate(p.dob)}</div>
                  <div><b>เบอร์โทร:</b> {p.phone || '-'}</div>
                </div>
                <div className="rd-col">
                  <div><b>ตัวยา:</b> {p.drug}</div>
                  <div><b>วันที่เริ่มใช้ยา:</b> {thDate(p.startDate)}</div>
                  <div><b>ผลตรวจลักษณะสารพันธุกรรม ชนิด {geneOf(p.drug)}:</b><div className="rd-val">{pgxText(p)}</div></div>
                  <div><b>แพทย์ผู้สั่งใช้ยา:</b> {p.orderingDoctor || '-'}</div>
                </div>
              </div>

              <h2>รายละเอียดการติดตามรายสัปดาห์</h2>
              <table className="rd-table">
                <thead>
                  <tr>
                    <th style={{ width: '9%' }}>สัปดาห์ที่</th>
                    <th style={{ width: '14%' }}>วันที่โทรติดตาม</th>
                    <th style={{ width: '13%' }}>ช่องทางติดตาม</th>
                    <th style={{ width: '13%' }}>ผู้ให้ข้อมูล</th>
                    <th>ผลการติดตาม (อาการไม่พึงประสงค์จากยา)</th>
                    <th style={{ width: '15%' }}>เภสัชกรที่โทรติดตาม</th>
                  </tr>
                </thead>
                <tbody>
                  {/* every week in use by any drug, as on the paper form, stopping at a week marked "ติดตามไม่ได้" */}
                  {organizer(p).filter((c) => !c.afterLost && inUse.has(c.id)).map((c) => {
                    const w = c.data;
                    const wk = <td className="rd-wk">{c.label.slice(1)}</td>;
                    if (c.state !== 'done') {
                      const text = c.state === 'lost' ? `ติดตามไม่ได้${w?.lostNote ? ` : ${w.lostNote}` : ''}`
                        : c.state === 'skip' ? 'ไม่อยู่ในแผนติดตาม'
                        : c.state === 'later' ? `ยังไม่ถึงกำหนดติดตาม (รอโทรวันที่ ${thDate(c.date)})`
                        : c.state === 'hold' ? 'รอผลตรวจยีน' : 'ยังไม่ได้บันทึกผลการติดตาม';
                      return (
                        <tr key={c.id}>
                          {wk}
                          <td>{c.state === 'skip' ? '' : thDate(c.date)}</td>
                          <td colSpan={4} className="rd-muted">{text}</td>
                        </tr>
                      );
                    }
                    return (
                      <tr key={c.id}>
                        {wk}
                        <td>{thDate(w.callDate || c.date)}</td>
                        <td>{channelTh(w)}</td>
                        <td>{w.resp === 'relative' ? `ญาติ (${w.rel || '-'})` : 'ผู้ป่วย'}</td>
                        <td>
                          <ul className="rd-list">
                            {reportLines(w).map((line, i) => <li key={i}>{line}</li>)}
                          </ul>
                        </td>
                        <td>{w.pharm || '-'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              <div className="rd-summary">
                <div><b>สรุปผลภาพรวม/สถานะจากการติดตามผู้ป่วย :</b> {summaryText(p) || '-'}</div>
                <div className="rd-note"><b>Note (อาการ/รายละเอียด):</b> {noteWithOldSummary(p) || '-'}</div>
              </div>
            </article>
          </div>
          <div className="report-acts">
            <button className="btn btn-secondary" onClick={onClose}><X size={16} aria-hidden /> ปิด</button>
            <button className="btn btn-primary" onClick={print}><Printer size={16} aria-hidden /> พิมพ์ / บันทึกเป็น PDF</button>
          </div>
        </>
      )}
    </dialog>
  );
}
