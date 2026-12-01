const path = require('node:path');
const fs = require('node:fs');
const Fastify = require('fastify');
const { ZodError } = require('zod');
const { fail } = require('./security');

async function build({
  origin,
  production = true,
  database,
  downloads = false,
  releaseDirectory = path.join(__dirname, '../release'),
  flyProxy = false,
} = {}) {
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    !(
      url.protocol === 'https:' ||
      (!production && url.protocol === 'http:' && url.hostname === '127.0.0.1')
    )
  )
    throw Error('Specify an exact HTTPS origin or an explicit loopback development origin');
  let release;
  if (downloads) {
    const file = path.join(releaseDirectory, 'RigMonitor.exe');
    const manifest = JSON.parse(fs.readFileSync(path.join(releaseDirectory, 'manifest.json'), 'utf8'));
    const hash = require('node:crypto').createHash('sha256');
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
    const stat = fs.statSync(file);
    if (
      manifest.filename !== 'RigMonitor.exe' ||
      manifest.size !== stat.size ||
      manifest.sha256 !== hash.digest('hex')
    )
      throw Error('Release manifest verification failed');
    release = { file, manifest, mtime: stat.mtimeMs };
  }
  const app = Fastify({
    bodyLimit: 16384,
    requestTimeout: 10000,
    connectionTimeout: 15000,
    logger: false,
  });
  const db = require('./database')(database);
  app.decorate('db', db);
  app.decorate('origin', origin);
  app.decorate('production', production);
  app.decorate('sessionCookie', production ? '__Host-fieldmeter' : 'session');
  app.addHook('onClose', async () => db.close());
  await app.register(require('@fastify/cookie'));
  await app.register(require('@fastify/rate-limit'), {
    max: 240,
    timeWindow: '1 minute',
    cache: 4096,
    keyGenerator: (req) => (flyProxy ? req.headers['fly-client-ip'] || req.ip : req.ip),
  });
  await app.register(require('@fastify/helmet'), {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        fontSrc: ["'self'"],
        imgSrc: ["'self'"],
        frameAncestors: ["'none'"],
        objectSrc: ["'none'"],
        formAction: ["'self'"],
        connectSrc: ["'self'", origin.replace(/^http/, 'ws')],
        upgradeInsecureRequests: null,
      },
    },
    strictTransportSecurity: production ? undefined : false,
  });
  app.addHook('onRequest', async (req, reply) => {
    if (
      production &&
      req.url !== '/healthz' &&
      (req.headers.host !== url.host ||
        (flyProxy ? req.headers['fly-forwarded-proto'] !== 'https' : !req.raw.socket.encrypted))
    )
      fail(403, 'HTTPS required');
    if (req.url.startsWith('/api/')) {
      reply.header('Cache-Control', 'no-store');
      if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
        const native = ['/api/link/start', '/api/link/poll', '/api/device/disconnect'].includes(req.url);
        if (req.headers.origin !== origin && !(native && req.headers.origin === undefined))
          fail(403, 'Origin rejected');
      }
    }
  });
  app.setErrorHandler((err, req, reply) => {
    const status = err instanceof ZodError ? 400 : err.statusCode || 500;
    reply.code(status).send({
      error:
        err instanceof ZodError ? 'Invalid input' : status >= 500 ? 'Service unavailable' : err.message,
    });
  });
  await app.register(require('@fastify/websocket'), {
    options: { maxPayload: 16384, perMessageDeflate: false },
  });
  require('./telemetry')(app);
  await app.register(require('./auth'));
  await app.register(require('./devices'));
  app.get('/healthz', async () => ({ ok: db.prepare('SELECT 1 AS ok').get().ok === 1 }));
  await app.register(require('@fastify/static'), { root: path.join(__dirname, 'public'), serve: false });
  for (const asset of ['app.js', 'style.css', 'robots.txt', 'sitemap.xml', 'googleab4ac30beebff1be.html'])
    app.get('/' + asset, (req, reply) => reply.sendFile(asset));
  for (const route of [
    '/',
    '/login',
    '/signup',
    '/link',
    '/devices',
    '/devices/:id',
    '/account',
    '/privacy',
    '/guest',
  ]) {
    app.get(route, (req, reply) => {
      if (route === '/guest')
        reply.header(
          'Content-Security-Policy',
          "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src http://127.0.0.1:47653; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
        );
      else if (route === '/link' || route === '/devices') {
        const csp = reply.getHeader('Content-Security-Policy');
        reply.header('Content-Security-Policy', csp.replace(/connect-src [^;]+/, '$& http://127.0.0.1:47653'));
      }
      return reply.sendFile('index.html');
    });
  }
  app.get('/download', async (req, reply) => {
    if (!downloads)
      return reply.code(403).type('text/plain').send('Public distribution is awaiting approval.');
    const { file, manifest, mtime } = release;
    const stat = await fs.promises.stat(file);
    if (stat.size !== manifest.size || stat.mtimeMs !== mtime)
      fail(503, 'Release changed. Restart after verification.');
    return reply
      .header('Content-Disposition', 'attachment; filename="RigMonitor.exe"')
      .type('application/octet-stream')
      .send(fs.createReadStream(file));
  });
  app.get('/download/manifest.json', async () => {
    if (!release) fail(403, 'Distribution pending approval');
    return release.manifest;
  });
  return app;
}
module.exports = { build };
if (require.main === module) {
  const production = process.env.FIELDMETER_MODE !== 'development';
  const port = Number(process.env.PORT || 3000);
  build({
    production,
    origin: process.env.PUBLIC_ORIGIN || (!production ? 'http://127.0.0.1:' + port : undefined),
    database:
      process.env.DATABASE_PATH ||
      (production ? '/data/fieldmeter.db' : path.join(__dirname, 'data/fieldmeter.db')),
    flyProxy: production && !!process.env.FLY_APP_NAME,
    downloads: process.env.ENABLE_DOWNLOADS === 'true',
  })
    .then(async (app) => {
      await app.listen({ host: production ? '0.0.0.0' : '127.0.0.1', port });
      console.info('Fieldmeter listening on port ' + port);
      for (const signal of ['SIGINT', 'SIGTERM'])
        process.once(signal, () =>
          app.close().catch(() => {
            process.exitCode = 1;
          }),
        );
    })
    .catch((err) => {
      console.error('Startup failed:', err.message);
      process.exitCode = 1;
    });
}


