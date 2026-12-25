import mysql from 'mysql2/promise';
import { dbConfig } from './env.js';

export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

const pool = dbConfig && mysql.createPool({ ...dbConfig, charset: 'utf8mb4_unicode_ci', dateStrings: true, connectionLimit: 10 });
// XAMPP is not strict by default: a wrong ENUM value or an over-long text would be stored cut off
pool?.pool.on('connection', (c) => c.query("SET SESSION sql_mode = 'STRICT_ALL_TABLES,NO_ZERO_DATE,NO_ZERO_IN_DATE,ERROR_FOR_DIVISION_BY_ZERO'"));

function getPool() {
  if (!pool) throw new ApiError(500, 'ยังไม่ได้ตั้งค่าฐานข้อมูล: คัดลอก .env.example เป็น .env กรอกค่า แล้วเปิดแอปใหม่');
  return pool;
}

const runner = (conn) => async (sql, args = []) => (await conn.query(sql, args))[0];

/** Run one statement: rows of a SELECT, or the result header. An array argument fills IN (?). */
export const q = (sql, args) => runner(getPool())(sql, args);

/** Run fn on one connection; it gets its own q. */
export async function withConnection(fn) {
  const conn = await getPool().getConnection();
  try { return await fn(runner(conn), conn); } finally { conn.release(); }
}

/** Run fn in a transaction. Everything inside must use the q it is given. */
export const tx = (fn) => withConnection(async (qx, conn) => {
  await conn.beginTransaction();
  try {
    const out = await fn(qx);
    await conn.commit();
    return out;
  } catch (e) {
    await conn.rollback().catch(() => {});
    throw e;
  }
});

/** INSERT ... ON DUPLICATE KEY UPDATE for one row. */
export function upsert(qx, table, row, keys) {
  const cols = Object.keys(row);
  const set = cols.filter((c) => !keys.includes(c)).map((c) => `${c} = VALUES(${c})`).join(', ');
  return qx(`INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) ON DUPLICATE KEY UPDATE ${set}`, Object.values(row));
}

/** Trimmed text; the app writes '-', 'N/A' or '' for "nothing", the database stores NULL. */
export function text(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'object') throw new ApiError(400, 'รูปแบบข้อมูลไม่ถูกต้อง');
  const s = String(v).trim();
  return ['', '-', 'N/A'].includes(s) ? null : s;
}

export function realDate(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return +m[1] > 0 && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}

export function isoDate(v) {
  const s = text(v);
  if (s === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !realDate(s)) throw new ApiError(400, `วันที่ไม่ถูกต้อง: ${s}`);
  return s;
}
