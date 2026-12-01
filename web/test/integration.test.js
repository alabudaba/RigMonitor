const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { once } = require('node:events');
const path = require('node:path'),
  os = require('node:os'),
  fs = require('node:fs');
const WebSocket = require('ws');
const { build } = require('../server');
const { digest } = require('../security');
const { sample } = require('../scripts/simulate');
const origin = 'http://127.0.0.1:31661';
async function setup(t, db = ':memory:') {
  const app = await build({ origin, production: false, database: db });
  await app.listen({ host: '127.0.0.1', port: 0 });
  t.after(() => app.close());
  const endpoint = 'ws://127.0.0.1:' + app.server.address().port;
  const api = (url, method = 'GET', payload, cookie = '', other = {}) =>
    app.inject({ url, method, payload, headers: { origin, cookie, ...other } });
  async function user(email = 'one@example.invalid') {
    const password = randomBytes(24).toString('hex');
    assert.equal((await api('/api/signup', 'POST', { email, password })).statusCode, 201);
    const login = await api('/api/login', 'POST', { email, password });
    assert.equal(login.statusCode, 200);
    return { email, password, cookie: login.headers['set-cookie'].split(';')[0] };
  }
  async function device(cookie) {
    const link = (await api('/api/link/start', 'POST')).json();
    assert.equal(
      (await api('/api/link/approve', 'POST', { userCode: link.userCode, name: 'Workstation' }, cookie))
        .statusCode,
      200,
    );
    const d = (await api('/api/link/poll', 'POST', { deviceCode: link.deviceCode })).json();
    assert.equal(d.status, 'linked');
    return d;
  }
  async function ws(url, headers) {
    const socket = new WebSocket(endpoint + url, { headers });
    const frames = [];
    socket.on('message', (m) => frames.push(JSON.parse(m)));
    await once(socket, 'open');
    t.after(() => socket.terminate());
    return { socket, frames };
  }
  async function rejected(url, headers, status) {
    const s = new WebSocket(endpoint + url, { headers });
    await new Promise((resolve, reject) => {
      s.on('error', reject);
      s.on('open', () => {
        s.terminate();
        reject(Error('Unexpected access'));
      });
      s.on('unexpected-response', (r, res) => {
        try {
          assert.equal(res.statusCode, status);
          res.resume();
          r.destroy();
          resolve();
        } catch (e) {
          reject(e);
        }
      });
    });
  }
  return { app, api, user, device, ws, rejected };
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn) {
  for (let i = 0; i < 150; i++) {
    if (fn()) return;
    await wait(20);
  }
  throw Error('Timed out waiting for expected result');
}

test('link confirmation is bound to the displayed account; loopback CSP is scoped', async t => {
  const { api, user } = await setup(t);
  const a = await user();
  const code = (await api('/api/link/start', 'POST')).json().userCode;
  const approve = id => api('/api/link/approve', 'POST', { userCode: code }, a.cookie, { 'x-fieldmeter-account': id });
  assert.equal((await approve('another-user')).statusCode, 409);
  assert.equal((await approve(String((await api('/api/me', 'GET', undefined, a.cookie)).json().id))).statusCode, 200);
  for (const route of ['/guest', '/devices', '/link', '/', '/account']) {
    const csp = (await api(route)).headers['content-security-policy'];
    assert.equal(csp.includes('http://127.0.0.1:47653'), ['/guest','/devices','/link'].includes(route));
  }
});

test('registration, normalization, session hashes, CSRF, password rotation, expiration and logout', async (t) => {
  const { api, user, app } = await setup(t);
  assert.equal(
    (await api('/api/signup', 'POST', { email: 'a@example.invalid', password: 'short' })).statusCode,
    400,
  );
  const a = await user('ONE@EXAMPLE.INVALID');
  assert.equal((await api('/api/me', 'GET', undefined, a.cookie)).json().email, 'one@example.invalid');
  const stored = app.db.prepare('SELECT * FROM sessions').get();
  assert.equal(stored.token_hash, digest(a.cookie.split('=')[1]));
  assert.match(app.db.prepare('SELECT password_hash FROM users').get().password_hash, /^\$argon2id\$/);
  assert.equal(
    (await api('/api/login', 'POST', { email: a.email, password: 'invalid' })).statusCode,
    401,
  );
  assert.equal(
    (await api('/api/logout', 'POST', undefined, a.cookie, { origin: 'https://example.invalid' }))
      .statusCode,
    403,
  );
  const newPassword = randomBytes(24).toString('hex');
  assert.equal(
    (await api('/api/account/password', 'POST', { currentPassword: a.password, newPassword }, a.cookie))
      .statusCode,
    200,
  );
  assert.equal((await api('/api/me', 'GET', undefined, a.cookie)).statusCode, 401);
  const login = () => api('/api/login', 'POST', { email: a.email, password: newPassword });
  const cookie = (await login()).headers['set-cookie'].split(';')[0];
  app.db.prepare('UPDATE sessions SET expires_at=0').run();
  assert.equal((await api('/api/me', 'GET', undefined, cookie)).statusCode, 401);
  const fresh = (await login()).headers['set-cookie'].split(';')[0];
  assert.equal((await api('/api/logout', 'POST', undefined, fresh)).statusCode, 200);
  assert.equal((await api('/api/me', 'GET', undefined, fresh)).statusCode, 401);
});
test('account and IP throttling', async (t) => {
  const { api } = await setup(t);
  for (let i = 0; i < 10; i++)
    assert.equal(
      (await api('/api/login', 'POST', { email: 'none@example.invalid', password: 'bad' })).statusCode,
      401,
    );
  assert.equal(
    (await api('/api/login', 'POST', { email: 'none@example.invalid', password: 'bad' })).statusCode,
    429,
  );
  for (let i = 0; i < 10; i++)
    await api('/api/login', 'POST', { email: i + '@example.invalid', password: 'bad' });
  assert.equal(
    (await api('/api/login', 'POST', { email: 'new@example.invalid', password: 'bad' })).statusCode,
    429,
  );
});
test('pairing expiry, denial, poll pacing, single-use codes and account deletion', async (t) => {
  const { api, user, app } = await setup(t);
  const a = await user();
  const start = async () => (await api('/api/link/start', 'POST')).json();
  const decide = (choice, l, cookie) =>
    api('/api/link/' + choice, 'POST', { userCode: l.userCode }, cookie);
  const poll = (l) => api('/api/link/poll', 'POST', { deviceCode: l.deviceCode });
  const timed = await start();
  assert.equal(timed.expiresIn, 600);
  assert.equal((await poll(timed)).json().status, 'pending');
  assert.equal((await poll(timed)).statusCode, 429);
  app.db.prepare('UPDATE device_links SET expires_at=0').run();
  assert.equal((await poll(timed)).json().status, 'expired');
  const denied = await start();
  assert.equal((await decide('approve', denied, '')).statusCode, 401);
  assert.equal((await decide('deny', denied, a.cookie)).statusCode, 200);
  assert.equal((await poll(denied)).json().status, 'denied');
  const l = await start();
  await decide('approve', l, a.cookie);
  assert.equal((await decide('approve', l, a.cookie)).statusCode, 400);
  const d = (await poll(l)).json();
  assert.equal(d.status, 'linked');
  assert.equal((await poll(l)).json().status, 'expired');
  assert.equal(app.db.prepare('SELECT token_hash FROM devices').get().token_hash, digest(d.deviceToken));
  const pending = await start();
  await decide('approve', pending, a.cookie);
  await api('/account', 'GET');
  assert.equal(
    (await api('/api/account', 'DELETE', { currentPassword: 'wrong' }, a.cookie)).statusCode,
    401,
  );
  assert.equal(
    (await api('/api/account', 'DELETE', { currentPassword: a.password }, a.cookie)).statusCode,
    200,
  );
  for (const table of ['users', 'devices', 'sessions'])
    assert.equal(app.db.prepare('SELECT count(*) AS n FROM ' + table).get().n, 0);
  assert.equal(
    app.db.prepare('SELECT count(*) AS n FROM device_links WHERE user_id IS NOT NULL').get().n,
    0,
  );
});
test('authorized live history, ownership, revocation and session closure', async (t) => {
  const { api, user, device, ws, rejected } = await setup(t);
  const a = await user(),
    b = await user('two@example.invalid'),
    d = await device(a.cookie),
    second = await device(a.cookie);
  assert.equal((await api('/api/devices', 'GET', undefined, a.cookie)).json().length, 2);
  await api('/api/devices/' + second.deviceId, 'PATCH', { name: 'Laptop' }, a.cookie);
  const url = '/view/' + d.deviceId,
    endpoint = '/api/devices/' + d.deviceId,
    auth = { Authorization: 'Bearer ' + d.deviceToken };
  await rejected(url, { origin, Cookie: b.cookie }, 404);
  await rejected(url, { origin }, 401);
  await rejected(url, { origin: 'https://example.invalid', Cookie: a.cookie }, 403);
  await rejected('/ingest', {}, 401);
  await rejected('/ingest', { Authorization: 'Bearer ' + randomBytes(32).toString('hex') }, 401);
  for (const method of ['GET', 'DELETE', 'PATCH'])
    assert.equal(
      (await api(endpoint, method, method === 'PATCH' ? { name: 'test' } : undefined, b.cookie))
        .statusCode,
      404,
    );
  const v = await ws(url, { origin, Cookie: a.cookie });
  await until(() => v.frames[0]);
  assert.equal(v.frames[0].online, false);
  const ingest = await ws('/ingest', auth);
  const inventory = {
    cpu: ['Test CPU'],
    graphics: [],
    disks: [],
    memorySpeedMTs: [],
    board: null,
    bios: null,
    os: null,
  };
  ingest.socket.send(JSON.stringify({ type: 'inventory', version: 1, inventory }));
  ingest.socket.send(JSON.stringify(sample()));
  await until(() => v.frames.some((f) => f.type === 'sample'));
  assert.ok(v.frames.some((f) => f.type === 'status' && f.online));
  assert.ok(v.frames.some((f) => f.type === 'inventory'));
  const extra = await ws(url, { origin, Cookie: a.cookie });
  await until(() => extra.frames[0]);
  assert.equal(extra.frames[0].history.length, 1);
  const ended = once(v.socket, 'close');
  await api('/api/logout', 'POST', undefined, a.cookie);
  await ended;
  const login = await api('/api/login', 'POST', { email: a.email, password: a.password });
  const cookie = login.headers['set-cookie'].split(';')[0];
  const fresh = await ws(url, { origin, Cookie: cookie });
  const closed = [once(ingest.socket, 'close'), once(fresh.socket, 'close')];
  await api(endpoint, 'DELETE', undefined, cookie);
  await Promise.all(closed);
  await rejected('/ingest', auth, 401);
  assert.equal((await api(endpoint, 'GET', undefined, cookie)).statusCode, 404);
});
test('invalid values, rate limit, timestamps, payload cap, reconnect and stale history', async (t) => {
  const { app, api, user, device, ws } = await setup(t);
  const a = await user(),
    d = await device(a.cookie),
    auth = { Authorization: 'Bearer ' + d.deviceToken };
  for (const payloads of [
    [{ ...sample(), extra: 1 }],
    [sample(Date.now() - 20000)],
    [sample(), sample(Date.now() + 1)],
    ['x'.repeat(16500)],
  ]) {
    const { socket } = await ws('/ingest', auth);
    const closed = once(socket, 'close');
    for (const msg of payloads) socket.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
    const [code] = await closed;
    assert.ok([1008, 1009].includes(code));
    await until(() => !app.live.online(d.deviceId));
  }
  const src = await ws('/ingest', auth);
  const duplicate = await ws('/ingest', auth);
  await until(() => duplicate.socket.readyState === WebSocket.CLOSED);
  src.socket.send(JSON.stringify(sample()));
  await wait(100);
  const snap = await api('/api/devices/' + d.deviceId, 'GET', undefined, a.cookie);
  assert.equal(snap.json().online, true);
  assert.ok(snap.json().history.length);
});
test('prototype migration and persisted sessions and devices survive restart; live history resets', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fieldmeter-db-')),
    file = path.join(tmp, 'test.db');
  const orig = new (require('better-sqlite3'))(file);
  orig.exec(fs.readFileSync(path.join(__dirname, '../migrations/001-prototype.sql'), 'utf8'));
  orig.close();
  const a = await build({ origin, production: false, database: file });
  await a.ready();
  a.db.prepare("INSERT INTO users(email,password_hash) VALUES('restart@example.invalid','test')").run();
  a.db.prepare("INSERT INTO devices(id,user_id,token_hash) VALUES('persist',1,'test')").run();
  await a.close();
  const b = await build({ origin, production: false, database: file });
  await b.ready();
  assert.equal(b.db.pragma('user_version', { simple: true }), 2);
  assert.equal(b.db.prepare('SELECT id FROM devices').get().id, 'persist');
  assert.equal(b.live.online('persist'), false);
  assert.deepEqual(b.live.snapshot({ id: 'persist' }).history, []);
  await b.close();
  fs.rmSync(tmp, { recursive: true });
});
test('website pages, guest privacy policy, health and gated downloads', async (t) => {
  const { app } = await setup(t);
  for (const route of [
    '/',
    '/guest',
    '/account',
    '/link',
    '/devices',
    '/devices/test',
    '/login',
    '/signup',
    '/privacy',
    '/app.js',
    '/style.css',
    '/healthz',
  ])
    assert.equal((await app.inject(route)).statusCode, 200);
  assert.equal((await app.inject('/download')).statusCode, 403);
  assert.equal((await app.inject('/missing')).statusCode, 404);
  const guest = await app.inject('/guest');
  assert.match(guest.headers['content-security-policy'], /connect-src http:\/\/127\.0\.0\.1:47653;/);
});
test('viewer expires while open and device disconnect revokes the ingest bearer', async (t) => {
  const { app, api, user, device, ws, rejected } = await setup(t);
  const a = await user(),
    d = await device(a.cookie);
  app.db
    .prepare('UPDATE sessions SET expires_at=? WHERE token_hash=?')
    .run(Date.now() + 800, digest(a.cookie.split('=')[1]));
  const viewer = await ws('/view/' + d.deviceId, { origin, Cookie: a.cookie });
  const [status] = await once(viewer.socket, 'close');
  assert.equal(status, 1008);
  assert.equal((await api('/api/me', 'GET', undefined, a.cookie)).statusCode, 401);
  const auth = { Authorization: 'Bearer ' + d.deviceToken };
  const src = await ws('/ingest', auth);
  const closed = once(src.socket, 'close');
  assert.equal((await api('/api/device/disconnect', 'POST', undefined, '', auth)).statusCode, 200);
  await closed;
  await rejected('/ingest', auth, 401);
});
test('production origin, TLS forwarding, secure cookies and internal readiness', async (t) => {
  await assert.rejects(() => build({ origin, production: true, database: ':memory:' }));
  const site = 'https://fieldmeter.example',
    app = await build({ origin: site, database: ':memory:', flyProxy: true });
  t.after(() => app.close());
  await app.ready();
  const headers = { host: 'fieldmeter.example', 'fly-forwarded-proto': 'https', origin: site };
  assert.equal(
    (await app.inject({ url: '/', headers: { ...headers, 'fly-forwarded-proto': 'http' } })).statusCode,
    403,
  );
  assert.equal(
    (await app.inject({ url: '/', headers: { ...headers, host: 'example.invalid' } })).statusCode,
    403,
  );
  assert.equal((await app.inject('/healthz')).statusCode, 200);
  const payload = { email: 'tls@example.invalid', password: randomBytes(20).toString('hex') };
  assert.equal(
    (await app.inject({ url: '/api/signup', method: 'POST', headers, payload })).statusCode,
    201,
  );
  const login = await app.inject({ url: '/api/login', method: 'POST', headers, payload });
  assert.equal(login.statusCode, 200);
  for (const pattern of [/^__Host-fieldmeter=/, /HttpOnly/, /Secure/, /SameSite=Lax/i, /Path=\//])
    assert.match(login.headers['set-cookie'], pattern);
});
