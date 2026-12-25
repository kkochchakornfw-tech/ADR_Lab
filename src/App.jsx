import { useCallback, useEffect, useRef, useState } from 'react';
import { ClipboardList, FlaskConical, CalendarDays, BarChart3, UserPlus, Database, LogOut, Settings } from 'lucide-react';
import LabDashboard from './views/LabDashboard.jsx';
import { ToastProvider, useToast, ConfirmDialog } from './components/ui.jsx';
import PatientSheet from './components/PatientSheet.jsx';
import ReportDialog from './components/ReportDialog.jsx';
import TodayHead, { todayQueues } from './views/Today.jsx';
import AdrLog from './views/AdrLog.jsx';
import LabLog from './views/LabLog.jsx';
import CalendarView from './views/CalendarView.jsx';
import Dashboard from './views/Dashboard.jsx';
import FollowDashboard from './views/FollowDashboard.jsx';
import Login from './views/Login.jsx';
import Admin from './views/Admin.jsx';
import { loadSession, saveSession, isAdmin } from './lib/auth.js';
import { loadDrugs, saveDrugs, applyDrugs } from './lib/drugs.js';
import { api, useServer } from './lib/api.js';
import { loadPatients, savePatients, samplePatients, todayIso, rememberPharmacist } from './lib/data.js';

const VIEWS = [
  { id: 'calendar', label: 'ปฏิทินโทร', icon: CalendarDays },
  { id: 'adr', label: 'ติดตาม ADR', icon: ClipboardList },
  { id: 'lab', label: 'Trigger tool', icon: FlaskConical },
  { id: 'followdash', label: 'KPI การโทรติดตาม', icon: BarChart3 },
  { id: 'dashboard', label: 'แดชบอร์ดติดตามการใช้ยา', icon: BarChart3 },
  { id: 'labdash', label: 'แดชบอร์ดติดตามผลตรวจยีน', icon: BarChart3 },
];

const val = (v) => (v && v !== '-' ? v : '');

/* 'admin' is reachable only from the settings button, and only for admins */
const initialView = (admin) => {
  const h = location.hash.slice(1);
  return VIEWS.some((v) => v.id === h) || (admin && h === 'admin') ? h : 'calendar';
};

function Shell({ user, initial, onLogout, onExpired }) {
  const toast = useToast();
  const [patients, setPatients] = useState(() => {
    if (useServer) return initial.patients;
    /* sample data only on the very first run; an emptied list stays empty */
    const stored = loadPatients();
    if (stored) return stored;
    const s = samplePatients();
    savePatients(s);
    return s;
  });
  const admin = isAdmin(user);
  const [view, setView] = useState(() => initialView(admin));
  const [drugs, setDrugs] = useState(() => (useServer ? initial.drugs : loadDrugs()));
  /* latest list for the undo buttons, which run after later saves have changed it */
  const latest = useRef(patients);
  latest.current = patients;
  const writes = useRef(0); // counts saves, so a slower background refresh never puts old data back

  /** Store one case: in the database (the reply carries its new `rev`), or in this browser. */
  const store = async (data, at) => {
    writes.current += 1;
    const saved = useServer ? await api.savePatient(data) : data;
    writes.current += 1;
    setPatients((list) => {
      const next = list.slice();
      const i = next.findIndex((p) => p.id === saved.id);
      if (i === -1) next.splice(at ?? next.length, 0, saved); else next[i] = saved;
      return next;
    });
    return saved;
  };
  const failed = (e) => toast(e.message);

  const refresh = useCallback(async () => {
    const before = writes.current;
    try {
      const d = await api.data();
      if (writes.current !== before) return;
      applyDrugs(d.drugs);
      setDrugs(d.drugs);
      setPatients(d.patients);
    } catch (e) {
      /* an open form must not disappear; saving it will say that the session ended */
      if (e.status === 401 && !document.querySelector('dialog[open]')) onExpired();
    }
  }, [onExpired]);
  /* iMed: new gene tests become cases and results fill in by themselves. The server asks iMed at most every 5 minutes. */
  const [sync, setSync] = useState(null); // { okAt, error, review: { caseId: reason } }
  const syncOn = useServer && !!initial.imed;
  useEffect(() => {
    if (!syncOn) return undefined;
    let live = true;
    const run = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const s = await api.hisSync();
        if (!live) return;
        setSync(s);
        if (s.changed) refresh();
      } catch { if (live) setSync((s) => ({ review: {}, ...s, error: true })); }
    };
    run();
    const t = setInterval(run, 60000);
    return () => { live = false; clearInterval(t); };
  }, [syncOn, refresh]);
  /* other pharmacists work on the same list: reload when coming back to the tab, and every minute */
  useEffect(() => {
    if (!useServer) return undefined;
    const tick = () => { if (document.visibilityState === 'visible') refresh(); };
    const t = setInterval(tick, 60000);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, [refresh]);

  const drugsNow = useRef(drugs);
  drugsNow.current = drugs;
  /** Returns an error message, or nothing when saved. */
  const changeDrugs = async (list) => {
    if (!useServer) { saveDrugs(list); setDrugs(list); return undefined; }
    try {
      writes.current += 1;
      let saved = drugsNow.current;
      const same = (d) => saved.some((x) => JSON.stringify(x) === JSON.stringify(d));
      for (const d of list.filter((x) => !same(x))) saved = await api.saveDrug(d);
      writes.current += 1;
      applyDrugs(saved);
      setDrugs(saved);
      return undefined;
    } catch (e) {
      return e.message;
    }
  };
  const [sheet, setSheet] = useState(null);         // { patient?, focusWeek? }
  const [report, setReport] = useState(null);
  const [del, setDel] = useState(null);

  useEffect(() => { if (!useServer) savePatients(patients); }, [patients]);
  /* every record this session is signed with the logged-in pharmacist */
  useEffect(() => { rememberPharmacist(user.name); }, [user.name]);
  useEffect(() => {
    const onHash = () => setView(initialView(admin));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [admin]);
  const go = (id) => { location.hash = id; setView(id); document.getElementById('main')?.focus({ preventScroll: true }); window.scrollTo(0, 0); };

  const q = todayQueues(patients, todayIso());

  const pick = useCallback((patient, week) => setSheet({ patient, focusWeek: week }), []);
  const edit = useCallback((patient, override) => setSheet({ patient: override ? { ...patient, ...override } : patient }), []);

  const savePatient = async (data) => {
    const isNew = !patients.some((p) => p.id === data.id);
    try {
      await store(data);
    } catch (e) {
      if (e.status === 409) refresh();
      return e.status === 401 ? 'หมดเวลาเข้าสู่ระบบ เปิดแอปในแท็บใหม่ เข้าสู่ระบบ แล้วกลับมากดบันทึกอีกครั้ง' : e.message;
    }
    setSheet(null);
    toast(isNew ? `เพิ่ม ${data.name} แล้ว` : `บันทึกข้อมูล ${data.name} แล้ว`);
    return undefined;
  };

  const confirmDelete = async () => {
    const p = del;
    const idx = patients.findIndex((x) => x.id === p.id);
    setDel(null);
    try {
      writes.current += 1;
      if (useServer) await api.deletePatient(p);
      writes.current += 1;
    } catch (e) {
      failed(e);
      refresh();
      return;
    }
    setPatients((list) => list.filter((x) => x.id !== p.id));
    toast(`ลบ ${p.name} แล้ว`, {
      label: 'เลิกทำ',
      run: () => { const { rev, ...rest } = p; store(rest, idx).catch(failed); },
    });
  };

  /* Trigger tool: a case stays on the list until someone closes it */
  const setCaseClosed = async (p, closed) => {
    const prev = { status: p.status, closedAt: p.closedAt };
    const apply = async (patch) => {
      const cur = latest.current.find((x) => x.id === p.id);
      if (!cur) return false;
      try { await store({ ...cur, ...patch }); return true; } catch (e) { failed(e); if (useServer) refresh(); return false; }
    };
    if (!(await apply(closed ? { status: 'ปิดเคส', closedAt: todayIso() } : { status: 'กำลังติดตาม', closedAt: '' }))) return;
    toast(closed ? `ปิดเคส ${p.name} แล้ว` : `เปิดเคส ${p.name} อีกครั้ง`, { label: 'เลิกทำ', run: () => apply(prev) });
  };

  const loadSamples = () => {
    const s = samplePatients();
    const have = new Set(patients.map((p) => p.hn));
    const add = s.filter((p) => !have.has(p.hn));
    setPatients((list) => [...list, ...add]);
    toast(add.length ? `เพิ่มข้อมูลตัวอย่าง ${add.length} ราย` : 'มีข้อมูลตัวอย่างครบแล้ว');
  };

  const badge = (id) => {
    if (id === 'calendar') {
      if (q.dueN) return <span className="count due" aria-label={`ต้องโทรวันนี้ ${q.dueN} คน`}>{q.dueN}</span>;
    }
    if (id === 'lab' && q.lab.length) return <span className="count">{q.lab.length}</span>;
    return null;
  };

  return (
    <>
      <a className="skip-link" href="#main">ข้ามไปเนื้อหาหลัก</a>
      <div className="shell">
        <header className="topbar">
          <div className="topbar-inner">
            <div className="brand">
              <span className="brand-mark" aria-hidden><ClipboardList size={18} /></span>
              <div>
                <div className="brand-name">ติดตาม ADR · PGx</div>
                <div className="brand-sub">เภสัชกรรม กรุงเทพสิริโรจน์</div>
              </div>
            </div>
            <nav className="nav" aria-label="เมนูหลัก">
              {VIEWS.map((v) => (
                <button key={v.id} className="nav-item" aria-current={view === v.id ? 'page' : undefined} onClick={() => go(v.id)}>
                  <span>{v.label}</span>
                  {badge(v.id)}
                </button>
              ))}
            </nav>
            <div className="top-actions">
              {!useServer && <button className="btn btn-quiet btn-sm" onClick={loadSamples} title="ข้อมูลตัวอย่าง"><Database size={16} aria-hidden /> ข้อมูลตัวอย่าง</button>}
              {admin && (
                <button className="icon-btn" aria-current={view === 'admin' ? 'page' : undefined} onClick={() => go('admin')} aria-label="ตั้งค่ายาและยีน (Admin)" title="ตั้งค่ายาและยีน (Admin)"><Settings size={18} /></button>
              )}
              <button className="btn btn-primary" onClick={() => setSheet({})}><UserPlus size={16} aria-hidden /> เพิ่มผู้ป่วย</button>
              <span className="user-chip">
                <span className="user-name">{user.name}</span>
                <button className="icon-btn" onClick={onLogout} aria-label={`ออกจากระบบ (${user.name})`} title="ออกจากระบบ"><LogOut size={16} /></button>
              </span>
            </div>
          </div>
        </header>

        <main className="main" id="main" tabIndex={-1} style={{ outline: 'none' }}>
          {view === 'adr' && <AdrLog patients={patients} onPick={pick} onEdit={edit} onPrint={setReport} onDelete={setDel} />}
          {view === 'lab' && <LabLog patients={patients} sync={sync} onEdit={edit} onDelete={setDel} onStart={(p) => edit(p, { patientCategory: 'started', status: 'กำลังติดตาม', closedAt: '', fromTrigger: true, geneOrderDate: p.geneOrderDate || val(p.orderDate) })} onClose={(p) => setCaseClosed(p, true)} onReopen={(p) => setCaseClosed(p, false)} />}
          {view === 'calendar' && <><TodayHead patients={patients} onGo={go} /><CalendarView patients={patients} onPick={pick} /></>}
          {view === 'followdash' && <FollowDashboard patients={patients} />}
          {view === 'dashboard' && <Dashboard patients={patients} />}
          {view === 'labdash' && <LabDashboard patients={patients} onEdit={edit} />}
          {view === 'admin' && admin && <Admin drugs={drugs} patients={patients} onChange={changeDrugs} onImport={store} />}
        </main>
      </div>

      <PatientSheet user={user} imed={!useServer || !!initial.imed} open={!!sheet} patient={sheet?.patient} focusWeek={sheet?.focusWeek} onClose={() => setSheet(null)} onSave={savePatient} />
      <ReportDialog patient={report} onClose={() => setReport(null)} />
      <ConfirmDialog
        open={!!del}
        title={`ลบข้อมูล ${del?.name || ''}?`}
        body="ข้อมูลการติดตามทั้งหมดของผู้ป่วยรายนี้จะถูกลบ (เลิกทำได้ภายในไม่กี่วินาที)"
        confirmLabel="ลบข้อมูล"
        onConfirm={confirmDelete}
        onCancel={() => setDel(null)}
      />
    </>
  );
}

/** Server mode: the browser holds only a session cookie; user, drugs and patients come from the database. */
function ServerApp() {
  const [state, setState] = useState({ phase: 'loading' }); // loading | login | ready | error
  const load = useCallback(async () => {
    try {
      const d = await api.data();
      applyDrugs(d.drugs);
      rememberPharmacist(d.user.name);
      setState({ phase: 'ready', data: d });
    } catch (e) {
      setState(e.status === 401 ? { phase: 'login' } : { phase: 'error', message: e.message });
    }
  }, []);
  const expired = useCallback(() => setState({ phase: 'login' }), []);
  useEffect(() => { load(); }, [load]);

  const logout = async () => {
    try { await api.logout(); } catch { /* signed out on this screen anyway */ }
    setState({ phase: 'login' });
  };
  if (state.phase === 'login') return <Login onLogin={() => { history.replaceState(null, '', '#calendar'); setState({ phase: 'loading' }); load(); }} />;
  if (state.phase === 'ready') return <ToastProvider><Shell user={state.data.user} initial={state.data} onLogout={logout} onExpired={expired} /></ToastProvider>;
  return (
    <main className="main" style={{ textAlign: 'center', paddingTop: '20vh' }} aria-live="polite">
      {state.phase === 'loading' ? <p className="muted">กำลังโหลดข้อมูล…</p> : (
        <>
          <p>{state.message}</p>
          <button className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => { setState({ phase: 'loading' }); load(); }}>ลองใหม่</button>
        </>
      )}
    </main>
  );
}

function DemoApp() {
  const [user, setUser] = useState(loadSession);
  const login = (u) => { history.replaceState(null, '', '#calendar'); saveSession(u); rememberPharmacist(u.name); setUser(u); };
  const logout = () => { saveSession(null); setUser(null); };
  if (!user) return <Login onLogin={login} />;
  return <ToastProvider><Shell user={user} onLogout={logout} /></ToastProvider>;
}

export default useServer ? ServerApp : DemoApp;
