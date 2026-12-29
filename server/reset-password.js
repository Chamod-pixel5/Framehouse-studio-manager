import { query } from './db.js';
import { hash } from './password.js';
const [email, password] = process.argv.slice(2);
if (!email || !password || password.length < 8) { console.log('Use: npm run reset-password -- email newpassword (8+ characters)'); process.exit(1); }
const rows = await query('UPDATE users SET pass=$1 WHERE email=$2 RETURNING id', [hash(password), email.toLowerCase()]);
if (rows.length) await query('DELETE FROM sessions WHERE user_id=$1', [rows[0].id]);
console.log(rows.length ? 'Password changed.' : 'No account with that email.');
process.exit(0);
