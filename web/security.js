const crypto = require('node:crypto');
const { z } = require('zod');
const digest = (value) => crypto.createHash('sha256').update(value).digest('hex');
const secret = () => crypto.randomBytes(32).toString('hex');
const token = z.string().regex(/^[a-f0-9]{64}$/);
const name = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[^\p{C}]+$/u);
function fail(statusCode, message) {
  throw Object.assign(new Error(message), { statusCode });
}
function session(app, req) {
  const raw = req.cookies[app.sessionCookie];
  if (!token.safeParse(raw).success) return null;
  return app.db
    .prepare(
      'SELECT s.token_hash,s.user_id,s.expires_at,u.email FROM sessions s JOIN users u ON u.id=s.user_id WHERE token_hash=? AND expires_at>?',
    )
    .get(digest(raw), Date.now());
}
function member(app, req) {
  return session(app, req) || fail(401, 'Sign in required');
}
function owned(app, req) {
  const user = member(app, req);
  return (
    app.db
      .prepare('SELECT id,name,last_seen,inventory FROM devices WHERE id=? AND user_id=?')
      .get(req.params.id, user.user_id) || fail(404, 'Computer unavailable')
  );
}
module.exports = { digest, secret, token, name, fail, session, member, owned };
