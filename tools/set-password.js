// Set the password of an account in table staff (used when iMed is not set up):  npm run set-password 000001
import readline from 'node:readline/promises';
import bcrypt from 'bcryptjs';
import { q } from '../server/db.js';

const id = process.argv[2] || '';
if (!id || !(await q('SELECT 1 FROM staff WHERE employee_id = ?', [id])).length) {
  console.log('Employee id not found in table staff');
  process.exit(1);
}
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const password = await rl.question(`New password for ${id} (at least 8 characters, shown while typing): `);
rl.close();
if (password.length < 8) {
  console.log('Too short, nothing changed');
  process.exit(1);
}
await q('UPDATE staff SET password_hash = ? WHERE employee_id = ?', [await bcrypt.hash(password, 10), id]);
console.log('Password changed');
process.exit(0);
