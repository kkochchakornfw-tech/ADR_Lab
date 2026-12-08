import { organizer, categoryOf, isActive, todayIso, addDays, thLong } from '../lib/data.js';

export function todayQueues(patients, today = todayIso()) {
  const due = [], over = [], soon = [], lab = [], card = [], waiting = [];
  patients.forEach((p) => {
    if (categoryOf(p) === 'started') {
      if (!isActive(p)) return;
      organizer(p, today).forEach((c) => {
        if (c.state === 'due') due.push({ p, c });
        else if (c.state === 'over') over.push({ p, c });
        else if (c.state === 'later' && c.date <= addDays(today, 7)) soon.push({ p, c });
      });
    } else {
      if (!isActive(p)) return; // Trigger-tool case closed
      if (p.pgxResult === 'Waiting') waiting.push(p);
      else if (p.notifyStatus !== 'โทรแจ้งผลแล้ว') lab.push(p);
      if (p.pgxResult === 'Positive' && (!p.allergyCardIssued || !p.posImedRecorded)) card.push(p);
    }
  });
  over.sort((a, b) => a.c.date.localeCompare(b.c.date));
  soon.sort((a, b) => a.c.date.localeCompare(b.c.date));
  /* people, not call rounds: someone with W1 and W2 both overdue counts once */
  const people = (list) => new Set(list.map(({ p }) => p.id)).size;
  const callToday = new Set([...due, ...over].map(({ p }) => p.id)).size;
  return { due, over, soon, lab, card, waiting, dueN: people(due), overN: people(over), callToday };
}

/* Header of the home page: today's date, call headline and the four counters. */
export default function TodayHead({ patients, onGo }) {
  const today = todayIso();
  const q = todayQueues(patients, today);

  const headline = q.dueN
    ? <>วันนี้ต้องโทรติดตาม <em>{q.dueN} ราย</em></>
    : q.overN ? <>วันนี้ไม่มีคิวใหม่ แต่ค้างโทร <em style={{ color: 'var(--over)' }}>{q.overN} ราย</em></>
    : <>วันนี้ไม่มีคิวโทรติดตาม</>;

  return (
    <header className="today-head">
      <div className="today-title">
        <p className="date">{thLong(today)}</p>
        <h1>{headline}</h1>
        <p className="sub">เลือกวันในปฏิทินเพื่อดูรายชื่อ แล้วกด “บันทึก” เพื่อเปิดแบบบันทึกของผู้ป่วย</p>
      </div>
      <div className="today-stats">
        {[
          { n: q.callToday, label: 'ต้องโทรวันนี้ (คน) รวมที่เกินกำหนด', alert: true, go: () => onGo('adr') },
          { n: q.lab.length, label: 'ผลแล็บออกแล้ว รอโทรแจ้ง', alert: true, go: () => onGo('lab') },
          { n: q.card.length, label: 'Positive ยังไม่ให้บัตร / ไม่บันทึก IMED', alert: true, go: () => onGo('lab') },
          { n: q.waiting.length, label: 'รอผลตรวจยีน', go: () => onGo('lab') },
        ].map((s) => (
          <button key={s.label} type="button" className={`stat${s.n === 0 ? ' zero' : s.alert ? ' alert' : ''}`} onClick={s.go} disabled={s.n === 0}>
            <b>{s.n}</b>
            <span>{s.label}</span>
          </button>
        ))}
      </div>
    </header>
  );
}
