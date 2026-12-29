// Postgres in production (DATABASE_URL). On your computer: PGlite, a Postgres that lives in ./data.
let run;
if (process.env.DATABASE_URL) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  pool.on('error', e => console.error('database connection:', e.message));
  run = (sql, params) => pool.query(sql, params).then(r => r.rows);
} else {
  if (process.env.NODE_ENV === 'production') throw new Error('Set DATABASE_URL');
  const { PGlite } = await import('@electric-sql/pglite');
  const lite = new PGlite(process.env.DATA_DIR || './data');
  run = (sql, params) => lite.query(sql, params).then(r => r.rows);
}
export const query = run;

for (const sql of [
  `CREATE TABLE IF NOT EXISTS users (id SERIAL PRIMARY KEY, email TEXT UNIQUE NOT NULL, pass TEXT NOT NULL,
     slug TEXT UNIQUE NOT NULL, state JSONB NOT NULL, version INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     expires TIMESTAMPTZ NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS inbox (id SERIAL PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     type TEXT NOT NULL, data JSONB NOT NULL, created TIMESTAMPTZ NOT NULL DEFAULT now())`,
]) await query(sql);
