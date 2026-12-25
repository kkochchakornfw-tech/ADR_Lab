// Server storage (PHP + MariaDB, see /api). Used when VITE_API_URL is set at build time:
//   npm run build   -> .env.production  (./api next to index.html)
//   npm run dev:db  -> .env.db          (/api, proxied to `npm run api`)
// Without it (npm run dev) the app keeps everything in this browser, as a demo.

const API = (import.meta.env?.VITE_API_URL || '').replace(/\/$/, '');
export const useServer = !!API;

async function call(method, path, body, timeout = 20000) {
  let res;
  try {
    res = await fetch(`${API}${path}`, {
      method,
      credentials: 'same-origin',
      signal: AbortSignal.timeout(timeout),
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'adr-pgx' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ตรวจสอบเครือข่ายแล้วลองใหม่');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) {
    const e = new Error(data?.error || `เซิร์ฟเวอร์ตอบกลับผิดพลาด (${res.status})`);
    e.status = res.status;
    throw e;
  }
  return data;
}

export const api = {
  loginInfo: () => call('GET', '/login'),
  login: (id, password) => call('POST', '/login', { id: id.trim(), password }),
  logout: () => call('POST', '/logout', {}),
  data: () => call('GET', '/data'),
  hisPatient: (hn) => call('POST', '/his/patient', { hn }),
  hisSync: () => call('POST', '/his/sync', {}, 60000),
  savePatient: (p) => call('PUT', `/patients/${encodeURIComponent(p.id)}`, p),
  deletePatient: (p) => call('DELETE', `/patients/${encodeURIComponent(p.id)}`, { rev: p.rev }),
  saveDrug: (d) => (d.id ? call('PUT', `/drugs/${d.id}`, d) : call('POST', '/drugs', d)),
};
