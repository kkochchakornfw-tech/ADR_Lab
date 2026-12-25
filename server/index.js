import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import { ApiError, q, text } from './db.js';
import { hisConfig } from './env.js';
import { readCases, saveCase, deleteCase } from './cases.js';
import { readDrugs, saveDrug } from './drugs.js';
import { hisLogin, hisPatient } from './his.js';
import { hisSync } from './sync.js';

/*
 * ติดตาม ADR · PGx: web page and API on one port
 *   npm run dev     page straight from src/, updates while editing
 *   npm start       page from dist/ (after npm run build)
 *
 * API (JSON over a session cookie):
 *   POST   /api/login          { id, password }  -> user   (iMed account when .env has HIS_DB_HOST, else table staff)
 *   GET    /api/login          -> { imed }  which account the login page should ask for
 *   POST   /api/logout
 *   GET    /api/data           -> { user, drugs, patients, imed }
 *   POST   /api/his/patient    { hn }            -> patient, visits and gene tests from iMed (read only)
 *   POST   /api/his/sync                         -> new gene tests become Trigger tool cases, results are updated
 *   PUT    /api/patients/{id}  case              -> saved case
 *   DELETE /api/patients/{id}  { rev }
 *   POST   /api/drugs          drug  (admin)     -> all drugs
 *   PUT    /api/drugs/{id}     drug  (admin)     -> all drugs
 */

const root = fileURLToPath(new URL('..', import.meta.url));
const dev = process.argv.includes('--dev');
const HOST = process.env.HOST || 'localhost'; // this computer only; 0.0.0.0 opens it to the network
const SESSION_MS = 10 * 3600 * 1000;
const MAX_BODY = 2 * 1024 * 1024;

/* ---------- sessions: in memory, so a restart signs everybody out ---------- */
const sessions = new Map(); // token -> { id, seen }
setInterval(() => sessions.forEach((s, t) => { if (Date.now() - s.seen > SESSION_MS) sessions.delete(t); }), 600000).unref();
const tokenOf = (req) => /(?:^|;\s*)ADRPGX=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
const cookie = (value, age) => `ADRPGX=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}`;

/** The signed-in user, checked against the staff table on every request. */
async function currentUser(req) {
  const s = sessions.get(tokenOf(req));
  if (s && Date.now() - s.seen < SESSION_MS) {
    const [u] = await q('SELECT employee_id AS id, name, role FROM staff WHERE employee_id = ? AND active = 1', [s.id]);
    if (u) { s.seen = Date.now(); return u; }
  }
  throw new ApiError(401, 'กรุณาเข้าสู่ระบบใหม่');
}

/** Accounts in table staff, used when iMed is not set up. */
async function localLogin(id, password) {
  const [u] = await q('SELECT * FROM staff WHERE employee_id = ? AND active = 1', [id]);
  // verify against a dummy hash for unknown ids, so the answer takes as long either way
  const ok = await bcrypt.compare(password, u && u.password_hash !== '!' ? u.password_hash : '$2y$10$1iV98k5lR8UmxK0VP3t/sucTUI0TyNy2NxyZw1XYbfJ0xabgoB/sy');
  return u && u.password_hash !== '!' && ok ? { id: u.employee_id, name: u.name, role: u.role } : null;
}

async function login(req, res, body) {
  const id = text(body.id) ?? '';
  const password = typeof body.password === 'string' ? body.password : '';
  const u = await (hisConfig ? hisLogin(id, password) : localLogin(id, password));
  if (!u) {
    await new Promise((r) => { setTimeout(r, 500); });
    throw new ApiError(401, 'รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง');
  }
  sessions.delete(tokenOf(req));
  const token = randomBytes(32).toString('hex');
  sessions.set(token, { id: u.id, seen: Date.now() });
  res.setHeader('Set-Cookie', cookie(token, SESSION_MS / 1000));
  return u;
}

async function readBody(req) {
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > MAX_BODY) throw new ApiError(413, 'ข้อมูลใหญ่เกินไป');
    parts.push(part);
  }
  if (!size) return {};
  let body = null;
  try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { /* answered below */ }
  if (!body || typeof body !== 'object') throw new ApiError(400, 'รูปแบบข้อมูลไม่ถูกต้อง');
  return body;
}

async function handle(req, res, pathname) {
  const { method } = req;
  const [what, ...rest] = pathname.replace(/^\/api\/?/, '').split('/');
  let id;
  try { id = decodeURIComponent(rest.join('/')); } catch { throw new ApiError(400, 'คำขอไม่ถูกต้อง'); }
  const route = `${method} ${what}`;

  let body = {};
  if (method !== 'GET') {
    // a form on another website cannot send this header
    if (req.headers['x-requested-with'] !== 'adr-pgx') throw new ApiError(403, 'คำขอไม่ถูกต้อง');
    body = await readBody(req);
  }
  if (route === 'GET login') return { imed: !!hisConfig };
  if (route === 'POST login') return login(req, res, body);
  if (route === 'POST logout') {
    sessions.delete(tokenOf(req));
    res.setHeader('Set-Cookie', cookie('', 0));
    return { ok: true };
  }

  const user = await currentUser(req);
  if (route === 'GET data') {
    const [drugs, patients] = await Promise.all([readDrugs(), readCases()]);
    return { user, drugs, patients, imed: !!hisConfig };
  }
  if (route === 'POST his') { // POST keeps the HN out of access logs
    if (!hisConfig) throw new ApiError(503, 'ยังไม่ได้ตั้งค่าการเชื่อมต่อ iMed');
    if (id === 'patient') return hisPatient(text(body.hn));
    if (id === 'sync') return hisSync();
  }
  if (route === 'PUT patients' && id) return saveCase(id, body);
  if (route === 'DELETE patients' && id) {
    await deleteCase(id, body.rev);
    return { ok: true };
  }
  if (route === 'POST drugs' || (route === 'PUT drugs' && /^\d+$/.test(id))) {
    if (user.role !== 'admin') throw new ApiError(403, 'เฉพาะผู้ดูแลระบบเท่านั้น');
    await saveDrug(method === 'PUT' ? Number(id) : null, body);
    return readDrugs();
  }
  throw new ApiError(404, 'ไม่พบคำสั่งนี้');
}

function problem(e) {
  if (e instanceof ApiError) return [e.status, e.message];
  console.error(e.code || '', e.sqlMessage || e.stack || e);
  if (['ECONNREFUSED', 'ETIMEDOUT', 'PROTOCOL_CONNECTION_LOST'].includes(e.code)) return [500, 'ต่อฐานข้อมูลของแอปไม่ได้ ตรวจว่าเปิด MySQL ใน XAMPP แล้ว'];
  if (e.errno === 1062) return [409, 'ชื่อยาหรือรหัส item_code นี้มีอยู่แล้ว'];
  if (e.errno === 1406) return [400, 'ข้อความยาวเกินกำหนด'];
  if ([1048, 1265, 1366, 4025].includes(e.errno)) return [400, 'ข้อมูลไม่ถูกต้อง'];
  if ([1045, 1049, 1146].includes(e.errno)) return [500, 'ฐานข้อมูลของแอปยังไม่พร้อม ตรวจค่า DB_ ใน .env และการ import ไฟล์ SQL'];
  return [500, 'ระบบขัดข้อง ลองใหม่อีกครั้งหรือแจ้งผู้ดูแลระบบ'];
}

async function api(req, res, pathname) {
  let status = 200;
  let out;
  try {
    out = await handle(req, res, pathname);
  } catch (e) {
    const [code, message] = problem(e);
    status = code;
    out = { error: message };
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(out));
}

/* ---------- page ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const dist = path.join(root, 'dist');

function page(req, res, pathname) {
  let name = null;
  try { name = path.join(dist, decodeURIComponent(pathname === '/' ? '/index.html' : pathname)); } catch { /* 404 below */ }
  const type = name && TYPES[path.extname(name)];
  if (!type || !name.startsWith(dist + path.sep) || !fs.existsSync(name)) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(fs.existsSync(path.join(dist, 'index.html')) ? 'Not found' : 'Run "npm run build" first');
    return;
  }
  res.writeHead(200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': pathname.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache' });
  fs.createReadStream(name).pipe(res);
}

let vite = null;
const server = http.createServer((req, res) => {
  const pathname = req.url.split('?')[0];
  if (pathname === '/api' || pathname.startsWith('/api/')) api(req, res, pathname);
  else if (vite) vite.middlewares(req, res);
  else page(req, res, pathname);
});
if (dev) {
  const { createServer } = await import('vite');
  vite = await createServer({ root, mode: 'db', appType: 'spa', server: { middlewareMode: true, hmr: { server } } });
}

let port = Number(process.env.PORT) || 5173;
const last = port + 10;
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && port < last) { port += 1; server.listen(port, HOST); } else { console.error(e.message); process.exit(1); }
});
server.on('listening', () => {
  console.log(`\n  ติดตาม ADR · PGx  ->  http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${port}/`);
  console.log(`  iMed: ${hisConfig ? hisConfig.host : 'not set (HIS_DB_HOST in .env is empty)'}\n`);
});
server.listen(port, HOST);
