'use strict';
const main = document.querySelector('main'),
  route = location.pathname;
function el(tag, text, cls) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  return node;
}
function add(parent, ...nodes) {
  parent.append(...nodes);
  return parent;
}
function link(text, href, cls) {
  const a = el('a', text, cls);
  a.href = href;
  return a;
}
function button(text, fn, cls) {
  const b = el('button', text, cls);
  b.type = 'button';
  b.onclick = async () => {
    b.disabled = true;
    try {
      await fn();
    } catch (e) {
      notice(e.message, true);
    } finally {
      b.disabled = false;
    }
  };
  return b;
}
const status = el('p', '', 'status');
status.setAttribute('role', 'status');
function notice(message, error = false) {
  status.textContent = message;
  status.className = error ? 'status error' : 'status';
}
function title(text, description) {
  document.title = route === '/' ? 'Fieldmeter - Real-Time PC Hardware Monitor' : text + ' · Fieldmeter';
  main.append(el('h1', text));
  if (description) main.append(el('p', description, 'intro'));
  main.append(status);
}
function panel(heading, description) {
  return add(el('article', null, 'card'), el('h2', heading), el('p', description));
}
function actions(...children) {
  return add(el('div', null, 'actions'), ...children);
}
async function api(path, method = 'GET', body, headers = {}) {
  const res = await fetch('/api/' + path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status });
  return data;
}
function field(form, label, type, autocomplete, value = '') {
  const input = el('input');
  input.type = type;
  input.required = true;
  if (autocomplete) input.autocomplete = autocomplete;
  input.value = value;
  add(form, add(el('label', label), input));
  return input;
}
function submit(form, text, fn) {
  const b = el('button', text);
  b.type = 'submit';
  form.append(b);
  form.onsubmit = async (e) => {
    e.preventDefault();
    b.disabled = true;
    try {
      await fn(e.submitter);
    } catch (err) {
      notice(err.message, true);
    } finally {
      b.disabled = false;
    }
  };
}
async function requireUser() {
  try {
    return await api('me');
  } catch (e) {
    if (e.status === 401) {
      sessionStorage.setItem('return', route);
      location.replace('/login');
    }
    throw e;
  }
}
function next() {
  const dest = sessionStorage.getItem('return');
  sessionStorage.removeItem('return');
  return /^\/(link|account|devices(?:\/[a-f\d-]+)?)$/.test(dest || '') ? dest : '/devices';
}
function authPage(signup) {
  title(
    signup ? 'Create an account' : 'Log in',
    signup ? 'Link your computers to view their hardware from another device.' : null,
  );
  const form = el('form'),
    email = field(form, 'Email', 'email', 'email'),
    pw = field(
      form,
      signup ? 'Password (12–128 characters)' : 'Password',
      'password',
      signup ? 'new-password' : 'current-password',
    );
  pw.maxLength = 128;
  if (signup) pw.minLength = 12;
  submit(form, signup ? 'Create account' : 'Log in', async () => {
    const body = { email: email.value, password: pw.value };
    if (signup) await api('signup', 'POST', body);
    await api('login', 'POST', body);
    location.assign(next());
  });
  main.append(
    form,
    link(signup ? 'Already registered? Log in' : 'Create an account', signup ? '/login' : '/signup'),
  );
}
function landing() {
  title(
    'Your PC, in real time.',
    'Monitor processor load, graphics, memory and storage on Windows. Choose where your readings go.',
  );
  const local = panel(
    'Guest Mode',
    'View hardware on this PC. Readings travel directly from the tray application to this browser.',
  );
  local.append(link('Open Guest Mode', '/guest', 'button primary'));
  const remote = panel(
    'Linked computers',
    'Sign in to monitor your Windows computers from a phone, tablet or another PC.',
  );
  remote.append(actions(link('Log in', '/login', 'button'), link('Create an account', '/signup')));
  main.append(
    add(el('div', null, 'grid'), local, remote),
    actions(link('Download Fieldmeter.exe', '/download'), link('How data is handled', '/privacy')),
  );
}
function privacy() {
  title('Privacy');
  main.append(
    panel(
      'Guest Mode',
      'The Windows app serves readings directly over loopback after you approve the website in the tray. Browser credentials expire after ten minutes. The guest page sends no samples to the account service.',
    ),
    panel(
      'Linked computers',
      'After linking, the server receives device names, hardware models, operating system, memory, storage and sensor readings. It stores account email, password and credential hashes, device inventory and last seen in SQLite. Live history stays in memory for about two minutes.',
    ),
    panel(
      'Access and deletion',
      'Unlink a computer to revoke its token, disconnect viewers and remove its inventory. Delete your account to remove its live database records and sessions. Infrastructure backups may retain older database copies until their retention period ends.',
    ),
    panel(
      'Local information',
      'Local folder and power controls belong to the embedded dashboard. Fieldmeter omits file listings, Windows usernames, addresses and serial numbers from cloud telemetry. Hosting providers process connection addresses to deliver traffic. The app keeps bounded diagnostic event logs on the PC.',
    ),
  );
}
const bridge = 'http://127.0.0.1:47653/v1/';
async function local(path, token, method = 'GET', timeout = 5000, extra = {}) {
  const headers = token ? { Authorization: 'Bearer ' + token, ...extra } : {};
  const r = await fetch(bridge + path, {
    method, headers, mode: 'cors', credentials: 'omit', cache: 'no-store',
    redirect: 'error', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(timeout),
  });
  if (!r.ok) throw Object.assign(new Error('Local connection unavailable'), { status: r.status });
  return r.json();
}
async function onboard(mode, device) {
  const path = 'onboarding/' + mode + '/';
  const until = Date.now() + 180000;
  notice('Waiting for Fieldmeter.exe on this PC. Allow local network access if prompted.');
  while (Date.now() < until) {
    let ticket;
    try { ticket = await local(path + 'challenge', null, 'POST'); }
    catch {
      await new Promise(resolve => setTimeout(resolve, 2000));
      continue;
    }
    if (!/^[A-F0-9]{64}$/.test(ticket.challenge)) break;
    notice(mode === 'guest' ? 'Approve Guest Mode in the Windows prompt.' : 'Connecting to Fieldmeter…');
    try {
      return await local(path + 'claim', ticket.challenge, 'POST', 90000,
        device ? { 'X-Fieldmeter-Device': device } : {});
    } catch { break; }
  }
  throw new Error('Setup did not finish. Run Fieldmeter, check local network permission and try again. You can also choose the mode in the tray.');
}
function downloadApp() {
  const a = link('Download Fieldmeter.exe', '/download');
  a.download = 'Fieldmeter.exe';
  return a;
}
async function accountSetup(user) {
  const result = await onboard('link');
  if (result.code && /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(result.code)) {
    sessionStorage.setItem('linkCode', result.code);
    location.replace('/link');
    return;
  }
  const owned = (await api('devices')).some(row => row.id === result.linked);
  if (!owned) throw new Error('This PC is already linked to another account. Disconnect it in Fieldmeter before linking here.');
  if (result.suspended && confirm('Resume uploads to ' + user.email + '?')) {
    if ((await api('me')).id !== user.id) throw new Error('Account changed. Reload to continue.');
    await onboard('resume', result.linked);
  }
  location.replace('/devices');
}
async function devices() {
  const user = await requireUser();
  title('Your computers');
  const list = el('div');
  const download = downloadApp();
  let detecting = false;
  download.addEventListener('click', async () => {
    if (detecting) return;
    detecting = true;
    try { await accountSetup(user); } catch (e) { notice(e.message, true); }
    finally { detecting = false; }
  });
  main.append(list, actions(download, link('Link a computer', '/link')));
  async function refresh() {
    const rows = await api('devices');
    list.replaceChildren();
    if (!rows.length)
      list.append(
        panel('No linked computers', 'Download and run Fieldmeter on the PC you want to monitor.'),
      );
    for (const row of rows) {
      const card = el('article', null, 'card device');
      const state = el('p', deviceStatus(row));
      state.dataset.deviceStatus = row.id;
      card.append(link(row.name, '/devices/' + row.id), state);
      const input = el('input');
      input.value = row.name;
      input.maxLength = 64;
      input.setAttribute('aria-label', 'Computer name');
      card.append(
        input,
        actions(
          button('Rename', async () => {
            await api('devices/' + row.id, 'PATCH', { name: input.value });
            await refresh();
          }),
          button(
            'Unlink',
            async () => {
              if (confirm('Unlink ' + row.name + ' and revoke its access?')) {
                await api('devices/' + row.id, 'DELETE');
                await refresh();
              }
            },
            'danger',
          ),
        ),
      );
      list.append(card);
    }
  }
  function deviceStatus(row) {
    return (row.online ? 'Online' : 'Offline') + ' · Last seen ' + date(row.last_seen);
  }
  await refresh();
  main.append(button('Refresh status', refresh));
  let checking = false;
  setInterval(async () => {
    if (checking || document.hidden) return;
    checking = true;
    try {
      const rows = new Map((await api('devices')).map(row => [row.id, row]));
      const states = list.querySelectorAll('[data-device-status]');
      for (const state of states) {
        const row = rows.get(state.dataset.deviceStatus);
        if (row) state.textContent = deviceStatus(row);
      }
      // Refresh the list if devices change elsewhere, without interrupting edits.
      const changed = states.length !== rows.size ||
        Array.from(states).some(state => !rows.has(state.dataset.deviceStatus));
      if (changed && !list.contains(document.activeElement) &&
          !list.querySelector('button:disabled')) await refresh();
    } catch (e) {
      if (e.status === 401) location.replace('/login');
    } finally {
      checking = false;
    }
  }, 5000);
}
async function linking() {
  if (location.hash) {
    sessionStorage.setItem('linkCode', location.hash.slice(1));
    history.replaceState(null, '', '/link');
  }
  const user = await requireUser();
  title(
    'Link a computer',
    'Link to ' + user.email + '. Compare the code with the Windows notification on this PC before approving.',
  );
  const form = el('form'),
    code = field(form, 'Pairing code', 'text', 'off', sessionStorage.getItem('linkCode') || ''),
    name = field(form, 'Computer name', 'text', 'off', 'My PC');
  code.maxLength = 9;
  name.maxLength = 64;
  async function decide(choice) {
    await api('link/' + choice, 'POST', { userCode: code.value.trim().toUpperCase(), name: name.value }, { 'X-Fieldmeter-Account': String(user.id) });
    sessionStorage.removeItem('linkCode');
    form.remove();
    notice(
      choice === 'approve' ? 'Approved. The PC will connect after its next poll.' : 'Request denied.',
    );
    if (choice === 'approve') location.replace('/devices');
    else main.append(link('View computers', '/devices'));
  }
  submit(form, 'Approve computer', () => decide('approve'));
  form.append(button('Deny', () => decide('deny')));
  main.append(form);
  if (!code.value) {
    main.append(actions(downloadApp(), button('Try setup again', () => location.reload())));
    try { await accountSetup(user); } catch (e) { notice(e.message, true); }
  }
}
async function account() {
  const user = await requireUser();
  title('Account settings', user.email);
  const form = el('form');
  form.append(el('h2', 'Change password'));
  const old = field(form, 'Current password', 'password', 'current-password'),
    fresh = field(form, 'New password', 'password', 'new-password');
  fresh.minLength = 12;
  fresh.maxLength = 128;
  submit(form, 'Change password', async () => {
    await api('account/password', 'POST', { currentPassword: old.value, newPassword: fresh.value });
    location.replace('/login');
  });
  const deletion = el('form');
  deletion.append(
    el('h2', 'Delete account'),
    el('p', 'This removes your sessions, linked computers and account records.'),
  );
  const confirmPw = field(deletion, 'Confirm password', 'password', 'current-password');
  submit(deletion, 'Delete account', async () => {
    if (confirm('Permanently delete your Fieldmeter account?')) {
      await api('account', 'DELETE', { currentPassword: confirmPw.value });
      location.replace('/');
    }
  });
  main.append(
    actions(
      link('Manage computers', '/devices'),
      button('Log out', async () => {
        await api('logout', 'POST');
        location.replace('/');
      }),
    ),
    form,
    deletion,
  );
}
const date = (t) => (t ? new Date(t).toLocaleString() : 'Never');
const num = (v, unit = '', factor = 1) =>
  v == null
    ? 'N/A'
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(v / factor) + unit;
function details(label, rows) {
  const card = el('article', null, 'panel'),
    dl = el('dl');
  for (const [key, value] of rows) dl.append(el('dt', key), el('dd', value ?? 'N/A'));
  return add(card, el('h2', label), dl);
}
function monitor() {
  const metrics = el('div', null, 'grid'),
    more = el('div'),
    canvas = el('canvas'),
    time = el('p');
  canvas.setAttribute('aria-label', 'CPU, first GPU and RAM utilization over the last two minutes');
  canvas.setAttribute('role', 'img');
  const chart = add(
    el('article', null, 'panel'),
    el('h2', 'Utilization · last 2 minutes'),
    el('p', 'CPU · mint    /    GPU · amber    /    RAM · violet', 'legend'),
    canvas,
  );
  main.append(time, metrics, chart, more);
  function render(rows, inventory) {
    const s = rows.at(-1);
    metrics.replaceChildren();
    more.replaceChildren();
    time.textContent = s ? 'Last sample ' + date(s.ts) : 'Waiting for a hardware sample.';
    const value = (label, text) => add(el('div', null, 'card'), el('small', label), el('strong', text));
    metrics.append(
      value('Processor', num(s?.cpu, '%')),
      value('Graphics · first adapter', num(s?.gpus[0]?.load, '%')),
      value('Memory', num(s?.load, '%')),
    );
    const w = canvas.clientWidth || 640,
      h = 160,
      r = devicePixelRatio || 1;
    canvas.width = w * r;
    canvas.height = h * r;
    const g = canvas.getContext('2d');
    g.scale(r, r);
    g.strokeStyle = '#344041';
    for (let i = 0; i <= 4; i++) {
      g.beginPath();
      g.moveTo(0, (i * (h - 1)) / 4);
      g.lineTo(w, (i * (h - 1)) / 4);
      g.stroke();
    }
    for (const [color, get] of [
      ['#92ddca', (s) => s.cpu],
      ['#edbc85', (s) => s.gpus[0]?.load],
      ['#bab7ff', (s) => s.load],
    ]) {
      g.beginPath();
      g.strokeStyle = color;
      g.lineWidth = 2;
      let prev = null;
      for (const item of rows) {
        const v = get(item);
        if (v == null) {
          prev = null;
          continue;
        }
        const x = w * (1 - (s.ts - item.ts) / 120000),
          y = (h - 2) * (1 - v / 100);
        if (prev == null || item.ts - prev > 5000) g.moveTo(x, y);
        else g.lineTo(x, y);
        prev = item.ts;
      }
      g.stroke();
    }
    if (inventory)
      more.append(
        details(
          'Hardware',
          [
            ['Processor', inventory.cpu.join(', ')],
            ['Graphics', inventory.graphics.join(', ')],
            ['Motherboard', inventory.board],
            ['BIOS', inventory.bios],
            ['Windows', inventory.os],
            ['Memory speed', inventory.memorySpeedMTs.map((v) => num(v, ' MT/s')).join(', ')],
            ['Disk models', inventory.disks.join(', ')],
          ].map(([k, v]) => [k, v || 'N/A']),
        ),
      );
    if (!s) return;
    more.append(
      details('Sensors', [
        ['Memory used / total', num(s.used, ' GiB', 2 ** 30) + ' / ' + num(s.total, ' GiB', 2 ** 30)],
        ['CPU frequency', num(s.cpuMHz, ' MHz')],
        ['CPU temperature / power', num(s.cpuC, ' °C') + ' / ' + num(s.cpuW, ' W')],
        ['Logical processors', s.cores.map((v) => num(v, '%')).join(' · ') || 'N/A'],
        ['Uptime', num(s.uptimeS, ' h', 3600)],
        ['Network receive / send', num(s.rxBps, ' KiB/s', 1024) + ' / ' + num(s.txBps, ' KiB/s', 1024)],
        ['Disk read / write', num(s.readBps, ' KiB/s', 1024) + ' / ' + num(s.writeBps, ' KiB/s', 1024)],
        ['Fans', s.fansRpm.map((v) => num(v, ' RPM')).join(', ') || 'N/A'],
      ]),
    );
    for (const gpu of s.gpus)
      more.append(
        details(gpu.name, [
          ['Utilization', num(gpu.load, '%')],
          ['Temperature', num(gpu.tempC, ' °C')],
          ['Frequency', num(gpu.clockMHz, ' MHz')],
          ['Power', num(gpu.powerW, ' W')],
          ['VRAM used / total', num(gpu.vramMiB, ' MiB') + ' / ' + num(gpu.vramTotalMiB, ' MiB')],
        ]),
      );
    more.append(
      details('Storage', [
        ...s.volumes.map((v) => [
          v.letter,
          num(v.free, ' GiB', 2 ** 30) +
            ' free of ' +
            num(v.size, ' GiB', 2 ** 30) +
            ' · ' +
            num(v.size ? 100 * (1 - v.free / v.size) : null, '% used'),
        ]),
        ...s.drives.map((d) => [
          'Physical disk ' + num(d.index),
          (d.health || 'N/A') + ' · ' + num(d.tempC, ' °C'),
        ]),
      ]),
    );
  }
  render([], null);
  return render;
}
async function guest() {
  let grant = location.hash.slice(1);
  if (grant) history.replaceState(null, '', '/guest');
  title(
    'Guest dashboard',
    'Run Fieldmeter.exe on this PC and approve ten minutes of local access in the Windows prompt.',
  );
  main.append(
    actions(downloadApp(), button('Reconnect', () => location.reload())),
    el(
      'p',
      'If the browser blocks local access, choose Open Fieldmeter in the tray for the embedded dashboard.',
    ),
  );
  const render = monitor();
  if (!grant) ({ grant } = await onboard('guest'));
  const { token } = await local('session', grant, 'POST');
  let rows = [];
  async function refresh() {
    try {
      const v = await local('sample', token);
      if (v.sample.ts !== rows.at(-1)?.ts) rows.push(v.sample);
      rows = rows.filter((r) => Date.now() - r.ts <= 120000);
      render(rows, v.inventory);
      notice('Connected locally');
    } catch (e) {
      if ([401, 403].includes(e.status)) {
        notice('Session ended. Select Reconnect to approve another ten minutes.', true);
        return;
      }
      notice('Disconnected or paused · retrying locally', true);
    }
    setTimeout(refresh, 1500);
  }
  await refresh();
}
async function dashboard() {
  await requireUser();
  const id = route.split('/')[2];
  const initial = await api('devices/' + id);
  title(initial.name);
  const render = monitor();
  let rows = initial.history.length ? initial.history : initial.latest ? [initial.latest] : [],
    inventory = initial.inventory,
    delay = 1000;
  function update(online) {
    notice(online ? 'Online' : 'Offline');
    render(rows, inventory);
  }
  update(initial.online);
  function connect() {
    const ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/view/' + id);
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      delay = 1000;
      if (m.type === 'snapshot') {
        rows = m.history.length ? m.history : m.latest ? [m.latest] : [];
        inventory = m.inventory;
        update(m.online);
      }
      if (m.type === 'status') {
        update(m.online);
      }
      if (m.type === 'inventory') {
        inventory = m.inventory;
        render(rows, inventory);
      }
      if (m.type === 'sample') {
        rows.push(m);
        rows = rows.filter((s) => s.ts >= m.ts - 120000);
        update(true);
      }
    };
    ws.onclose = async (e) => {
      notice('Disconnected · checking access', true);
      try {
        const s = await api('devices/' + id);
        rows = s.history;
        inventory = s.inventory;
        render(rows, inventory);
      } catch (err) {
        if ([401, 404].includes(err.status)) {
          main.replaceChildren();
          title('Access ended');
          main.append(link('Your computers', '/devices'));
          return;
        }
      }
      setTimeout(connect, delay + Math.random() * 500);
      delay = Math.min(delay * 2, 30000);
    };
  }
  connect();
}
(async () => {
  if (route === '/') landing();
  else if (route === '/signup' || route === '/login') authPage(route === '/signup');
  else if (route === '/privacy') privacy();
  else if (route === '/guest') await guest();
  else if (route === '/account') await account();
  else if (route === '/devices') await devices();
  else if (route === '/link') await linking();
  else await dashboard();
})().catch((e) =>
  notice(
    route === '/guest'
      ? 'Unable to connect locally. Check browser permission and open Guest Mode from the tray again.'
      : e.message,
    true,
  ),
);

