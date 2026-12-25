import fs from 'node:fs';

/*
 * Settings of this computer, from .env in the project folder (see .env.example), read once at start:
 *   DB_*      the app's own MySQL/MariaDB
 *   HIS_DB_*  iMed (PostgreSQL, read only); HIS_DB_HOST empty = sign in with table staff
 * ADR_ENV_FILE points the tests to another file.
 */
const file = process.env.ADR_ENV_FILE || new URL('../.env', import.meta.url);

export function parseEnv(text) {
  const out = {};
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    // the whole rest of the line is the value: a password may contain # or =
    const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*?)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return out;
}

const e = fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')) : {};
const v = (k, fallback = '') => e[k] || fallback;
const list = (k) => v(k).split(',').map((s) => s.trim()).filter(Boolean);

export const dbConfig = v('DB_USER') ? {
  host: v('DB_HOST', '127.0.0.1'), port: Number(v('DB_PORT', '3306')), database: v('DB_NAME', 'adr_pgx'), user: v('DB_USER'), password: v('DB_PASSWORD'),
} : null;

export const hisConfig = v('HIS_DB_HOST') ? {
  host: v('HIS_DB_HOST'), port: Number(v('HIS_DB_PORT', '5432')), database: v('HIS_DB_NAME', 'imed_pih'), user: v('HIS_DB_USER'), password: v('HIS_DB_PASSWORD'),
} : null;

export const admins = list('HIS_ADMINS');
export const departments = list('HIS_DEPARTMENTS');
