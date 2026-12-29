// Connects the screens (app.js) to the server. app.js draws; this file loads, saves and protects.
let me = null, ready = false, version = 0, inbox = [], saving = false, dirty = false, saveTimer, contextSlug = null;
const SAMPLE = JSON.parse(JSON.stringify(S)); // used when a new studio asks for sample data

async function api(path, body, method) {
  const res = await fetch('/api/' + path, {
    method: method || (body ? 'POST' : 'GET'),
    headers: { 'x-app': '1', ...(body && { 'content-type': 'application/json' }) },
    body: body && JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || 'Could not reach the server'), { status: res.status });
  return data;
}

function useState(next) {
  const profile = next.profile || {};
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, next);
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, profile);
  S.profile = P;
  S.requests = S.requests || [];
}

function directoryFrom(list) {
  DIR.splice(0, DIR.length, ...list.map(s => ({
    ...s,
    art: kind(s.types[0] || ''),
    busy: s.taken.filter(t => kind(s.packages.find(p => p.id === t.pkg)?.name || '') === 'wedding').map(t => t.date),
  })));
}

function visitorState(studio) {
  useState({
    studio: { name: studio?.name || 'Framehouse', currency: studio?.currency || 'Rs', site: '' },
    packages: studio?.packages || [], inquiries: [], requests: [], payments: [], staff: [], expenses: [], studios: [], payouts: {}, checks: {}, leads: {},
    bookings: (studio?.taken || []).map((t, i) => ({ ...t, id: i + 1, staff: 0, stage: 1, name: '', phone: '', place: '' })),
    profile: { listed: false, city: studio?.city || '', types: (studio?.types || []).join(', '), about: studio?.about || '' },
    goal: 1, seq: 100, theme: 'white', dark: false,
  });
  slugOwn = studio?.slug || 'none';
  contextSlug = studio?.slug || null;
  document.body.classList.toggle('no-studio', !studio);
  log = [{ t: `Hi, I'm the ${S.studio.name} assistant. Ask me about free dates and prices.` }];
  ctx = {};
}

// ---- saving ----
save = () => {
  if (!ready) return;
  if (!me) return sendVisitorMessages();
  dirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(push, 300);
};

async function push() {
  if (saving || !dirty) return;
  saving = true; dirty = false;
  try {
    const done = await api('state', { state: S, version, inbox }, 'PUT');
    version = done.version;
    for (const b of S.bookings) b.code = done.codes[b.id] || b.code;
    const present = new Set([...S.inquiries, ...S.requests].map(x => x.id));
    inbox = inbox.filter(id => present.has(id));
  } catch (e) {
    if (e.status === 409) { await pull(true); toast('This was changed on another device. Please make your last change again.'); }
    else if (e.status === 401) { me = null; location.hash = 'login'; }
    else { dirty = true; toast('Not saved yet: ' + e.message); saveTimer = setTimeout(push, 5000); }
  }
  saving = false;
  if (dirty) { clearTimeout(saveTimer); saveTimer = setTimeout(push, 1000); }
}
addEventListener('beforeunload', e => { if (dirty || saving) e.preventDefault(); });

async function pull(force) {
  const got = await api('state');
  const changed = got.version !== version || got.inbox.join() !== inbox.join();
  const busy = dlg.open || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
  if (!force && (!changed || busy || dirty || saving)) return;
  version = got.version; inbox = got.inbox;
  useState(got.state);
  render();
}
// look for new customer messages
setInterval(() => { if (me && ready && !document.hidden) pull().catch(() => {}); }, 30000);

async function sendVisitorMessages() {
  if (!contextSlug) return;
  const inquiries = S.inquiries.splice(0), questions = S.requests.splice(0);
  try {
    for (const i of inquiries) await api(`studios/${contextSlug}/inquiries`, i);
    for (const q of questions) await api(`studios/${contextSlug}/questions`, q);
  } catch (e) { toast('Your message was not sent: ' + e.message); }
}

// visitors must not use the assistant to see or change bookings: that needs their code
const fullBot = bot;
bot = text => !me && /(change|move|resched|postpone|shift|cancel|balance|owe|my booking|my photos|gallery|status)/i.test(text)
  ? 'For your own booking, open "My booking" and enter your phone number and the code from your photographer. You can ask for a change there.'
  : fullBot(text);

// ---- starting ----
async function begin() {
  ready = false;
  const [{ user }, list] = await Promise.all([api('me'), api('studios')]);
  me = user;
  directoryFrom(me ? list.filter(s => s.slug !== me.slug) : list);
  if (me) {
    const got = await api('state');
    version = got.version; inbox = got.inbox;
    useState(got.state);
    slugOwn = me.slug; contextSlug = me.slug;
    document.body.classList.remove('no-studio');
    log = [{ t: `Hi, I'm the ${S.studio.name} assistant. Ask me about free dates and prices.` }];
  } else visitorState(null);
  ready = true;
  render();
}

// ---- pages ----
const loginPage = () => top3() + `<main class="page narrow"><h1>For photographers</h1><div class="g2">
<form class="panel col" data-s2="login"><h2>Log in</h2><label>Email<input name="email" type="email" autocomplete="email" required></label><label>Password<input name="password" type="password" autocomplete="current-password" required></label><button class="btn p">Log in</button></form>
<form class="panel col" data-s2="signup"><h2>Create your studio</h2><label>Studio name<input name="studio" required maxlength="80"></label><label>City<input name="city" required maxlength="60"></label><label>Email<input name="email" type="email" autocomplete="email" required></label><label>Password, 8 characters or more<input name="password" type="password" minlength="8" autocomplete="new-password" required></label><label class="check"><input type="checkbox" name="sample"> Fill with sample data so I can try it (stays unlisted)</label><button class="btn p">Create studio</button></form></div></main>`;

let customer = null;
function customerPage() {
  if (!customer) return top3() + `<main class="page narrow"><h1>My booking</h1><form class="panel col" data-s2="lookup"><label>Your phone number<input name="phone" type="tel" required></label><label>Booking code<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required></label><button class="btn p">Show my booking</button><span class="mute">Your photographer sends you the 6-digit code.</span></form></main>`;
  const cash = (b, n) => esc(b.currency) + ' ' + Number(n || 0).toLocaleString('en-US');
  return top3() + `<main class="page narrow"><div class="row between"><h1>My booking</h1><button class="btn" data-s2="leave">Close</button></div>${customer.list.map(b => {
    const paidSum = sum(b.payments, p => p.amt);
    return `<section class="panel col"><h2>${esc(b.package)} with ${esc(b.studio)}</h2><p><b>${esc(STAGES[b.stage])}</b></p>${[['Name', esc(b.name)], ['Date', nice(b.date)], ['Time', esc(b.start)], ['Place', esc(b.place)], ['Price', cash(b, b.price)], ['Paid', cash(b, paidSum)], ['Still to pay', cash(b, Math.max(0, b.price - paidSum))]].map(r => `<div class="row between"><span class="mute">${r[0]}</span><b>${r[1]}</b></div>`).join('')}
    ${b.payments.map(p => `<span class="mute">${cash(b, p.amt)} paid by ${esc(p.how)}, ${nice(p.date)}</span>`).join('')}
    <div class="row"><a class="btn" target="_blank" rel="noopener" href="${maps(b.place)}">Directions</a>${b.link ? `<a class="btn p" target="_blank" rel="noopener" href="${esc(b.link)}">Open my photos</a>` : ''}</div></section>`;
  }).join('')}<form class="panel col" data-s2="change"><h2>Ask for a change</h2><label>New date<input name="date" type="date" min="${TODAY}"></label><div class="row"><button class="btn p" name="type" value="change">Ask to change date</button><button class="btn" name="type" value="cancel">Ask to cancel</button></div><span class="mute">Nothing changes until the photographer approves.</span></form></main>`;
}

const screens = render;
let loading = null;
render = function () {
  if (!ready) return;
  const h = location.hash.slice(1) || 'home';
  if (!me && (h.startsWith('app-') || h === 'start')) return location.replace('#login');
  if (me && (h === 'login' || h === 'start')) return location.replace('#app-today');
  if (h === 'admin') return location.replace('#home');
  if (h === 'login') { theme(); root.innerHTML = loginPage(); drawChat(); return; }
  if (h === 'client') { theme(); root.innerHTML = customerPage(); drawChat(); return; }
  if (!me) {
    const slug = /^(?:p|book)-(.+)$/.exec(h)?.[1];
    if (slug && slug !== contextSlug) {
      if (loading !== slug) {
        loading = slug;
        api('studios/' + encodeURIComponent(slug)).then(s => { loading = null; visitorState(s); render(); })
          .catch(e => { loading = null; toast(e.message); location.hash = 'find'; });
      }
      return;
    }
    if (!slug && (h === 'home' || h === 'find') && contextSlug) visitorState(null);
    if (h === 'book' && !contextSlug) return location.replace('#find');
  }
  screens();
  addOwnerTools(h);
  const people = h === 'home' && root.querySelector('.people');
  if (people && !people.children.length) people.innerHTML = '<p class="mute">No studios are listed yet. Photographers can create one in a minute.</p>';
};

function addOwnerTools(h) {
  if (!me || !h.startsWith('app-')) return;
  const where = root.querySelector('.phone') || (h === 'app-studio' && root.querySelector('.main'));
  if (where) where.insertAdjacentHTML('beforeend', '<button class="btn" data-s2="logout">Log out</button>');
  const snippet = document.getElementById('snip');
  if (snippet) {
    snippet.value = `<a href="${location.origin}/#book-${me.slug}">Book Now</a>`;
    snippet.parentElement.querySelector('.mute').textContent = 'Paste this into your own website.';
  }
}

// show the customer's code inside a booking, with a ready WhatsApp message
function addCode(id) {
  const box = dlg.querySelector('.booking-modal'), b = bk(id);
  if (!me || !box || !b || box.querySelector('.code-row')) return;
  const message = `Hi ${b.name}, see your booking at ${location.origin}/#client with your phone number and code ${b.code}.`;
  box.querySelector('.modal-header').insertAdjacentHTML('afterend', b.code
    ? `<div class="code-row"><span>Customer code <b>${esc(b.code)}</b></span><a class="btn s" target="_blank" rel="noopener" href="${wa(b.phone, message)}">Send on WhatsApp</a></div>`
    : '<div class="code-row">The customer code appears after saving. Close and open again.</div>');
}

// these listeners sit on window, so they run before the ones in app.js
addEventListener('click', e => {
  const open = e.target.closest('[data-a="open"]');
  if (open) setTimeout(() => addCode(Number(open.dataset.id)), 0);
  if (e.target.closest('[data-a="copyBook"]')) {
    e.preventDefault(); e.stopImmediatePropagation();
    const link = `${location.origin}/#book-${me.slug}`;
    navigator.clipboard.writeText(link).then(() => toast('Booking page link copied'), () => toast(link));
  }
  const action = e.target.closest('button[data-s2]')?.dataset.s2;
  if (action === 'leave') { customer = null; render(); }
  if (action === 'logout') api('logout', {}).then(() => { location.hash = 'home'; location.reload(); });
}, true);

addEventListener('submit', async e => {
  const form = e.target, kindOf = form.dataset.s2, booking = form.dataset.g === 'book';
  if (!kindOf && !booking) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const data = Object.fromEntries(new FormData(form, e.submitter));
  const button = e.submitter; if (button) button.disabled = true;
  try {
    if (booking) {
      const slug = form.dataset.s;
      await api(`studios/${slug}/inquiries`, { ...data, source: browsed ? 'Framehouse' : 'your direct link' });
      sent = slug; chosen = null; render(); scrollTo(0, 0);
    }
    if (kindOf === 'login' || kindOf === 'signup') {
      await api(kindOf, { ...data, ...(data.sample && { sample: SAMPLE }) });
      await begin();
      location.hash = 'app-today';
    }
    if (kindOf === 'lookup') { customer = { phone: data.phone, code: data.code, list: await api('lookup', data) }; render(); }
    if (kindOf === 'change') { await api('change', { ...data, phone: customer.phone, code: customer.code }); toast('Sent to your photographer'); }
  } catch (err) { toast(err.message); }
  if (button) button.disabled = false;
}, true);

// a photo that cannot load leaves the drawing visible
addEventListener('error', e => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);

begin().catch(e => { root.innerHTML = `<main class="page"><h1>Cannot reach the server</h1><p>${esc(e.message)}</p></main>`; });
