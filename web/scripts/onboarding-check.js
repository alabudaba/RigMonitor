// Run serially on an interactive Windows desktop. Network tests use disposable accounts.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const cp = require('node:child_process');
const { randomBytes, createHash } = require('node:crypto');
const { once } = require('node:events');
const { promisify } = require('node:util');
const { chromium } = require('playwright-core');
const { build } = require('../server');
const mode = process.argv[2] || 'local';
assert.ok(['local','hosted','preview'].includes(mode));
const hosted = mode !== 'local';
const origin = hosted ? 'https://fieldmeter.fly.dev' : 'http://127.0.0.1:31881';
const root = path.resolve(__dirname, '../..');
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'fieldmeter-onboard-'));
const profile = path.join(folder,'profile');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
let step = 'initialization';
async function until(label, test) {
  step = label;
  for (let i = 0; i < 60; i++) {
    if (await test()) return;
    await wait(750);
  }
  throw Error('Timed out');
}
async function main() {
  let app, browser, child;
  let exe = path.join(root, 'release/Fieldmeter.exe');
  const cleanup = [];
  async function stop() {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  }
  function launch() {
    const env = { ...process.env, FIELDMETER_PROFILE: profile };
    if (hosted) delete env.FIELDMETER_ORIGIN;
    else env.FIELDMETER_ORIGIN = origin;
    return cp.spawn(exe, [], { env, stdio: 'ignore', windowsHide: true });
  }
  const exec = promisify(cp.execFile);
  const answer = (choice, title = 'Approve Guest Mode') => exec('powershell.exe', ['-NoProfile','-ExecutionPolicy','RemoteSigned','-File',
    path.join(root,'scripts/answer-test-consent.ps1'), '-ProcessId', String(child.pid), '-Choice',choice,'-Title',title],
    { windowsHide: true, timeout: 45000 }).catch(e => { throw Error(String(e.stderr || e.message).split('\n')[0]); });
  async function bridgeClaim(mode) {
    const url = 'http://127.0.0.1:47653/v1/onboarding/' + mode;
    const post = (part, headers = {}) => fetch(url + part, { method: 'POST', headers: { Origin: origin, ...headers } });
    const challenge = await (await post('/challenge')).json();
    const claim = await post('/claim', {Authorization: 'Bearer ' + challenge.challenge});
    assert.equal(claim.status, 200);
    return claim.json();
  }
  try {
    // Avoid sending any prompt to an unrelated running bridge.
    const occupied = await exec('powershell.exe',['-NoProfile','-Command',
      '@(Get-NetTCPConnection -State Listen -LocalPort 47653 -ErrorAction SilentlyContinue).Count; exit 0'],{windowsHide:true});
    assert.equal(occupied.stdout.trim(),'0');
    if (!hosted) {
      app = await build({origin, production:false, database:':memory:', downloads:true});
      await app.listen({host:'127.0.0.1',port:31881});
    }
    browser = await chromium.launch({channel:'msedge', headless:true});
    const context = await browser.newContext();
    await context.grantPermissions(['local-network-access'], {origin});
    if (mode === 'preview') {
      // Rehearse the two proposed HTTP changes in this browser only. Keep actual TLS, APIs and WSS.
      await context.route(origin + '/app.js', route => route.fulfill({path:path.join(root,'web/public/app.js'),contentType:'text/javascript'}));
      await context.route(url => url.origin === origin && ['/link','/devices'].includes(url.pathname), async route => {
        const response = await route.fetch();
        const headers = response.headers();
        headers['content-security-policy'] = headers['content-security-policy'].replace(/connect-src [^;]+/, '$& http://127.0.0.1:47653');
        await route.fulfill({response,headers});
      });
    }
    const p = await context.newPage();
    p.setDefaultTimeout(25000);
    p.on('requestfailed', req => {
      const url = new URL(req.url());
      if (url.hostname === '127.0.0.1' && url.port === '47653')
        console.log('Loopback ' + url.pathname + ' ' + req.failure().errorText);
    });
    const siteTabs = () => context.pages().filter(tab => /^https?:/.test(tab.url()));
    let guestRequests = 0, postedSamples = 0, watchingGuest = false, samples = 0;
    p.on('request', r => {
      if (!watchingGuest) return;
      if (r.url().startsWith('http://127.0.0.1:47653/v1/sample')) samples++;
      if (r.url().startsWith(origin + '/api/')) guestRequests++;
      if (r.method() === 'POST' && new URL(r.url()).origin === origin) postedSamples++;
    });
    step = 'Guest setup page';
    await p.goto(origin + '/guest');
    if (!hosted) {
      const downloadEvent = p.waitForEvent('download');
      await p.getByRole('link',{name:'Download Fieldmeter.exe'}).click();
      const file = await downloadEvent;
      exe = path.join(folder, 'Fieldmeter.exe');
      await file.saveAs(exe);
      const manifest = JSON.parse(fs.readFileSync(path.join(root,'release/manifest.json')));
      assert.equal(createHash('sha256').update(fs.readFileSync(exe)).digest('hex'), manifest.sha256);
    } else assert.equal((await context.request.head(origin + '/download')).status(),403);
    watchingGuest = true;
    child = launch();
    await until('EXE startup', async () => {
      assert.equal(child.exitCode,null);
      try { return (await fetch('http://127.0.0.1:47653/v1/sample',{headers:{Origin:origin}})).status === 403; }
      catch { return false; }
    });
    const duplicate = launch();
    assert.equal((await once(duplicate,'exit'))[0],0);
    step = 'Windows consent and guest sample';
    if (mode === 'hosted') {
      const [result] = await Promise.all([bridgeClaim('guest'),answer('Yes')]);
      await p.goto('about:blank');
      await p.goto(origin + '/guest#' + result.grant);
    } else await answer('Yes');
    await p.getByText('Connected locally',{exact:true}).waitFor();
    await until('repeated local readings',()=>samples >= 2);
    assert.equal(guestRequests + postedSamples,0,'guest cloud requests: '+guestRequests+'/'+postedSamples);
    assert.equal(siteTabs().length,1,'unexpected website tab');
    watchingGuest = false;
    console.log('Guest: native consent, two loopback samples, one tab, zero account API requests.');
    async function account(ctx) {
      const data = {email:'rc-'+randomBytes(12).toString('hex')+'@example.invalid',password:randomBytes(24).toString('hex')};
      const api = (route,method='GET',body) => ctx.request.fetch(origin+'/api/'+route,{method,data:body,headers:{Origin:origin}});
      assert.equal((await api('signup','POST',data)).status(),201);
      cleanup.push(async () => {
        await api('login','POST',data);
        assert.equal((await api('account','DELETE',{currentPassword:data.password})).status(),200);
      });
      assert.equal((await api('login','POST',data)).status(),200);
      return {api,email:data.email};
    }
    step = 'disposable account login';
    const owner = await account(context);
    const other = await account(await browser.newContext());
    if (mode === 'hosted') {
      const [{code}] = await Promise.all([bridgeClaim('link'),answer('Yes','Allow account linking')]);
      await p.goto(origin + '/link#' + code);
    } else {
      await stop();
      if (hosted) await p.goto(origin + '/link');
      else {
        await p.goto(origin + '/devices');
        const downloaded = p.waitForEvent('download');
        await p.getByRole('link',{name:'Download Fieldmeter.exe'}).click();
        await (await downloaded).saveAs(exe);
      }
      child = launch();
      await answer('Yes','Allow account linking');
      await p.waitForFunction(()=>document.querySelector('input')?.value.length === 9);
      assert.ok((await p.locator('main').innerText()).includes(owner.email));
    }
    step = 'confirm account';
    await p.getByLabel('Computer name').fill('RC check');
    await p.getByRole('button',{name:'Approve computer'}).click();
    if (mode === 'hosted') await p.getByRole('link',{name:'View computers'}).click();
    await p.waitForURL('**/devices');
    await p.getByRole('link',{name:'RC check'}).waitFor();
    const [device] = await (await owner.api('devices')).json();
    assert.equal((await other.api('devices/'+device.id)).status(),404);
    const snapshot = async () => (await owner.api('devices/'+device.id)).json();
    await until('authorized upload', async()=> (await snapshot()).history.length >= 2);
    await p.getByRole('link',{name:'RC check'}).click();
    await p.getByText('Online',{exact:true}).waitFor();
    await stop();
    await until('offline status',async()=>!(await snapshot()).online);
    child = launch();
    await until('restart with DPAPI credential',async()=> (await snapshot()).online);
    console.log('Login: approval, account isolation, live viewer, offline detection and restart passed.');
    await p.goto(origin+'/guest');
    if (mode === 'hosted') {
      const [result] = await Promise.all([bridgeClaim('guest'),answer('Yes')]);
      await p.goto('about:blank');
      await p.goto(origin+'/guest#'+result.grant);
    } else await answer('Yes');
    await p.getByText('Connected locally',{exact:true}).waitFor();
    await until('Guest stops linked upload',async()=>!(await snapshot()).online);
    const before = (await snapshot()).last_seen;
    await stop(); child = launch();
    await wait(5500);
    assert.equal((await snapshot()).last_seen,before);
    assert.equal((await snapshot()).online,false);
    assert.equal(fs.existsSync(path.join(profile,'local-only')),true);
    assert.equal(siteTabs().length,1);
    step = 'resume existing authorization';
    if (mode === 'hosted') {
      // The deployed UI exposes resume through the existing native command.
      const env = { ...process.env, FIELDMETER_PROFILE:profile };
      cp.spawn(exe,['/link'],{env,stdio:'ignore',windowsHide:true});
    } else {
      p.once('dialog', d => d.accept());
      await p.goto(origin+'/link');
    }
    await answer('Yes','Resume remote monitoring');
    await until('same device resumes',async()=> (await snapshot()).online);
    assert.equal((await (await owner.api('devices')).json()).length,1);
    assert.equal((await owner.api('devices/'+device.id,'DELETE')).status(),200);
    await until('active device token revoked',()=>!fs.existsSync(path.join(profile,'device.dpapi')));
    assert.equal((await owner.api('devices/'+device.id)).status(),404);
    console.log('Guest switch persisted across restart. Resumed the same device and verified active credential revocation.');
  } finally {
    await stop();
    const results = await Promise.allSettled(cleanup.map(f=>f()));
    await browser?.close();
    await app?.close();
    if (results.some(r=>r.status==='rejected')) throw Error('Disposable account cleanup failed');
    if (cleanup.length) console.log('Deleted '+cleanup.length+' disposable accounts.');
    if (path.dirname(folder)===os.tmpdir() && path.basename(folder).startsWith('fieldmeter-onboard-'))
      fs.rmSync(folder,{recursive:true,force:true});
  }
}
main().catch(e=>{
  // Playwright navigation errors may contain grant fragments. Never log request bodies, URLs or headers.
  console.error(mode + ' failed at ' + step + ': ' + e.name + ' ' +
    String(e.message).split('\n')[0].replace(/https?:\/\/\S+/g,'[URL]').replace(/\b[A-Fa-f0-9]{32,}\b/g,'[redacted]'));
  process.exitCode=1;
});

