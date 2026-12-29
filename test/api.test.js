import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DATA_DIR = 'memory://';
const { app } = await import('../server/index.js');

test('sign up, public booking, private customer view', async t => {
  const server = app.listen(0);
  t.after(() => server.close());
  const base = `http://localhost:${server.address().port}/api/`;
  const call = async (path, body, cookie = '', method = body ? 'POST' : 'GET') => {
    const r = await fetch(base + path, { method, headers: { 'x-app': '1', 'content-type': 'application/json', cookie }, body: body && JSON.stringify(body) });
    return { status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie')?.split(';')[0] };
  };

  const { cookie } = await call('signup', { email: 'a@b.lk', password: 'long-password', studio: 'Test Studio', city: 'Kandy' });
  assert.equal((await call('state')).status, 401);
  assert.equal((await call('login', { email: 'a@b.lk', password: 'wrong' })).status, 401);

  await call('studios/test-studio/inquiries', { name: '<b>Nimal', phone: '077 123 4567', pkg: 1, date: '2030-01-05' });
  const owner = (await call('state', null, cookie)).data;
  assert.equal(owner.state.inquiries[0].name, '‹b›Nimal');

  const { state } = owner;
  state.inquiries = [];
  state.bookings.push({ id: 101, name: 'Nimal', phone: '0771234567', pkg: 1, date: '2030-01-05', start: '10:00', mins: 120, place: 'Galle Face', price: 20000, stage: 1, link: '', staff: 0 });
  const saved = await call('state', { state, version: owner.version, inbox: owner.inbox }, cookie, 'PUT');
  assert.equal(saved.status, 200);
  assert.equal((await call('state', { state, version: owner.version, inbox: [] }, cookie, 'PUT')).status, 409);

  const open = JSON.stringify((await call('studios/test-studio')).data);
  assert.ok(!open.includes('Nimal') && !open.includes('077'), 'public page must not show customers');

  const code = saved.data.codes[101];
  assert.equal((await call('lookup', { phone: '0771234567', code: '000000' })).status, 404);
  assert.equal((await call('lookup', { phone: '0771234567', code })).data[0].place, 'Galle Face');
  await call('change', { phone: '0771234567', code, type: 'change', date: '2030-02-01' });
  const after = (await call('state', null, cookie)).data.state;
  assert.equal(after.inquiries.length, 0);
  assert.equal(after.requests[0].bid, 101);
});
