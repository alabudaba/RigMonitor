const { randomInt, randomUUID } = require('node:crypto');
const { z } = require('zod');
const { secret, digest, member, owned, fail, name, token } = require('./security');
const userCode = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
module.exports = async function devices(app) {
  const db = app.db;
  const failures = new Map();
  const timer = setInterval(() => {
    for (const [id, bucket] of failures) if (bucket.until <= Date.now()) failures.delete(id);
  }, 60000);
  timer.unref();
  app.addHook('onClose', async () => clearInterval(timer));
  const restricted = { config: { rateLimit: { max: 20, timeWindow: '10 minutes' } } };
  app.post('/api/link/start', restricted, async () => {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const code = Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join('');
    const userCode = code.slice(0, 4) + '-' + code.slice(4);
    const deviceCode = secret();
    db.prepare('INSERT INTO device_links(device_hash,user_hash,expires_at) VALUES(?,?,?)').run(
      digest(deviceCode),
      digest(userCode),
      Date.now() + 600000,
    );
    return {
      version: 1,
      userCode,
      deviceCode,
      verifyUrl: app.origin + '/link',
      expiresIn: 600,
      interval: 3,
    };
  });
  for (const decision of ['approve', 'deny']) {
    app.post('/api/link/' + decision, restricted, async (req) => {
      const user = member(app, req);
      const intended = req.headers['x-fieldmeter-account'];
      if (intended !== undefined && intended !== String(user.user_id))
        fail(409, 'Account changed. Reload to confirm the intended account.');
      const now = Date.now();
      let bucket = failures.get(user.user_id);
      if (!bucket || bucket.until <= now) {
        if (!bucket && failures.size >= 4096) fail(429, 'Try again later');
        bucket = { count: 0, until: now + 600000 };
        failures.set(user.user_id, bucket);
      }
      if (++bucket.count > 15) fail(429, 'Try again later');
      const input = z.object({ userCode, name: name.optional() }).strict().parse(req.body);
      const result = db
        .prepare(
          'UPDATE device_links SET user_id=?,denied=?,name=? WHERE user_hash=? AND expires_at>? AND user_id IS NULL',
        )
        .run(
          user.user_id,
          Number(decision === 'deny'),
          input.name || 'My PC',
          digest(input.userCode),
          Date.now(),
        );
      if (!result.changes) fail(400, 'Code unavailable');
      return { success: true };
    });
  }
  app.post('/api/link/poll', async (req) => {
    const { deviceCode } = z.object({ deviceCode: token }).strict().parse(req.body);
    return db
      .transaction(() => {
        const key = digest(deviceCode),
          now = Date.now();
        const link = db.prepare('SELECT * FROM device_links WHERE device_hash=?').get(key);
        if (!link || link.expires_at <= now) return { status: 'expired' };
        if (link.next_poll > now) fail(429, 'Poll after three seconds');
        db.prepare('UPDATE device_links SET next_poll=? WHERE device_hash=?').run(now + 3000, key);
        if (!link.user_id) return { status: 'pending' };
        db.prepare('DELETE FROM device_links WHERE device_hash=?').run(key);
        if (link.denied) return { status: 'denied' };
        const deviceId = randomUUID(),
          deviceToken = secret();
        db.prepare('INSERT INTO devices(id,user_id,token_hash,name) VALUES(?,?,?,?)').run(
          deviceId,
          link.user_id,
          digest(deviceToken),
          link.name,
        );
        return { status: 'linked', deviceId, deviceToken };
      })
      .immediate();
  });
  app.get('/api/devices', async (req) =>
    db
      .prepare('SELECT id,name,last_seen FROM devices WHERE user_id=? ORDER BY name,id')
      .all(member(app, req).user_id)
      .map((row) => ({ ...row, online: app.live.online(row.id) })),
  );
  app.get('/api/devices/:id', async (req) => app.live.snapshot(owned(app, req)));
  app.patch('/api/devices/:id', async (req) => {
    const device = owned(app, req);
    const input = z.object({ name }).strict().parse(req.body);
    db.prepare('UPDATE devices SET name=? WHERE id=?').run(input.name, device.id);
    return { success: true };
  });
  function remove(id) {
    db.prepare('DELETE FROM devices WHERE id=?').run(id);
    app.live.forget(id);
    return { success: true };
  }
  app.delete('/api/devices/:id', async (req) => remove(owned(app, req).id));
  app.post('/api/device/disconnect', async (req) => remove(app.authenticateDevice(req).id));
};
