const { session, owned, fail, digest } = require('./security');
const schema = require('./protocol');
const WebSocket = require('ws');

module.exports = function telemetry(app) {
  const db = app.db,
    sources = new Map(),
    histories = new Map(),
    viewers = new Set();
  const maxQueued = 512 * 1024;
  const latest = new Map();
  function send(socket, value) {
    if (socket.readyState !== WebSocket.OPEN) return;
    const json = JSON.stringify(value);
    if (socket.bufferedAmount + Buffer.byteLength(json) > maxQueued) return socket.terminate();
    socket.send(json, (err) => {
      if (err) socket.terminate();
    });
  }
  function broadcast(id, value) {
    for (const v of viewers) if (v.id === id) send(v.socket, value);
  }
  function history(id) {
    const rows = histories.get(id) || [];
    while (rows.length && rows[0].ts < Date.now() - 120000) rows.shift();
    return rows;
  }
  function snapshot(device) {
    return {
      type: 'snapshot',
      version: 1,
      id: device.id,
      name: device.name,
      online: sources.has(device.id),
      last_seen: device.last_seen,
      inventory: device.inventory ? JSON.parse(device.inventory) : null,
      latest: latest.get(device.id) || null,
      history: history(device.id).map((r) => JSON.parse(r.json)),
    };
  }
  function closeViewers(predicate) {
    for (const v of viewers)
      if (predicate(v)) {
        viewers.delete(v);
        v.socket.close(1008, 'Access ended');
      }
  }
  const live = {
    snapshot,
    online: (id) => sources.has(id),
    closeSession: (key) => closeViewers((v) => v.key === key),
    closeUser: (id) => closeViewers((v) => v.user === id),
    forget(id) {
      const source = sources.get(id);
      sources.delete(id);
      histories.delete(id);
      latest.delete(id);
      if (source) source.socket.close(1008, 'Access ended');
      closeViewers((v) => v.id === id);
    },
  };
  app.decorate('live', live);
  app.decorate('authenticateDevice', (req) => {
    const auth = req.headers.authorization || '';
    if (!/^Bearer [a-f0-9]{64}$/.test(auth)) fail(401, 'Device authentication required');
    return (
      db.prepare('SELECT id FROM devices WHERE token_hash=?').get(digest(auth.slice(7))) ||
      fail(401, 'Device authentication required')
    );
  });
  app.get(
    '/ingest',
    {
      websocket: true,
      preValidation: async (req) => {
        if (req.headers.origin) fail(403, 'Native client required');
        req.device = app.authenticateDevice(req);
      },
    },
    (socket, req) => {
      const id = req.device.id;
      if (sources.size >= 64 || sources.has(id) || (!histories.has(id) && histories.size >= 96))
        return socket.close(1013, 'Try again later');
      if (!db.prepare('SELECT id FROM devices WHERE id=?').get(id)) return socket.close(1008);
      const source = { socket, last: Date.now() };
      sources.set(id, source);
      let lastSample = 0,
        lastTS = 0,
        lastInventory = 0,
        lastSaved = 0;
      broadcast(id, { type: 'status', online: true });
      socket.on('error', () => {});
      socket.on('close', () => {
        if (sources.get(id) !== source) return;
        sources.delete(id);
        if (lastSample) db.prepare('UPDATE devices SET last_seen=? WHERE id=?').run(lastSample, id);
        broadcast(id, { type: 'status', online: false, last_seen: lastSample || null });
      });
      socket.on('message', (raw, binary) => {
        if (socket.readyState !== WebSocket.OPEN || sources.get(id) !== source) return;
        try {
          if (binary) throw Error();
          const msg = JSON.parse(raw),
            now = Date.now();
          if (msg.type === 'inventory') {
            if (msg.version !== 1 || now - lastInventory < 30000 || Object.keys(msg).length !== 3)
              throw Error();
            const inventory = schema.inventory.parse(msg.inventory);
            db.prepare('UPDATE devices SET inventory=? WHERE id=? AND inventory IS NOT ?').run(
              JSON.stringify(inventory),
              id,
              JSON.stringify(inventory),
            );
            lastInventory = now;
            broadcast(id, { type: 'inventory', inventory });
            return;
          }
          const sample = schema.sample.parse(msg);
          if (now - lastSample < 750 || Math.abs(now - sample.ts) > 15000 || sample.ts <= lastTS)
            throw Error();
          lastSample = now;
          lastTS = sample.ts;
          source.last = now;
          const rows = history(id);
          const json = JSON.stringify(sample);
          rows.push({ ts: sample.ts, json, bytes: Buffer.byteLength(json) });
          let bytes = rows.reduce((sum, row) => sum + row.bytes, 0);
          while (rows.length > 160 || bytes > 192 * 1024) bytes -= rows.shift().bytes;
          latest.delete(id);
          latest.set(id, sample);
          if (latest.size > 128) latest.delete(latest.keys().next().value);
          histories.set(id, rows);
          if (now - lastSaved >= 15000) {
            db.prepare('UPDATE devices SET last_seen=? WHERE id=?').run(now, id);
            lastSaved = now;
          }
          broadcast(id, sample);
        } catch {
          socket.close(1008, 'Invalid telemetry');
        }
      });
    },
  );
  app.get(
    '/view/:id',
    {
      websocket: true,
      preValidation: async (req) => {
        if (req.headers.origin !== app.origin) fail(403, 'Origin rejected');
        req.viewer = session(app, req) || fail(401, 'Sign in required');
        owned(app, req);
      },
    },
    (socket, req) => {
      const user = session(app, req);
      const row = db
        .prepare('SELECT id,name,last_seen,inventory FROM devices WHERE id=? AND user_id=?')
        .get(req.params.id, user?.user_id ?? -1);
      if (!user || !row || viewers.size >= 128) return socket.close(1008);
      const v = { socket, id: row.id, key: user.token_hash, user: user.user_id, alive: true };
      viewers.add(v);
      let expiry;
      function checkExpiry() {
        const remaining = user.expires_at - Date.now();
        if (remaining <= 0) closeViewers((w) => w === v);
        else expiry = setTimeout(checkExpiry, Math.min(remaining, 2147483647));
      }
      checkExpiry();
      socket.on('close', () => {
        clearTimeout(expiry);
        viewers.delete(v);
      });
      socket.on('error', () => {});
      socket.on('pong', () => {
        v.alive = true;
      });
      socket.on('message', () => socket.close(1008, 'Read only'));
      send(socket, snapshot(row));
    },
  );
  const maintenance = setInterval(() => {
    for (const [id, source] of sources) {
      if (Date.now() - source.last > 15000) source.socket.terminate();
      else if (source.socket.readyState === WebSocket.OPEN) source.socket.ping();
    }
    for (const v of viewers) {
      if (!v.alive) v.socket.terminate();
      else if (v.socket.readyState === WebSocket.OPEN) {
        v.alive = false;
        v.socket.ping();
      }
    }
    for (const id of histories.keys()) if (!history(id).length) histories.delete(id);
    db.prepare('DELETE FROM sessions WHERE expires_at<=?').run(Date.now());
    db.prepare('DELETE FROM device_links WHERE expires_at<=?').run(Date.now());
  }, 10000);
  maintenance.unref();
  app.addHook('preClose', async () => {
    clearInterval(maintenance);
    for (const { socket } of sources.values()) socket.terminate();
    for (const { socket } of viewers) socket.terminate();
    sources.clear();
    viewers.clear();
  });
};
