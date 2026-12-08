import { useMemo, useState } from 'react';
import { PhoneCall } from 'lucide-react';
import { categoryOf, organizer, isActive, todayIso, geneOf } from '../lib/data.js';
import { MonthPicker, KpiTiles, KpiCard, DRUG_LIST, monthLabel } from './Dashboard.jsx';

const startMonth = (p) => (p.startDate && p.startDate !== '-' ? p.startDate.slice(0, 7) : '');

/**
 * Was this case followed up?
 * followed – at least one week has a recorded call (W1 missed but W2/W3/W4 called still counts)
 * not      – no recorded call, and the case was closed (e.g. "ติดตามไม่ได้" at W1) or a call is overdue
 * pending  – no recorded call yet and nothing overdue (W1 due today or still ahead, or gene result Waiting): left out
 */
export function followState(p, today = todayIso()) {
  const cells = organizer(p, today).filter((c) => c.state !== 'skip');
  if (cells.some((c) => c.state === 'done')) return 'followed';
  if (!isActive(p) || cells.some((c) => ['over', 'missed', 'lost'].includes(c.state))) return 'not';
  return 'pending';
}

const COLORS = { followed: 'var(--ok)', not: 'var(--over)' };

export default function FollowDashboard({ patients }) {
  const started = useMemo(() => patients.filter((p) => categoryOf(p) === 'started' && startMonth(p)), [patients]);
  const [ym, setYm] = useState(todayIso().slice(0, 7));
  const inMonth = started.filter((p) => startMonth(p) === ym);

  const tally = (list) => {
    const t = { followed: 0, not: 0, pending: 0 };
    list.forEach((p) => { t[followState(p)] += 1; });
    return { ...t, total: t.followed + t.not };
  };
  const all = tally(inMonth);
  const pct = all.total ? `${Math.round((all.followed / all.total) * 1000) / 10}%` : '–';

  return (
    <>
      <header className="page-head">
        <div>
          <h1>KPI การโทรติดตาม</h1>
          <p>ผู้ป่วยที่เริ่มยาแล้ว · ได้โทรติดตามอย่างน้อย 1 ครั้ง ÷ เคสทั้งหมด · นับตามวันที่เริ่มยา</p>
        </div>
        <MonthPicker items={started} monthOf={startMonth} value={ym} onChange={setYm} />
      </header>

      <div className="dash-grid">
        <section className="span-2">
          <KpiTiles tiles={[
            { label: `ได้โทรติดตาม · ${monthLabel(ym)}`, n: pct, sub: `${all.followed} จาก ${all.total} เคส` },
            { label: 'ได้โทรติดตาม', n: all.followed, color: COLORS.followed },
            { label: 'ไม่ได้ติดตาม', n: all.not, color: COLORS.not },
            { label: 'ยังไม่ถึงกำหนดโทร (ไม่นับ)', n: all.pending },
          ]} />
        </section>

        <section className="panel span-2">
          <div className="panel-head"><h2><PhoneCall size={16} aria-hidden /> ได้โทรติดตาม / เคสทั้งหมด · {monthLabel(ym)}</h2></div>
          <div className="panel-body">
            <div className="kpi-cards">
              {DRUG_LIST.map((d) => {
                const t = tally(inMonth.filter((p) => p.drug === d));
                return (
                  <KpiCard
                    key={d}
                    title={d}
                    sub={geneOf(d)}
                    n={t.followed}
                    d={t.total}
                    rows={[
                      { label: 'ได้โทรติดตาม', n: t.followed, color: COLORS.followed },
                      { label: 'ไม่ได้ติดตาม', n: t.not, color: COLORS.not },
                      { label: 'เคสทั้งหมด', n: t.total },
                    ]}
                    note={t.pending ? `ยังไม่ถึงกำหนดโทร ${t.pending} เคส (ไม่นับรวม)` : null}
                  />
                );
              })}
            </div>
            <p className="note-line" style={{ marginTop: 12 }}>
              นับว่า “ได้โทรติดตาม” เมื่อบันทึกผลการโทรได้อย่างน้อย 1 สัปดาห์ (W1 ไม่ได้โทร แต่ W2/W3/W4 โทรได้ ยังนับ) ·
              ปิดเคสตั้งแต่ W1 หรือ “ติดตามไม่ได้” ตั้งแต่ W1 ถือว่าไม่ได้ติดตาม ·
              เคสที่ W1 ยังไม่เลยกำหนด (รวมที่ครบกำหนดวันนี้) หรือยังรอผลยีน ไม่นับรวม
            </p>
          </div>
        </section>
      </div>
    </>
  );
}
