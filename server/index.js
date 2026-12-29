import express from 'express';
import { createHash, randomBytes, randomInt } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { query } from './db.js';
import { hash, matches } from './password.js';
import { clean, phone, validPhone, validDate } from './clean.js';

const production = process.env.NODE_ENV === 'production';
const INBOX = 1_000_000_000; // ids above this came from customers
export const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://images.unsplash.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
  });
  // a custom header cannot be sent by another website's form
  if (req.method !== 'GET' && req.path.startsWith('/api/') && req.get('x-app') !== '1') return res.status(403).json({ error: 'Not allowed' });
  next();
});
app.use(express.json({ limit: '6mb' }));

// simple rate limit, kept in memory
const hits = new Map();
const limit = (name, max, minutes, by = req => req.ip) => (req, res, next) => {
  const key = name + by(req), now = Date.now(), h = hits.get(key);
  if (!h || h.until < now) hits.set(key, { n: 1, until: now + minutes * 60000 });
  else if (++h.n > max) return res.status(429).json({ error: 'Too many tries. Please wait and try again.' });
  if (hits.size > 10000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
  next();
};
const route = fn => (req, res, next) => fn(req, res, next).catch(next);
const fail = (res, message, status = 400) => res.status(status).json({ error: message });

const sha = s => createHash('sha256').update(s).digest('hex');
const token = req => /(?:^|;\s*)sid=([a-f0-9]{64})/.exec(req.headers.cookie || '')?.[1];
async function currentUser(req) {
  const t = token(req);
  if (!t) return null;
  const [u] = await query('SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1 AND s.expires>now()', [sha(t)]);
  return u || null;
}
const signedIn = route(async (req, res, next) => {
  req.user = await currentUser(req);
  if (!req.user) return fail(res, 'Please log in', 401);
  next();
});
async function startSession(res, userId) {
  const t = randomBytes(32).toString('hex');
  await query('DELETE FROM sessions WHERE expires<now()');
  await query("INSERT INTO sessions (token,user_id,expires) VALUES ($1,$2,now()+interval '30 days')", [sha(t), userId]);
  res.cookie('sid', t, { httpOnly: true, sameSite: 'lax', secure: production, maxAge: 30 * 864e5 });
}

const newState = (studio, city) => ({
  studio: { name: studio, site: '', currency: 'Rs' },
  packages: [
    { id: 1, name: 'Portraits', price: 20000, dep: 5000 }, { id: 2, name: 'Birthday', price: 35000, dep: 10000 },
    { id: 3, name: 'Wedding, full day', price: 120000, dep: 30000 }, { id: 4, name: 'Corporate event', price: 60000, dep: 20000 },
    { id: 5, name: 'Graduation portraits', price: 8000, dep: 2000 }],
  inquiries: [], requests: [], bookings: [], payments: [], staff: [], expenses: [], studios: [], payouts: {}, checks: {}, leads: {},
  profile: { listed: true, city, types: 'Wedding, Birthday, Portrait, Graduation, Corporate', about: '' },
  goal: 150000, seq: 100, dark: false, theme: 'white', v4: 1, v5: 1, v6: 1,
});

// every booking gets a private code the photographer sends to the customer
const addCodes = state => { for (const b of state.bookings || []) if (!/^\d{6}$/.test(b.code)) b.code = String(randomInt(100000, 1000000)); };

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.get('/api/me', route(async (req, res) => {
  const u = await currentUser(req);
  res.json({ user: u && { email: u.email, slug: u.slug } });
}));

app.post('/api/signup', limit('signup', 10, 60), route(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase(), password = String(req.body.password || '');
  const studio = String(req.body.studio || '').trim().slice(0, 80), city = String(req.body.city || '').trim().slice(0, 60);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return fail(res, 'Enter a valid email');
  if (password.length < 8 || password.length > 200) return fail(res, 'Use a password of at least 8 characters');
  if (!studio || !city) return fail(res, 'Enter your studio name and city');
  if ((await query('SELECT 1 FROM users WHERE email=$1', [email])).length) return fail(res, 'That email already has an account');
  let state = newState(studio, city);
  if (req.body.sample && req.body.sample.studio) {
    const s = req.body.sample;
    state = { ...state, ...s, studio: state.studio, profile: { ...state.profile, listed: false } };
  }
  state = clean(state);
  addCodes(state);
  const base = studio.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'studio';
  let slug = base;
  while ((await query('SELECT 1 FROM users WHERE slug=$1', [slug])).length) slug = `${base}-${randomInt(100, 10000)}`;
  const [u] = await query('INSERT INTO users (email,pass,slug,state) VALUES ($1,$2,$3,$4) RETURNING id', [email, hash(password), slug, JSON.stringify(state)]);
  await startSession(res, u.id);
  res.json({ user: { email, slug } });
}));

app.post('/api/login', limit('login', 10, 15), route(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const [u] = await query('SELECT * FROM users WHERE email=$1', [email]);
  if (!u || !matches(String(req.body.password || '').slice(0, 200), u.pass)) return fail(res, 'Email or password is wrong', 401);
  await startSession(res, u.id);
  res.json({ user: { email: u.email, slug: u.slug } });
}));

app.post('/api/logout', route(async (req, res) => {
  const t = token(req);
  if (t) await query('DELETE FROM sessions WHERE token=$1', [sha(t)]);
  res.clearCookie('sid').json({ ok: true });
}));

// ---- the photographer's own data ----
async function loadState(user) {
  const [u] = await query('SELECT state,version FROM users WHERE id=$1', [user.id]);
  const rows = await query('SELECT * FROM inbox WHERE user_id=$1 ORDER BY id', [user.id]);
  const state = u.state, of = type => rows.filter(r => r.type === type).map(r => ({ ...r.data, id: INBOX + r.id }));
  state.inquiries = [...of('inquiry'), ...(state.inquiries || [])];
  state.requests = [...of('request'), ...(state.requests || [])];
  return { state, version: u.version, inbox: rows.map(r => INBOX + r.id) };
}
app.get('/api/state', signedIn, route(async (req, res) => res.json(await loadState(req.user))));

app.put('/api/state', signedIn, route(async (req, res) => {
  const { version, inbox } = req.body;
  if (!req.body.state?.studio || !Array.isArray(req.body.state.bookings)) return fail(res, 'Bad data');
  const state = clean(req.body.state);
  const kept = new Set([...(state.inquiries || []), ...(state.requests || [])].map(x => x.id));
  state.inquiries = (state.inquiries || []).filter(x => x.id < INBOX);
  state.requests = (state.requests || []).filter(x => x.id < INBOX);
  addCodes(state);
  const [saved] = await query('UPDATE users SET state=$1, version=version+1 WHERE id=$2 AND version=$3 RETURNING version',
    [JSON.stringify(state), req.user.id, Number(version) || 0]);
  if (!saved) return fail(res, 'Changed on another device', 409);
  // customer messages the photographer has dealt with
  for (const id of Array.isArray(inbox) ? inbox : []) {
    if (!kept.has(id)) await query('DELETE FROM inbox WHERE id=$1 AND user_id=$2', [Number(id) - INBOX, req.user.id]);
  }
  res.json({ version: saved.version, codes: Object.fromEntries(state.bookings.map(b => [b.id, b.code])) });
}));

// ---- public pages: only what a visitor may see ----
function publicStudio({ slug, state }) {
  const today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10); // Sri Lanka
  const p = state.profile || {};
  return {
    slug, name: state.studio.name, currency: state.studio.currency,
    city: p.city || '', types: String(p.types || '').split(',').map(t => t.trim()).filter(Boolean), about: p.about || '',
    packages: (state.packages || []).map(({ id, name, price, dep, img }) => ({ id, name, price, dep, img })),
    taken: (state.bookings || []).filter(b => b.date >= today).map(({ date, start, mins, pkg }) => ({ date, start, mins, pkg })),
  };
}
app.get('/api/studios', route(async (req, res) => {
  const rows = await query("SELECT slug,state FROM users WHERE state->'profile'->>'listed'='true' ORDER BY id DESC LIMIT 100");
  res.json(rows.map(publicStudio));
}));
const bySlug = async slug => (await query('SELECT id,slug,state FROM users WHERE slug=$1', [slug]))[0];
app.get('/api/studios/:slug', route(async (req, res) => {
  const u = await bySlug(req.params.slug);
  return u ? res.json(publicStudio(u)) : fail(res, 'No such studio', 404);
}));

async function addToInbox(userId, type, data) {
  const [{ n }] = await query('SELECT count(*)::int AS n FROM inbox WHERE user_id=$1', [userId]);
  if (n >= 300) return false;
  await query('INSERT INTO inbox (user_id,type,data) VALUES ($1,$2,$3)', [userId, type, JSON.stringify(clean(data))]);
  return true;
}
const short = (s, n = 500) => String(s || '').trim().slice(0, n);

app.post('/api/studios/:slug/inquiries', limit('public', 20, 60), route(async (req, res) => {
  const u = await bySlug(req.params.slug), b = req.body, number = phone(b.phone), pkg = u?.state.packages.find(p => p.id === Number(b.pkg));
  if (!u) return fail(res, 'No such studio', 404);
  if (!short(b.name) || !validPhone(number) || !validDate(b.date) || !pkg) return fail(res, 'Check your name, phone number, date and package');
  const ok = await addToInbox(u.id, 'inquiry', { name: short(b.name, 80), phone: number, pkg: pkg.id, date: b.date, place: short(b.place, 120) || 'To be agreed', note: short(b.note), source: short(b.source, 30) || 'your booking page' });
  return ok ? res.json({ ok }) : fail(res, 'This studio cannot take more messages right now', 429);
}));

app.post('/api/studios/:slug/questions', limit('public', 20, 60), route(async (req, res) => {
  const u = await bySlug(req.params.slug);
  if (!u || !short(req.body.text)) return fail(res, 'Nothing to send');
  await addToInbox(u.id, 'request', { type: 'ask', text: short(req.body.text), phone: phone(req.body.phone).slice(0, 16) });
  res.json({ ok: true });
}));

// ---- customers: phone number + private booking code ----
async function customerBookings(req) {
  const number = phone(req.body.phone), code = String(req.body.code || '');
  if (!validPhone(number) || !/^\d{6}$/.test(code)) return [];
  const users = await query('SELECT id,state FROM users WHERE state->\'bookings\' @> $1::jsonb', [JSON.stringify([{ code }])]);
  return users.flatMap(u => u.state.bookings.filter(b => b.code === code && phone(b.phone) === number).map(b => ({ u, b })));
}
const customerLimit = [limit('customer-ip', 30, 15), limit('customer-phone', 10, 15, req => phone(req.body.phone))];

app.post('/api/lookup', ...customerLimit, route(async (req, res) => {
  const found = await customerBookings(req);
  if (!found.length) return fail(res, 'That number and code do not match a booking', 404);
  res.json(found.map(({ u, b }) => ({
    studio: u.state.studio.name, currency: u.state.studio.currency, name: b.name,
    package: u.state.packages.find(p => p.id === b.pkg)?.name || 'Shoot',
    date: b.date, start: b.start, mins: b.mins, place: b.place, price: b.price, stage: b.stage, link: b.stage >= 4 ? b.link : '',
    payments: u.state.payments.filter(p => p.bid === b.id).map(({ amt, date, how }) => ({ amt, date, how })),
  })));
}));

app.post('/api/change', ...customerLimit, route(async (req, res) => {
  const [hit] = await customerBookings(req);
  const { type, date } = req.body;
  if (!hit) return fail(res, 'That number and code do not match a booking', 404);
  if (type !== 'cancel' && !(type === 'change' && validDate(date))) return fail(res, 'Choose a date');
  await addToInbox(hit.u.id, 'request', { type, bid: hit.b.id, ...(type === 'change' && { date }) });
  res.json({ ok: true });
}));

app.use('/api', (req, res) => fail(res, 'Not found', 404));
app.use(express.static(fileURLToPath(new URL('../public', import.meta.url))));
app.use((err, req, res, next) => {
  console.error(err);
  fail(res, 'Something went wrong on the server', err.status || 500);
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = process.env.PORT || 3000;
  app.listen(port, () => console.log(`Framehouse is running: http://localhost:${port}`));
}
