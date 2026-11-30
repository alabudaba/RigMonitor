const { chromium, firefox } = require('playwright-core'),
  { build } = require('../server'),
  assert = require('node:assert/strict');
const cp = require('node:child_process'),
  path = require('node:path'),
  { once } = require('node:events'),
  readline = require('node:readline');
const { randomBytes } = require('node:crypto'),
  WebSocket = require('ws'),
  { sample } = require('./simulate');
(async () => {
  const origin = 'http://127.0.0.1:31662',
    app = await build({ origin, production: false, database: ':memory:', downloads: true });
  let browser, fixture, ingest;
  try {
    await app.listen({ port: 31662, host: '127.0.0.1' });
    const kind = process.env.TEST_BROWSER || 'msedge';
    browser =
      kind === 'firefox'
        ? await firefox.launch({ headless: true })
        : await chromium.launch({ channel: kind === 'chromium' ? undefined : kind, headless: true });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(origin);
    await page.getByRole('link', { name: 'Create an account' }).click();
    const email = 'browser@example.invalid',
      password = randomBytes(20).toString('hex');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: false }).fill(password);
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.waitForURL('**/devices');
    await page.getByText('No linked computers').waitFor();
    const link = (await app.inject({ method: 'POST', url: '/api/link/start' })).json();
    await page.goto(origin + '/link#' + link.userCode);
    await page.getByLabel('Computer name').fill('Test laptop');
    await page.getByRole('button', { name: 'Approve computer' }).click();
    await page.getByText('Approved.', { exact: false }).waitFor();
    const d = (
      await app.inject({
        method: 'POST',
        url: '/api/link/poll',
        payload: { deviceCode: link.deviceCode },
      })
    ).json();
    ingest = new WebSocket(origin.replace('http:', 'ws:') + '/ingest', {
      headers: { Authorization: 'Bearer ' + d.deviceToken },
    });
    await once(ingest, 'open');
    ingest.send(JSON.stringify(sample()));
    await page.goto(origin + '/devices');
    await page.getByRole('link', { name: 'Test laptop' }).click();
    await page.getByText('22%', { exact: true }).waitFor();
    assert.ok(await page.locator('canvas').isVisible());
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(origin + '/account');
    await page.getByRole('button', { name: 'Log out' }).click();
    await page.waitForURL('**/');
    await page.goto(origin + '/login');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Log in' }).click();
    await page.waitForURL('**/devices');
    const fixturePath = path.resolve(
      __dirname,
      '../../tests/Windows/bin/Release/net10.0-windows/win-x64/Fieldmeter.WindowsChecks.exe',
    );
    fixture = cp.spawn(fixturePath, ['--browser-fixture'], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const lines = readline.createInterface({ input: fixture.stdout });
    const [guestUrl] = await once(lines, 'line', { signal: AbortSignal.timeout(15000) });
    let backendTelemetry = 0,
      sampling = 0;
    page.on('request', (r) => {
      if (r.url().startsWith(origin + '/api/') || r.url().includes('/ingest')) backendTelemetry++;
      if (r.url().includes(':47653/v1/sample')) sampling++;
    });
    await page.goto(guestUrl);
    await page.getByText('Connected locally', { exact: true }).waitFor({ timeout: 20000 });
    await page.waitForTimeout(2000);
    assert.ok(sampling >= 2);
    assert.equal(backendTelemetry, 0);
    assert.equal(new URL(page.url()).hash, '');
    assert.deepEqual(errors, []);
    console.log(
      kind +
        ' ' +
        browser.version() +
        ': mobile signup, login, approval, live simulated device, desktop settings/logout, real guest readings and guest network isolation passed.',
    );
  } finally {
    if (fixture) fixture.stdin.end('\n');
    ingest?.terminate();
    await browser?.close();
    await app.close();
  }
})().catch((e) => {
  console.error(e.message.replace(/#[0-9A-F]{64}/gi, '#[redacted]'));
  process.exitCode = 1;
});
