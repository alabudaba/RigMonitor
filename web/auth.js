const argon2 = require('argon2');
const { z } = require('zod');
const { digest, secret, member, fail } = require('./security');
const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(12).max(128);
const current = z.string().min(1).max(128);
const options = { type: argon2.argon2id, memoryCost: 19456, timeCost: 3, parallelism: 1 };

module.exports = async function auth(app) {
  const db = app.db;
  const dummy = await argon2.hash(secret(), options);
  const attempts = new Map();
  const cleanup = setInterval(() => {
    for (const [key, bucket] of attempts) if (bucket.until <= Date.now()) attempts.delete(key);
  }, 60000);
  cleanup.unref();
  app.addHook('onClose', async () => clearInterval(cleanup));
  let hashing = 0;
  async function limitedHash(operation) {
    if (hashing >= 3) fail(503, 'Please try again shortly');
    hashing++;
    try {
      return await operation();
    } finally {
      hashing--;
    }
  }
  function limit(key, max = 10) {
    const now = Date.now();
    key = digest(key);
    const previous = attempts.get(key);
    if (previous?.until > now) {
      if (++previous.count > max) fail(429, 'Try again later');
    } else {
      if (attempts.size >= 4096) {
        for (const [k, v] of attempts) if (v.until <= now) attempts.delete(k);
        if (attempts.size >= 4096) fail(429, 'Try again later');
      }
      attempts.set(key, { count: 1, until: now + 600000 });
    }
  }
  const cookie = { httpOnly: true, secure: app.production, path: '/', sameSite: 'lax' };
  function clear(reply) {
    reply.clearCookie(app.sessionCookie, cookie);
  }
  const sensitive = { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } };
  app.post('/api/signup', sensitive, async (req, reply) => {
    const input = z.object({ email, password }).strict().parse(req.body);
    limit('signup:' + input.email);
    const hash = await limitedHash(() => argon2.hash(input.password, options));
    const result = db
      .prepare('INSERT INTO users(email,password_hash) VALUES(?,?) ON CONFLICT(email) DO NOTHING')
      .run(input.email, hash);
    if (!result.changes) fail(409, 'Account unavailable');
    return reply.code(201).send({ success: true });
  });
  app.post('/api/login', sensitive, async (req, reply) => {
    const input = z.object({ email, password: current }).strict().parse(req.body);
    limit('login:' + input.email);
    const user = db.prepare('SELECT * FROM users WHERE email=?').get(input.email);
    const valid = await limitedHash(() => argon2.verify(user?.password_hash || dummy, input.password));
    if (
      !valid ||
      !user ||
      !db.prepare('SELECT 1 FROM users WHERE id=? AND password_hash=?').get(user.id, user.password_hash)
    )
      fail(401, 'Invalid credentials');
    const raw = secret();
    db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(digest(raw), user.id, Date.now() + 2592000000);
    reply.setCookie(app.sessionCookie, raw, { ...cookie, maxAge: 2592000 });
    return { success: true };
  });
  app.get('/api/me', async (req) => {
    const user = member(app, req);
    return { id: user.user_id, email: user.email };
  });
  app.post('/api/logout', async (req, reply) => {
    const raw = req.cookies[app.sessionCookie];
    if (raw) {
      db.prepare('DELETE FROM sessions WHERE token_hash=?').run(digest(raw));
      app.live.closeSession(digest(raw));
    }
    clear(reply);
    return { success: true };
  });
  async function verifyCurrent(req, value) {
    const user = member(app, req);
    limit('change:' + user.user_id);
    const record = db.prepare('SELECT password_hash FROM users WHERE id=?').get(user.user_id);
    if (!(await limitedHash(() => argon2.verify(record.password_hash, value))))
      fail(401, 'Invalid credentials');
    return { ...user, ...record };
  }
  app.post('/api/account/password', sensitive, async (req, reply) => {
    const input = z.object({ currentPassword: current, newPassword: password }).strict().parse(req.body);
    const user = await verifyCurrent(req, input.currentPassword);
    const next = await limitedHash(() => argon2.hash(input.newPassword, options));
    db.transaction(() => {
      member(app, req);
      if (
        !db
          .prepare('UPDATE users SET password_hash=? WHERE id=? AND password_hash=?')
          .run(next, user.user_id, user.password_hash).changes
      )
        fail(409, 'Account changed');
      db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.user_id);
    })();
    app.live.closeUser(user.user_id);
    clear(reply);
    return { success: true };
  });
  app.delete('/api/account', sensitive, async (req, reply) => {
    const input = z.object({ currentPassword: current }).strict().parse(req.body);
    const user = await verifyCurrent(req, input.currentPassword);
    member(app, req);
    const devices = db.prepare('SELECT id FROM devices WHERE user_id=?').all(user.user_id);
    db.prepare('DELETE FROM users WHERE id=?').run(user.user_id);
    for (const key of ['signup:' + user.email, 'login:' + user.email, 'change:' + user.user_id])
      attempts.delete(digest(key));
    for (const device of devices) app.live.forget(device.id);
    app.live.closeUser(user.user_id);
    clear(reply);
    return { success: true };
  });
};
