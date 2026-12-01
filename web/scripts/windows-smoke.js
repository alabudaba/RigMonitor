// Opt-in real EXE test. Creates a disposable account and a separate Windows profile.
const path = require('node:path'),
  fs = require('node:fs'),
  os = require('node:os'),
  cp = require('node:child_process');
const { once } = require('node:events'),
  { randomBytes } = require('node:crypto'),
  assert = require('node:assert/strict');
const { build } = require('../server');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fieldmeter-native-'));
  const origin = 'http://127.0.0.1:31879',
    database = path.join(folder, 'test.db');
  const exe = process.env.FIELDMETER_TEST_EXE || path.resolve(__dirname, '../../release/Fieldmeter.exe');
  let app,
    child,
    approval,
    ingests = 0,
    payloadBytes = 0;
  const account = { email: 'desktop@example.invalid', password: randomBytes(24).toString('hex') };
  const api = (url, method = 'GET', payload, cookie = '') =>
    app.inject({ url, method, payload, headers: { origin, cookie } });
  async function start() {
    app = await build({ origin, production: false, database });
    app.addHook('onSend', async (req, reply, payload) => {
      if (req.url === '/api/link/start' && reply.statusCode === 200)
        approval = JSON.parse(payload).userCode;
      return payload;
    });
    app.addHook('onRequest', async (req) => {
      if (req.url === '/ingest') ingests++;
    });
    app.websocketServer.on('connection', (socket, request) => {
      if (request.url === '/ingest') socket.on('message', data => { payloadBytes += data.length; });
    });
    await app.listen({ port: 31879, host: '127.0.0.1' });
  }
  try {
    await start();
    await api('/api/signup', 'POST', account);
    const login = await api('/api/login', 'POST', account);
    const cookie = login.headers['set-cookie'].split(';')[0];
    child = cp.spawn(exe, ['/link'], {
      env: {
        ...process.env,
        FIELDMETER_PROFILE: path.join(folder, 'profile'),
        FIELDMETER_ORIGIN: origin,
      },
      stdio: 'ignore',
      windowsHide: true,
    });
    async function until(probe, seconds) {
      const stop = Date.now() + seconds * 1000;
      while (Date.now() < stop) {
        if (child.exitCode !== null) throw Error('EXE exited ' + child.exitCode);
        const result = await probe();
        if (result) return result;
        await wait(500);
      }
      throw Error('Timed out waiting for ' + probe.name);
    }
    await until(function pairing() {
      return approval;
    }, 45);
    assert.equal(
      (await api('/api/link/approve', 'POST', { userCode: approval, name: 'Windows test PC' }, cookie))
        .statusCode,
      200,
    );
    const devices = () => api('/api/devices', 'GET', undefined, cookie).then((r) => r.json());
    const id = await until(async function connected() {
      const list = await devices();
      return list[0]?.online && list[0].id;
    }, 45);
    const snapshot = () => api('/api/devices/' + id, 'GET', undefined, cookie).then((r) => r.json());
    const first = await until(async function inventory() {
      const s = await snapshot();
      return s.inventory && s.history.length >= 3 && s;
    }, 60);
    const memory = cp
      .execFileSync(
        'powershell.exe',
        ['-NoProfile', '-Command', '(Get-CimInstance Win32_OperatingSystem).TotalVisibleMemorySize'],
        { encoding: 'utf8' },
      )
      .trim();
    const firstSample = first.history.at(-1);
    assert.ok(Math.abs(firstSample.total - Number(memory) * 1024) < 1048576);
    const proc = () =>
      JSON.parse(
        cp.execFileSync(
          'powershell.exe',
          [
            '-NoProfile',
            '-Command',
            'Get-Process -Id ' +
              child.pid +
              ' | Select-Object CPU,WorkingSet64 | ConvertTo-Json -Compress',
          ],
          { encoding: 'utf8' },
        ),
      );
    const before = proc(),
      startTime = Date.now(),
      dbBytes = () =>
        fs
          .readdirSync(folder)
          .filter((f) => f.startsWith('test.db'))
          .reduce((sum, f) => sum + fs.statSync(path.join(folder, f)).size, 0),
      initialBytes = dbBytes(),
      initialPayload = payloadBytes;
    const measureStart = Date.now();
    const { stdout } = await require('node:util').promisify(cp.execFile)(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        '$samples = 1..8 | ForEach-Object { (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name=\'_Total\'").PercentProcessorTime; Start-Sleep -Milliseconds 1000 }; ($samples | Measure-Object -Average).Average.ToString([Globalization.CultureInfo]::InvariantCulture)',
      ],
      { encoding: 'utf8' },
    );
    const counter = Number(stdout.trim());
    assert.ok(stdout.trim() && Number.isFinite(counter));
    const measureEnd = Date.now();
    const compared = (await snapshot()).history
      .filter((s) => s.ts >= measureStart && s.ts <= measureEnd)
      .map((s) => s.cpu)
      .filter(Number.isFinite);
    console.log(
      JSON.stringify({
        windowsCounterAverage: Number(counter),
        sampleAverage: compared.reduce((a, b) => a + b, 0) / compared.length,
        comparedSamples: compared.length,
      }),
    );
    await wait(Number(process.env.SMOKE_SECONDS || 125) * 1000);
    const end = await snapshot(),
      after = proc(),
      elapsed = (Date.now() - startTime) / 1000;
    assert.ok(end.online && end.history.length >= 3);
    const readings = end.history,
      latest = readings.at(-1);
    console.log(
      JSON.stringify({
        system: end.inventory.os,
        readings: readings.length,
        historySeconds: (latest.ts - readings[0].ts) / 1000,
        cpuPercent: latest.cpu,
        ramBytes: latest.total,
        windowsRamBytes: Number(memory) * 1024,
        gpus: latest.gpus.length,
        cores: latest.cores.length,
        volumes: latest.volumes.length,
        elapsed,
        exeCpuPercentOfOneCore: ((after.CPU - before.CPU) * 100) / elapsed,
        exeWorkingSetBefore: before.WorkingSet64,
        exeWorkingSetAfter: after.WorkingSet64,
        ingestPayloadBytesPerSecond: (payloadBytes - initialPayload) / elapsed,
        serverRSS: process.memoryUsage().rss,
        dbGrowthBytes: dbBytes() - initialBytes,
        sampleBytes: Buffer.byteLength(JSON.stringify(latest)),
        pid: child.pid,
      }),
    );
    await app.close();
    await start();
    await until(async function reconnected() {
      let x = await snapshot();
      return x.online && x.history.length >= 2;
    }, 65);
    assert.ok(ingests >= 2);
    assert.equal((await api('/api/devices/' + id, 'DELETE', undefined, cookie)).statusCode, 200);
    await until(function revoked() {
      return !fs.existsSync(path.join(folder, 'profile', 'device.dpapi'));
    }, 60);
    console.log('Real EXE linked, sampled, survived backend restart, and cleared revoked DPAPI token.');
  } finally {
    if (child && child.exitCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    if (app) await app.close();
    if (path.dirname(folder) === os.tmpdir() && path.basename(folder).startsWith('fieldmeter-native-'))
      fs.rmSync(folder, { recursive: true, force: true });
  }
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
