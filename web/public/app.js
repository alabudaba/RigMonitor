'use strict';
const main = document.querySelector('main'),
  route = location.pathname;
const pageKey = route === '/' ? 'home' : route.startsWith('/devices') || route === '/link' ? 'devices' : ['/login','/signup'].includes(route) ? 'account' : route.slice(1);
document.querySelector('[data-nav="' + (['home','guest','devices','account','privacy'].includes(pageKey)?pageKey:'home') + '"]').setAttribute('aria-current','page');
document.querySelector('.skip').addEventListener('click', e => { e.preventDefault(); main.focus(); });
main.append(el('p','Loading workspace…','status loading-initial'));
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
  if (status.textContent !== message) status.textContent = message;
  status.className = 'status' + (error ? ' error' : /^(Online|Connected locally)$/.test(message) ? ' live' : message === 'Offline' ? ' offline' : '');
  if (!status.isConnected) { main.querySelector('.loading-initial')?.remove(); main.prepend(status); }
}
const commandActions = new Map();
function installCommandMenu(){
  const trigger=button('⌕  Quick actions',()=>open(),'command-trigger');
  trigger.append(el('kbd','Ctrl K'));document.querySelector('.topbar').append(trigger);
  const dialog=el('dialog',null,'command-dialog');dialog.setAttribute('aria-label','Quick actions');
  const search=el('input');search.type='search';search.placeholder='Search pages and actions…';search.setAttribute('aria-label','Search actions');
  const results=el('div',null,'command-results');let matches=[],active=0;
  const close=button('Esc',()=>dialog.close(),'key-button');
  dialog.append(add(el('div',null,'command-head'),el('span','⌕'),search,close),results,add(el('div',null,'command-foot'),el('span','↑ ↓ Navigate'),el('span','↵ Open'),el('span','Esc Close')));document.body.append(dialog);
  function options(){return [...Array.from(document.querySelectorAll('nav a[data-nav]:not([hidden])')).map(a=>({name:a.textContent.trim(),desc:'Navigate',run:()=>location.assign(a.getAttribute('href'))})),...Array.from(commandActions.values())];}
  function draw(reset=true){if(reset){active=0;matches=options().filter(x=>(x.name+' '+x.desc).toLowerCase().includes(search.value.toLowerCase().trim()));}results.replaceChildren();if(!matches.length){results.append(el('p','No matching actions.','command-empty'));return;}matches.forEach((item,i)=>{const b=button('',()=>run(i),'command-item');b.append(add(el('span'),el('strong',item.name),el('small',item.desc)),el('span','↗'));b.classList.toggle('chosen',i===active);results.append(b);});results.children[active]?.scrollIntoView({block:'nearest'});}
  function run(i){const item=matches[i];if(!item)return;dialog.close();item.run();}
  function open(){if(dialog.open)return;search.value='';dialog.showModal();draw();search.focus();}
  search.addEventListener('input',()=>draw());dialog.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();active=Math.max(0,Math.min(matches.length-1,active+(e.key==='ArrowDown'?1:-1)));draw(false);search.focus();}else if(e.key==='Enter'&&document.activeElement===search){e.preventDefault();run(active);}});
  dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
  document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();dialog.open?dialog.close():open();}});
}
installCommandMenu();
function title(text, description) {
  document.title = route === '/' ? 'RigMonitor - Real-Time PC Hardware Monitor' : text + ' · RigMonitor';
  main.querySelector('.loading-initial')?.remove();
  document.getElementById('breadcrumb').textContent = text;
  const head = add(el('div',null,'page-head'), el('p',route === '/guest'?'LOCAL / PRIVATE SESSION':route.startsWith('/devices/')?'REMOTE / LINKED DEVICE':route === '/privacy'?'YOUR DATA':route === '/link'?'DEVICE AUTHORIZATION':'RIGMONITOR / WORKSPACE','eyebrow'),el('h1',text));
  if(description) head.append(el('p',description,'intro'));
  main.append(head,status);
}
function panel(heading, description) {
  return add(el('article', null, 'card'), el('h2', heading), el('p', description));
}
function actions(...children) {
  return add(el('div', null, 'actions'), ...children);
}
async function api(path, method = 'GET', body, headers = {}) {
  if (route === '/guest') throw new Error('Account service unavailable in Guest Mode');
  const res = await fetch('/api/' + path, {
    method,
    credentials: 'same-origin',
    cache: 'no-store',
    headers: body ? { 'Content-Type': 'application/json', ...headers } : headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let data;
  try { data = await res.json(); } catch { throw Object.assign(new Error('The service returned an unexpected response. Please retry.'), {status:res.status}); }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Request failed'), { status: res.status });
  return data;
}
function field(form, label, type, autocomplete, value = '') {
  const input = el('input');
  input.type = type;
  input.required = true;
  if (autocomplete) input.autocomplete = autocomplete;
  input.value = value;
  const labelNode=el('label',label);
  if(type==='password'){
    const toggle=button('Show',()=>{const show=input.type==='password';input.type=show?'text':'password';toggle.textContent=show?'Hide':'Show';toggle.setAttribute('aria-pressed',String(show));},'password-toggle');toggle.setAttribute('aria-label','Show or hide '+label.toLowerCase());toggle.setAttribute('aria-pressed','false');
    labelNode.append(input);const wrap=add(el('div',null,'password-field'),labelNode,toggle);form.append(wrap);
  }else add(form,add(labelNode,input));
  return input;
}
function submit(form, text, fn) {
  const b = el('button', text);
  b.type = 'submit';
  form.append(b);
  form.onsubmit = async (e) => {
    e.preventDefault();
    b.disabled = true; b.classList.add('is-busy'); form.setAttribute('aria-busy','true');
    try {
      await fn(e.submitter);
    } catch (err) {
      notice(err.message, true);
    } finally {
      b.disabled = false; b.classList.remove('is-busy'); form.removeAttribute('aria-busy');
    }
  };
}
async function requireUser() {
  try {
    const user = await api('me');
    document.querySelector('[data-nav="guest"]')?.remove();
    return user;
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
    const destination = next();
    // A successful Guest session explicitly suspended cloud uploads. Switch back
    // through the existing owner-checked, consent-based setup only in this tab.
    const returningFromGuest = sessionStorage.getItem('rigmonitor-local-guest') === '1';
    sessionStorage.removeItem('rigmonitor-local-guest');
    location.assign(returningFromGuest && destination === '/devices' ? '/link' : destination);
  });
  const aside = panel('Your hardware. Your access.', 'Link only computers you authorize in the Windows application. View your live readings from any signed-in browser.');
  aside.classList.add('auth-aside');
  aside.append(steps([['Connect a PC','Run the Windows application (currently Fieldmeter.exe).'],['Approve the link','Compare the pairing code and confirm your account.'],['Open your dashboard','See live hardware statistics from another device.']]));
  form.append(link(signup ? 'Already registered? Log in' : 'Create an account', signup ? '/login' : '/signup','auth-switch'));
  main.append(add(el('div',null,'auth-layout'),form,aside));
}
function steps(items){const wrap=el('div',null,'steps');items.forEach(([h,p],i)=>wrap.append(add(el('div',null,'step'),el('b',String(i+1)),add(el('div'),el('strong',h),el('p',p)))));return wrap;}
function landing() {
  main.querySelector('.loading-initial')?.remove();
  const hero=el('section',null,'hero');
  const copy=add(el('div'),el('p','PRECISION TELEMETRY / WINDOWS','eyebrow'),el('h1','Know your machine.'),el('p','A clear view of your PC, wherever you are. Follow processor, graphics, memory and storage activity as it happens.','intro'),actions(link('Open Guest Mode','/guest','button primary'),link('Sign in','/login','button')));
  const visual=el('div',null,'hero-visual');
  visual.append(add(el('div',null,'preview-head'),el('h3','System overview'),el('small','ILLUSTRATIVE PREVIEW')));
  const preview=el('div',null,'preview-metrics');for(const [k,v,cls] of [['CPU',42,'cpu'],['GPU',68,'gpu'],['RAM',36,'ram']]){const ring=svgNode('svg',{viewBox:'0 0 104 104',class:'gauge-svg','aria-hidden':'true'});ring.append(svgNode('circle',{cx:52,cy:52,r:43,class:'gauge-track'}),svgNode('circle',{cx:52,cy:52,r:43,pathLength:100,class:'gauge-arc','stroke-dasharray':'100','stroke-dashoffset':100-v}));preview.append(add(el('div',null,'preview-stat '+cls),el('small',k),add(el('div',null,'gauge'),ring,add(el('div',null,'gauge-value'),el('strong',v+'%')))));}visual.append(preview);
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 420 160');svg.setAttribute('class','preview-chart');svg.setAttribute('aria-hidden','true');
  function path(d,stroke,width){const p=document.createElementNS(svg.namespaceURI,'path');p.setAttribute('d',d);p.setAttribute('stroke',stroke);p.setAttribute('stroke-width',width);p.setAttribute('fill','none');svg.append(p);}
  for(let y=15;y<=150;y+=34)path('M0 '+y+'H420','#28313b','1');for(let x=0;x<=420;x+=70)path('M'+x+' 15V151','#222830','1');
  path('M0 87L20 90 40 76 60 84 80 52 100 67 120 62 140 72 160 49 180 68 200 77 220 51 240 72 260 58 280 62 300 79 320 73 340 83 360 68 380 71 400 83 420 87','#35d9ff','2');
  path('M0 68L20 52 40 59 60 39 80 58 100 38 120 34 140 44 160 25 180 45 200 51 220 39 240 45 260 58 280 32 300 39 320 49 340 34 360 42 380 39 400 52 420 56','#a080ff','2');
  path('M0 112L40 111 80 116 120 105 160 106 200 105 240 107 280 103 320 108 360 106 400 109 420 108','#ff559f','2');visual.append(svg,el('p','Example data · not readings from your device','secondary-note'));
  copy.prepend(el('span','RG  /  REAL-TIME PC MONITORING','hero-chip'));hero.append(copy,visual);main.append(hero,status,el('h2','Choose how to connect','section-label'));
  const localCard=panel('Guest mode','View this PC directly in your browser. No account needed. Your hardware samples remain on this PC.');localCard.classList.add('mode-card');localCard.prepend(el('span','01 / LOCAL CONNECTION','mode-number'));localCard.append(actions(link('Open Guest Mode','/guest','button primary')));
  const remote=panel('Linked computers','Monitor authorized Windows computers from your phone, tablet or another PC. Sign in to link and manage devices.');remote.classList.add('mode-card');remote.prepend(el('span','02 / REMOTE CONNECTION','mode-number'));remote.append(actions(link('Create an account','/signup','button'),link('Log in','/login')));
  main.append(add(el('div',null,'mode-grid'),localCard,remote),add(el('div',null,'access-note'),downloadApp(),el('span','Public distribution is subject to approval.'),link('How data is handled','/privacy')));
}
function privacy() {
  title('Privacy & data','How RigMonitor handles your local and linked hardware readings.');
  main.append(add(el('div',null,'privacy-grid'),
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
      'Local folder and power controls belong to the embedded dashboard. RigMonitor omits file listings, Windows usernames, addresses and serial numbers from cloud telemetry. Hosting providers process connection addresses to deliver traffic. The app keeps bounded diagnostic event logs on the PC.',
    ),
  ));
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
    notice(mode === 'guest' ? 'Approve Guest Mode in the Windows prompt.' : 'Connecting to RigMonitor…');
    try {
      return await local(path + 'claim', ticket.challenge, 'POST', 90000,
        device ? { 'X-Fieldmeter-Device': device } : {});
    } catch { break; }
  }
  throw new Error('Setup did not finish. Run the Windows app (Fieldmeter.exe), check local network permission and try again. You can also choose the mode in the tray.');
}
function downloadApp() {
  const a = link('Download RigMonitor for Windows', '/download');
  a.download = 'Fieldmeter.exe';
  a.dataset.filename = 'Fieldmeter.exe';
  a.title = 'The current Windows app is named Fieldmeter.exe. Public distribution requires approval.';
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
  if (!owned) throw new Error('This PC is already linked to another account. Disconnect it in the Windows app before linking here.');
  if (result.suspended && confirm('Resume uploads to ' + user.email + '?')) {
    if ((await api('me')).id !== user.id) throw new Error('Account changed. Reload to continue.');
    await onboard('resume', result.linked);
  }
  sessionStorage.removeItem('rigmonitor-local-guest');
  location.replace('/devices');
}
async function devices() {
  const user = await requireUser();
  title('Your computers');
  const list = el('div',null,'device-grid');
  const count = el('span','Loading computers…','device-count');
  const download = downloadApp();
  let detecting = false;
  download.addEventListener('click', async () => {
    if (detecting) return;
    detecting = true;
    try { await accountSetup(user); } catch (e) { notice(e.message, true); }
    finally { detecting = false; }
  });
  const search=el('input',null,'device-search');search.type='search';search.placeholder='Find a computer…';search.setAttribute('aria-label','Find a computer');
  const filter=el('select',null,'device-filter');filter.setAttribute('aria-label','Filter computer status');for(const name of ['All statuses','Online','Offline'])filter.append(el('option',name));
  const noMatch=el('p','No computers match your filters.','filter-empty');noMatch.hidden=true;
  function filterDevices(){let total=0,shown=0;for(const card of list.querySelectorAll('.device')){total++;const online=card.querySelector('.device-state').classList.contains('online');const visible=card.querySelector('.device-name').textContent.toLowerCase().includes(search.value.toLowerCase().trim())&&(filter.value==='All statuses'||(filter.value==='Online')===online);card.hidden=!visible;if(visible)shown++;}noMatch.hidden=!total||!!shown;}
  search.addEventListener('input',filterDevices);filter.addEventListener('change',filterDevices);
  main.append(add(el('div',null,'device-tools'),count,link('Link a computer','/link','button primary'),download,button('Refresh status',refresh)),add(el('div',null,'filter-tools'),search,filter),list,noMatch);
  async function refresh() {
    const rows = await api('devices');
    count.textContent = rows.length + ' computer' + (rows.length===1?'':'s') + ' · ' + rows.filter(r=>r.online).length + ' online';
    list.replaceChildren();
    if (!rows.length)
      list.append(
        add(Object.assign(panel('No linked computers', 'Run the Windows app on the PC you want to monitor, then approve the pairing request.'),{className:'card empty'}),actions(link('Link your first computer','/link','button primary'))),
      );
    for (const row of rows) {
      const card = el('article', null, 'card device');
      const state = el('p', deviceStatus(row),'device-state'+(row.online?' online':''));
      state.dataset.deviceStatus = row.id;
      card.append(el('span','▣','device-icon'),link(row.name, '/devices/' + row.id,'device-name'), state);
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
    filterDevices();
  }
  function deviceStatus(row) {
    return (row.online ? 'Online' : 'Offline') + ' · Last seen ' + date(row.last_seen);
  }
  await refresh();
  let checking = false;
  setInterval(async () => {
    if (checking || document.hidden) return;
    checking = true;
    try {
      const rows = new Map((await api('devices')).map(row => [row.id, row]));
      if(status.textContent==='Unable to refresh device status. Retrying…') notice('');
      count.textContent = rows.size+' computer'+(rows.size===1?'':'s')+' · '+Array.from(rows.values()).filter(r=>r.online).length+' online';
      const states = list.querySelectorAll('[data-device-status]');
      for (const state of states) {
        const row = rows.get(state.dataset.deviceStatus);
        if (row) {state.textContent = deviceStatus(row);state.classList.toggle('online',row.online);}
      }
      filterDevices();
      // Refresh the list if devices change elsewhere, without interrupting edits.
      const changed = states.length !== rows.size ||
        Array.from(states).some(state => !rows.has(state.dataset.deviceStatus));
      if (changed && !list.contains(document.activeElement) &&
          !list.querySelector('button:disabled')) await refresh();
    } catch (e) {
      if (e.status === 401) location.replace('/login'); else notice('Unable to refresh device status. Retrying…',true);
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
  form.classList.add('pairing');
  code.maxLength = 9;
  code.autocapitalize = 'characters';
  code.spellcheck = false;
  name.maxLength = 64;
  async function decide(choice) {
    await api('link/' + choice, 'POST', { userCode: code.value.trim().toUpperCase(), name: name.value }, { 'X-Fieldmeter-Account': String(user.id) });
    sessionStorage.removeItem('linkCode');
    form.remove();
    notice(
      choice === 'approve' ? 'Approved. The PC will connect after its next poll.' : 'Request denied.',
    );
    if (choice === 'approve') {
      sessionStorage.removeItem('rigmonitor-local-guest');
      location.replace('/devices');
    }
    else main.append(link('View computers', '/devices'));
  }
  submit(form, 'Approve computer', () => decide('approve'));
  form.append(button('Deny', () => decide('deny')));
  const guide=panel('Verify the request','Only approve a computer you recognize. Check the code in the Windows notification before continuing.');
  guide.append(steps([['Run the Windows app','Open Fieldmeter.exe from your PC.'],['Compare pairing codes','The short code expires after ten minutes.'],['Approve or deny','The choice applies to the account shown above.']]));
  main.append(add(el('div',null,'auth-layout'),form,guide));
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
  const deletion = el('form',null,'danger-zone');
  deletion.append(
    el('h2', 'Delete account'),
    el('p', 'This removes your sessions, linked computers and account records.'),
  );
  const confirmPw = field(deletion, 'Confirm password', 'password', 'current-password');
  submit(deletion, 'Delete account', async () => {
    if (confirm('Permanently delete your RigMonitor account?')) {
      await api('account', 'DELETE', { currentPassword: confirmPw.value });
      location.replace('/');
    }
  });
  main.append(
    actions(
      link('Manage computers', '/devices'),
      button('Log out', async () => {
        await api('logout', 'POST');
        sessionStorage.removeItem('return');
        sessionStorage.removeItem('linkCode');
        // Signing out is a browser-session action, not a change to PC monitoring.
        location.replace('/login');
      }),
    ),
    add(el('div',null,'settings-grid'),form,deletion),
  );
}
const date = (t) => (t ? new Date(t).toLocaleString() : 'Never');
const num = (v, unit = '', factor = 1) =>
  v == null
    ? 'N/A'
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(v / factor) + unit;
function svgNode(tag,attrs){const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs||{}))n.setAttribute(k,String(v));return n;}
function sparkline(path,samples,get,min,max){const data=samples.slice(-30);let prev=null,d='';const end=data.at(-1)?.ts??0,start=end-43500;for(const row of data){const v=get(row);if(!Number.isFinite(v)){prev=null;continue;}const x=2+156*Math.max(0,Math.min(1,(row.ts-start)/43500)),y=30-28*Math.max(0,Math.min(1,(v-min)/Math.max(1,max-min)));d+=(prev===null||row.ts-prev>5000?'M':'L')+x.toFixed(2)+' '+y.toFixed(2)+' ';prev=row.ts;}path.setAttribute('d',d);}
function monitor() {
  main.classList.add('monitor-page');
  const root = el('section', null, 'monitor');
  const time = el('span', 'Waiting for hardware samples', 'sample-time');
  const overview = add(el('div', null, 'monitor-section'), add(el('div', null, 'monitor-top'), el('h2', 'Live overview'), time));
  const metrics = el('div', null, 'metric-grid');
  const cards = [ ['CPU utilization','CPU','cpu'], ['GPU utilization','GPU','gpu'], ['Memory usage','RAM','ram'], ['CPU temperature','TEMP','temp'] ].map(([label, tag, cls],i) => {
    const val = el('strong', '—'), sub = el('p', 'Awaiting sample', 'metric-sub');
    const ring=svgNode('svg',{viewBox:'0 0 104 104','aria-hidden':'true',class:'gauge-svg'});
    ring.append(svgNode('circle',{cx:52,cy:52,r:43,class:'gauge-track'}));
    const arc=svgNode('circle',{cx:52,cy:52,r:43,pathLength:100,class:'gauge-arc','stroke-dasharray':'100','stroke-dashoffset':'100'});ring.append(arc);
    const gauge=add(el('div',null,'gauge'),ring,add(el('div',null,'gauge-value'),val,el('small',i===3?'CPU sensor':'utilization')));
    if(i===3) {arc.setAttribute('class','gauge-arc thermal-arc');arc.setAttribute('stroke-dasharray','3 3');arc.setAttribute('stroke-dashoffset','0');}
    const spark=svgNode('svg',{viewBox:'0 0 160 32',preserveAspectRatio:'none','aria-hidden':'true',class:'metric-spark'});
    const sparkPath=svgNode('path',{class:'spark-path',fill:'none'});spark.append(sparkPath);
    const jump=button(tag+' ↗',()=>{group.value=i===3?'Temperature':'Utilization';hoverTs=null;pinned=false;hiddenSeries.clear();setLegend();schedule();chart.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});},'metric-jump');jump.setAttribute('aria-label','View '+label+' chart');
    const card=add(el('article',null,'card metric '+cls),add(el('div',null,'metric-head'),el('small',label),jump),gauge,sub,spark);spark.append(svgNode('title',{}));spark.lastChild.textContent='Recent samples · approximately 45 seconds';
    metrics.append(card);return {val,sub,arc,sparkPath,card};
  });
  overview.append(metrics);
  const chart = el('article', null, 'panel chart-card');
  const group = el('select'); group.setAttribute('aria-label','Chart metric');
  const palettes = ['#35d9ff','#a080ff','#ff559f','#ffb568'];
  const modes = {
    'Utilization': {unit:'%', min:0, max:100, series:[['CPU',s=>s.cpu],['GPU 1',s=>s.gpus[0]?.load],['RAM',s=>s.load]]},
    'Temperature': {unit:'°C', series:[['CPU',s=>s.cpuC],['GPU 1',s=>s.gpus[0]?.tempC]]},
    'Power': {unit:' W',min:0, series:[['CPU',s=>s.cpuW],['GPU 1',s=>s.gpus[0]?.powerW]]},
    'Clock speed': {unit:' MHz',min:0, series:[['CPU',s=>s.cpuMHz],['GPU 1',s=>s.gpus[0]?.clockMHz]]},
    'Network': {unit:' KiB/s',min:0, series:[['Receive',s=>s.rxBps==null?null:s.rxBps/1024],['Send',s=>s.txBps==null?null:s.txBps/1024]]},
    'Disk activity': {unit:' KiB/s',min:0, series:[['Read',s=>s.readBps==null?null:s.readBps/1024],['Write',s=>s.writeBps==null?null:s.writeBps/1024]]},
    'Memory': {unit:' GiB',min:0, series:[['RAM used',s=>s.used==null?null:s.used/2**30],['GPU 1 VRAM',s=>s.gpus[0]?.vramMiB==null?null:s.gpus[0].vramMiB/1024]]},
    'Fans': {unit:' RPM',min:0, series:[['Fan 1',s=>s.fansRpm[0]],['Fan 2',s=>s.fansRpm[1]],['Fan 3',s=>s.fansRpm[2]],['Fan 4',s=>s.fansRpm[3]]]}
  };
  for (const k of Object.keys(modes)) group.append(el('option',k));
  const ranges = el('div',null,'seg'); ranges.setAttribute('aria-label','Time range');
  let duration = 120000, rows = [], inv = null, hoverTs = null, frame = 0, chartState = null, pinned = false;
  const hiddenSeries=new Set();let summaryKey='';
  for (const seconds of [30,60,120]) {
    const b = button(seconds===120?'2 min':seconds+' s',()=>{duration=seconds*1000;hoverTs=null;pinned=false;for(const item of ranges.children)item.setAttribute('aria-pressed',String(item===b));schedule();});
    b.setAttribute('aria-pressed',String(seconds===120));ranges.append(b);
  }
  const legend = el('div',null,'chart-legend'), canvas = el('canvas'), empty = add(el('div',null,'chart-empty'),el('span','No samples yet'));
  canvas.tabIndex=0; canvas.setAttribute('aria-label','Live history chart. Use left and right arrow keys to inspect samples, Enter to pin, Escape to return to latest.');canvas.setAttribute('role','img');
  const readout = el('div',null,'chart-readout');
  const summary=el('div',null,'chart-summary');
  const inspect=el('span','Hover or tap chart to inspect','inspect-hint');
  const live=button('↻  Latest',()=>{pinned=false;hoverTs=null;schedule();},'chart-tool');
  const expand=button('⛶  Expand',()=>{const wide=chart.classList.toggle('chart-expanded');expand.textContent=wide?'⛶  Restore':'⛶  Expand';expand.setAttribute('aria-pressed',String(wide));schedule();},'chart-tool');expand.setAttribute('aria-pressed','false');
  const toolbar=add(el('div',null,'chart-toolbar'),inspect,live,expand);
  chart.append(add(el('div',null,'chart-head'),add(el('div'),el('h2','Sensor history'),el('p','Rolling window · select a metric or inspect any sample')),add(el('div',null,'chart-controls'),group,ranges)),toolbar,legend,add(el('div',null,'plot'),canvas,empty),readout,summary);
  const pulse=el('article',null,'panel pulse-card');
  pulse.append(add(el('div',null,'pulse-title'),el('h2','Activity pulse'),el('span','LAST 12 SAMPLES','metric-index')),el('p','CPU and GPU utilization · 0–100%','secondary-note'));
  const bars=el('div',null,'pulse-bars'), barPairs=[];
  for(let i=0;i<12;i++){const cpu=el('i',null,'pulse-bar cpu'),gpu=el('i',null,'pulse-bar gpu');const slot=button('',()=>{const sample=rows.slice(-12)[i-(12-Math.min(12,rows.length))];if(!sample)return;group.value='Utilization';hiddenSeries.clear();setLegend();hoverTs=sample.ts;pinned=true;schedule();},'pulse-slot');slot.setAttribute('aria-label','Inspect activity sample '+(i+1));slot.append(cpu,gpu);bars.append(slot);barPairs.push([cpu,gpu]);}
  bars.setAttribute('aria-label','Recent activity samples');pulse.append(bars,add(el('div',null,'pulse-axis'),el('span','Earlier'),el('span','Latest')),add(el('div',null,'chart-legend'),add(el('span',null,'legend-item'),el('span',null,'dot'),el('span','CPU')),add(el('span',null,'legend-item'),el('span',null,'dot cyan'),el('span','GPU'))));
  const signals=el('div',null,'signal-grid'),signalValues=[];
  for(const [label,cls] of [['CPU power','cpu'],['GPU power','gpu'],['Download','ram'],['Upload','temp']]){const value=el('strong','N/A');signalValues.push(value);signals.append(add(el('div',null,'signal '+cls),el('small',label),value));}
  pulse.append(signals);overview.append(add(el('div',null,'chart-layout'),chart,pulse));root.append(overview);

  const sections = new Map();
  const nav = document.getElementById('monitor-nav'); nav.hidden=false;nav.replaceChildren(el('p','HARDWARE','nav-label'));
  function section(key, heading){
    const wrap=el('section',null,'monitor-section'), grid=el('div',null,'detail-grid');
    const toggle=button('−  Collapse',()=>setCollapsed(!grid.hidden),'section-toggle');toggle.setAttribute('aria-expanded','true');grid.id='detail-'+key;toggle.setAttribute('aria-controls',grid.id);
    function setCollapsed(v){grid.hidden=v;toggle.textContent=v?'+  Expand':'−  Collapse';toggle.setAttribute('aria-expanded',String(!v));}
    wrap.append(add(el('div',null,'detail-heading'),el('h2',heading,'section-label'),toggle),grid);root.append(wrap);sections.set(key,{wrap,grid,panels:new Map()});
    nav.append(button(heading,()=>{setCollapsed(false);wrap.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}));
  }
  section('processor','Processor & memory');section('graphics','Graphics');section('activity','Storage & network');section('system','System inventory');
  main.append(root);
  function metric(i,v,sub,percent){const c=cards[i];if(c.val.textContent!==v){c.val.textContent=v;c.val.classList.remove('value-change');if(!matchMedia('(prefers-reduced-motion: reduce)').matches){void c.val.offsetWidth;c.val.classList.add('value-change');}}c.sub.textContent=sub;if(i<3)c.arc.style.strokeDashoffset=String(100-Math.max(0,Math.min(100,percent??0)));c.card.classList.toggle('no-reading',v==='N/A');}
  function syncPulse(s){const getters=[r=>r.cpu,r=>r.gpus[0]?.load,r=>r.load,r=>r.cpuC];getters.forEach((get,i)=>{const vals=rows.slice(-30).map(get).filter(Number.isFinite);sparkline(cards[i].sparkPath,rows,get,i===3?Math.min(0,...vals):0,i===3?Math.max(100,...vals):100);});const recent=rows.slice(-12);barPairs.forEach((pair,i)=>{const row=recent[i-(12-recent.length)];const slot=pair[0].parentElement;slot.disabled=!row;slot.title=row?new Date(row.ts).toLocaleTimeString()+' · CPU '+num(row.cpu,'%')+' · GPU '+num(row.gpus[0]?.load,'%'):'No sample';[row?.cpu,row?.gpus[0]?.load].forEach((v,j)=>{pair[j].style.transform='scaleY('+Math.max(0,Math.min(1,(v??0)/100))+')';pair[j].classList.toggle('missing',v==null);});});[num(s?.cpuW,' W'),num(s?.gpus[0]?.powerW,' W'),num(s?.rxBps,' KiB/s',1024),num(s?.txBps,' KiB/s',1024)].forEach((v,i)=>signalValues[i].textContent=v);}

  // Persistent instrumentation: update values in place, retaining focus and motion.
  const percent=(used,total)=>Number.isFinite(used)&&Number.isFinite(total)&&total>0?100*used/total:null;
  function inspectMode(mode){group.value=mode;group.dispatchEvent(new Event('change'));chart.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
  function instrument(sectionKey,key,heading,tag,mode){
    const sec=sections.get(sectionKey);let p=sec.panels.get(key);
    if(!p){const name=el('h2',heading), body=el('div',null,'instrument-body'), head=add(el('div',null,'instrument-head'),add(el('div',null,'instrument-title'),el('span',tag,'instrument-tag'),name));
      if(mode)head.append(button('History ↗',()=>inspectMode(mode),'instrument-link'));
      const node=add(el('article',null,'panel instrument instrument-'+key),head,body);p={node,h:name,body,widgets:new Map(),seen:true};sec.panels.set(key,p);sec.grid.append(node);}
    p.seen=true;p.h.textContent=heading;for(const w of p.widgets.values())w.seen=false;return p;
  }
  function widget(p,key,create){let w=p.widgets.get(key);if(!w){w=create();p.widgets.set(key,w);p.body.append(w.node);}w.seen=true;return w;}
  function finish(p){for(const [k,w] of p.widgets)if(!w.seen){w.node.remove();p.widgets.delete(k);}}
  function description(p,key,value){const w=widget(p,key,()=>({node:el('p',null,'instrument-description')}));w.node.textContent=value;}
  function reading(p,key,label,value){const w=widget(p,key,()=>{const v=el('strong');return {node:add(el('div',null,'instrument-stat'),el('span',label),v),v};});w.v.textContent=value;w.node.classList.toggle('missing',value==='N/A');}
  function meter(p,key,label,value,amount,foot='',color='cyan'){
    const w=widget(p,key,()=>{const v=el('strong'),note=el('small'),fill=el('i',null,'instrument-fill'),track=add(el('div',null,'instrument-track'),fill);return {node:add(el('div',null,'instrument-meter '+color),add(el('div',null,'instrument-meter-head'),el('span',label),v),track,note),v,note,fill,track};});
    w.node.firstChild.firstChild.textContent=label;w.v.textContent=value;w.note.textContent=foot;w.note.hidden=!foot;w.fill.style.transform='scaleX('+(Number.isFinite(amount)?Math.max(0,Math.min(100,amount))/100:0)+')';w.track.classList.toggle('unmeasured',!Number.isFinite(amount));
  }
  function trend(p,key,label,value,get,color){
    const w=widget(p,key,()=>{const v=el('strong'),svg=svgNode('svg',{viewBox:'0 0 160 32',preserveAspectRatio:'none','aria-hidden':'true',class:'instrument-trend '+color}),path=svgNode('path',{fill:'none'});svg.append(path);return {node:add(el('div',null,'instrument-stat trend-stat'),el('span',label),v,svg),v,path};});
    w.v.textContent=value;const vals=rows.slice(-30).map(get).filter(Number.isFinite);sparkline(w.path,rows,get,0,Math.max(1,...vals));w.node.classList.toggle('missing',value==='N/A');
  }
  function unavailable(sectionKey,key,heading,tag,message){const p=instrument(sectionKey,key,heading,tag);p.node.classList.add('instrument-empty');const w=widget(p,'empty',()=>({node:add(el('div',null,'instrument-empty-content'),el('span','—','empty-symbol'),el('p'))}));w.node.lastChild.textContent=message;finish(p);}
  function syncDetails(s){
    for(const sec of sections.values())for(const p of sec.panels.values())p.seen=false;
    const wait=s?'This device did not report these sensors.':'Waiting for the first hardware sample.';
    if(s||inv){
      const cpu=instrument('processor','cpu','Processor','CPU','Utilization');description(cpu,'model',inv?.cpu?.join(' · ')||'Processor model not reported');meter(cpu,'load','Utilization',num(s?.cpu,'%'),s?.cpu,'','cyan');reading(cpu,'clock','Clock speed',num(s?.cpuMHz,' MHz'));reading(cpu,'temp','Temperature',num(s?.cpuC,' °C'));reading(cpu,'power','Power',num(s?.cpuW,' W'));reading(cpu,'count','Logical processors',s?.cores?.length?String(s.cores.length):'N/A');finish(cpu);
      const ram=instrument('processor','memory','System memory','RAM','Memory');description(ram,'desc','Physical memory');meter(ram,'load','Utilization',num(s?.load,'%'),s?.load, num(s?.used,' GiB',2**30)+' used / '+num(s?.total,' GiB',2**30)+' total','pink');reading(ram,'used','Used',num(s?.used,' GiB',2**30));reading(ram,'total','Total',num(s?.total,' GiB',2**30));reading(ram,'speed','Memory speed',inv?.memorySpeedMTs?.map(v=>num(v,' MT/s')).join(', ')||'N/A');finish(ram);
      if(s?.cores?.length){const cores=instrument('processor','cores','Logical processor load','THREADS');const w=widget(cores,'coregrid',()=>({node:el('div',null,'instrument-core-grid')}));if(w.node.children.length!==s.cores.length){w.node.replaceChildren(...s.cores.map((_,i)=>add(el('div',null,'instrument-core'),add(el('div',null,'instrument-core-head'),el('span','CPU '+(i+1)),el('strong')),add(el('div',null,'instrument-track'),el('i',null,'instrument-fill')))));}s.cores.forEach((v,i)=>{const c=w.node.children[i];c.children[0].lastChild.textContent=num(v,'%');c.lastChild.firstChild.style.transform='scaleX('+((v??0)/100)+')';c.lastChild.classList.toggle('unmeasured',v==null);});finish(cores);}else unavailable('processor','cores-empty','Logical processor load','THREADS',wait);
    }else unavailable('processor','processor-empty','Processor & memory','CPU / RAM',wait);
    const gpus=s?.gpus||[];
    if(!gpus.length){if(inv?.graphics?.length){const p=instrument('graphics','gpu-inventory','Detected graphics adapters','GPU');description(p,'models',inv.graphics.join(' · '));description(p,'state',wait);finish(p);}else unavailable('graphics','gpu-empty','Graphics adapters','GPU',wait);}
    gpus.forEach((gpu,i)=>{const p=instrument('graphics','gpu-'+i,gpu.name||'Graphics adapter '+(i+1),'GPU '+(i+1),i===0?'Utilization':null);meter(p,'load','Utilization',num(gpu.load,'%'),gpu.load,'','violet');meter(p,'vram','Video memory',num(percent(gpu.vramMiB,gpu.vramTotalMiB),'%'),percent(gpu.vramMiB,gpu.vramTotalMiB),num(gpu.vramMiB,' MiB')+' used / '+num(gpu.vramTotalMiB,' MiB')+' total','violet');reading(p,'temp','Temperature',num(gpu.tempC,' °C'));reading(p,'clock','Clock speed',num(gpu.clockMHz,' MHz'));reading(p,'power','Power',num(gpu.powerW,' W'));finish(p);});
    if(!s)unavailable('activity','activity-empty','Storage & network','I/O',wait);else{
      const disk=instrument('activity','disk-io','Disk activity','STORAGE I/O','Disk activity');trend(disk,'read','Read',num(s.readBps,' KiB/s',1024),r=>r.readBps,'cyan');trend(disk,'write','Write',num(s.writeBps,' KiB/s',1024),r=>r.writeBps,'violet');finish(disk);
      const net=instrument('activity','network','Network throughput','NETWORK','Network');trend(net,'rx','Receive ↓',num(s.rxBps,' KiB/s',1024),r=>r.rxBps,'cyan');trend(net,'tx','Send ↑',num(s.txBps,' KiB/s',1024),r=>r.txBps,'pink');finish(net);
      if(s.volumes?.length){const p=instrument('activity','volumes','Storage volumes','CAPACITY');s.volumes.forEach((v,i)=>{const used=Number.isFinite(v.size)&&Number.isFinite(v.free)?v.size-v.free:null,load=percent(used,v.size);meter(p,'vol-'+i,v.letter+' drive',num(load,'% used'),load,num(v.free,' GiB',2**30)+' free / '+num(v.size,' GiB',2**30)+' total','cyan');});finish(p);}else unavailable('activity','volumes-empty','Storage volumes','CAPACITY',wait);
      if(s.drives?.length){const p=instrument('activity','drives','Physical drives','HEALTH');s.drives.forEach((d,i)=>{const w=widget(p,'drive-'+i,()=>{const name=el('strong'),health=el('span',null,'drive-health'),temp=el('strong');return {node:add(el('div',null,'drive-tile'),add(el('div'),name,health),add(el('div',null,'drive-temperature'),el('small','Temperature'),temp)),name,health,temp};});w.name.textContent='Disk '+num(d.index);w.health.textContent=d.health||'Unknown';w.health.dataset.health=d.health||'Unknown';w.temp.textContent=num(d.tempC,' °C');});finish(p);}else unavailable('activity','drives-empty','Physical drives','HEALTH',wait);
    }
    if(inv||s){const p=instrument('system','hardware','Hardware inventory','SYSTEM');for(const [key,label,value] of [['cpu','Processor',inv?.cpu?.join(', ')],['gpu','Graphics',inv?.graphics?.join(', ')],['board','Motherboard',inv?.board],['bios','BIOS',inv?.bios],['os','Windows',inv?.os],['speed','Memory speed',inv?.memorySpeedMTs?.map(v=>num(v,' MT/s')).join(', ')],['disks','Disk models',inv?.disks?.join(', ')],['uptime','Uptime',num(s?.uptimeS,' h',3600)]])reading(p,key,label,value||'N/A');finish(p);}else unavailable('system','inventory-empty','Hardware inventory','SYSTEM','Waiting for hardware inventory.');
    if(s?.fansRpm?.length){const p=instrument('system','fans','Cooling fans','COOLING','Fans');s.fansRpm.forEach((v,i)=>reading(p,'fan-'+i,'Fan '+(i+1),num(v,' RPM')));finish(p);}else unavailable('system','fans-empty','Cooling fans','COOLING',wait);
    for(const sec of sections.values()){for(const [k,p] of sec.panels)if(!p.seen){p.node.remove();sec.panels.delete(k);} /* Keep order stable when sensor availability changes. */}
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(()=>{frame=0;draw();});}
  function draw(){
    const mode=modes[group.value], latest=rows.at(-1), end=latest?.ts??Date.now(), start=end-duration;
    const data=rows.filter(s=>s.ts>=start&&s.ts<=end), w=canvas.clientWidth, h=canvas.clientHeight;
    if(!w||!h)return;
    const dpr=Math.min(devicePixelRatio||1,2), pw=Math.round(w*dpr), ph=Math.round(h*dpr);
    if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;}
    const g=canvas.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
    const left=w<400?45:59,right=w-21,top=14,bottom=h-29,values=data.flatMap(s=>mode.series.flatMap(([,get],i)=>hiddenSeries.has(i)?[]:[get(s)])).filter(Number.isFinite);
    const low=mode.min??Math.min(0,...values),high=mode.max??Math.max(1,...values),step=Math.max(1,10**Math.floor(Math.log10(Math.max(1,(high-low)/4))));
    const min=mode.min??Math.floor(low/step)*step,max=mode.max??Math.max(min+step,Math.ceil(high/step)*step);
    const x=t=>left+(t-start)/duration*(right-left),y=v=>bottom-(v-min)/(max-min)*(bottom-top);
    chartState={data,start,end,left,right};
    g.font='10px system-ui';g.fillStyle='#a3afd3';g.textBaseline='middle';g.textAlign='right';g.lineWidth=1;
    for(let i=0;i<=4;i++){const val=min+(max-min)*i/4,yy=y(val);g.strokeStyle='#282d50';g.beginPath();g.moveTo(left,yy);g.lineTo(right,yy);g.stroke();g.fillText(num(val,mode.unit),left-7,yy,left-8);}
    g.textAlign='center';for(let i=0;i<=4;i++){const xx=left+(right-left)*i/4;g.strokeStyle='#202645';g.beginPath();g.moveTo(xx,top);g.lineTo(xx,bottom);g.stroke();g.fillText(i===4?'Latest':'−'+Math.round(duration/1000*(1-i/4))+'s',xx,bottom+15);}
    g.save();g.beginPath();g.rect(left,top,right-left,bottom-top);g.clip();
    mode.series.forEach(([,get],i)=>{
      if(hiddenSeries.has(i))return;
      let segments=[],seg=[];for(const s of data){const v=get(s);if(!Number.isFinite(v)||(seg.length&&s.ts-seg.at(-1).ts>5000)){if(seg.length)segments.push(seg);seg=[];}if(Number.isFinite(v))seg.push({ts:s.ts,v});}if(seg.length)segments.push(seg);
      const fade=g.createLinearGradient(0,top,0,bottom);fade.addColorStop(0,palettes[i]+'36');fade.addColorStop(1,palettes[i]+'00');
      for(const part of segments){if(part.length>1){g.beginPath();g.moveTo(x(part[0].ts),bottom);part.forEach(p=>g.lineTo(x(p.ts),y(p.v)));g.lineTo(x(part.at(-1).ts),bottom);g.closePath();g.fillStyle=fade;g.fill();}g.beginPath();part.forEach((p,j)=>j?g.lineTo(x(p.ts),y(p.v)):g.moveTo(x(p.ts),y(p.v)));g.strokeStyle=palettes[i];g.lineWidth=2;g.lineJoin='round';g.stroke();}
      const last=data.at(-1);if(last&&Number.isFinite(get(last))){g.fillStyle=palettes[i];g.beginPath();g.arc(x(last.ts),y(get(last)),3,0,Math.PI*2);g.fill();}
    });
    if(pinned&&hoverTs!==null&&hoverTs<start){pinned=false;hoverTs=null;}
    let selected=latest;if(hoverTs!==null&&data.length){selected=data.reduce((best,s)=>Math.abs(s.ts-hoverTs)<Math.abs(best.ts-hoverTs)?s:best,data[0]);g.strokeStyle='#9aa5b4';g.setLineDash([3,4]);g.beginPath();g.moveTo(x(selected.ts),top);g.lineTo(x(selected.ts),bottom);g.stroke();g.setLineDash([]);mode.series.forEach(([,get],i)=>{if(hiddenSeries.has(i))return;const v=get(selected);if(Number.isFinite(v)){g.fillStyle=palettes[i];g.beginPath();g.arc(x(selected.ts),y(v),3.5,0,Math.PI*2);g.fill();}});}
    g.restore();empty.hidden=values.length>0;empty.firstChild.textContent=latest?'No readings for this metric':'Waiting for live hardware samples';
    const parts=[el('span',selected?(hoverTs===null?'Latest · ':pinned?'Pinned · ':'Selected · ')+new Date(selected.ts).toLocaleTimeString():'No sample selected')];
    mode.series.forEach(([name,get],i)=>{if(!hiddenSeries.has(i))parts.push(add(el('span'),el('span',name+' '),el('strong',num(selected?get(selected):null,mode.unit))));});readout.replaceChildren(...parts);
    inspect.textContent=pinned?'Sample pinned · expires with history':'Hover or tap chart to inspect';live.disabled=hoverTs===null;
    const key=JSON.stringify([group.value,duration,Array.from(hiddenSeries),data[0]?.ts,data.at(-1)?.ts,data.length]);if(summaryKey!==key){summaryKey=key;const stats=[];mode.series.forEach(([name,get],i)=>{if(hiddenSeries.has(i))return;const v=data.map(get).filter(Number.isFinite);const n=v.length;const item=add(el('div',null,'summary-item series-'+i),el('strong',name),add(el('div',null,'summary-values'),...[["MIN",n?Math.min(...v):null],["AVG",n?v.reduce((a,b)=>a+b,0)/n:null],["MAX",n?Math.max(...v):null]].map(([k,v])=>add(el('span'),el('small',k),el('b',num(v,mode.unit))))));stats.push(item);});summary.replaceChildren(...stats);}
  }
  function setLegend(){legend.replaceChildren(...modes[group.value].series.map(([name],i)=>{const b=button('',()=>{if(hiddenSeries.has(i))hiddenSeries.delete(i);else if(hiddenSeries.size<modes[group.value].series.length-1)hiddenSeries.add(i);b.setAttribute('aria-pressed',String(!hiddenSeries.has(i)));schedule();},'legend-item series-toggle');b.append(el('span',null,'dot '+['','cyan','violet','orange'][i]),el('span',name));b.setAttribute('aria-pressed',String(!hiddenSeries.has(i)));b.setAttribute('aria-label','Toggle '+name+' series');return b;}));}
  group.addEventListener('change',()=>{hoverTs=null;pinned=false;hiddenSeries.clear();setLegend();schedule();});setLegend();
  canvas.addEventListener('pointermove',e=>{if(!chartState||pinned||e.pointerType==='touch')return;const b=canvas.getBoundingClientRect(),{left,right,start,end}=chartState;hoverTs=start+Math.max(0,Math.min(1,(e.clientX-b.left-left)/(right-left)))*(end-start);schedule();});
  canvas.addEventListener('pointerleave',()=>{if(!pinned){hoverTs=null;schedule();}});
  canvas.addEventListener('click',e=>{if(!chartState?.data.length)return;const b=canvas.getBoundingClientRect(),{left,right,start,end}=chartState;if(pinned){pinned=false;hoverTs=null;}else{const target=start+Math.max(0,Math.min(1,(e.clientX-b.left-left)/(right-left)))*(end-start);hoverTs=chartState.data.reduce((best,s)=>Math.abs(s.ts-target)<Math.abs(best.ts-target)?s:best,chartState.data[0]).ts;pinned=true;}schedule();});
  canvas.addEventListener('keydown',e=>{if(!chartState?.data.length)return;const data=chartState.data;if(e.key==='Escape'){hoverTs=null;pinned=false;schedule();return;}if(e.key==='Enter'||e.key===' '){e.preventDefault();pinned=!pinned;if(pinned&&hoverTs===null)hoverTs=data.at(-1).ts;if(!pinned)hoverTs=null;schedule();return;}if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const current=hoverTs===null?data.length-1:data.reduce((best,s,i)=>Math.abs(s.ts-hoverTs)<Math.abs(data[best].ts-hoverTs)?i:best,0);hoverTs=data[Math.max(0,Math.min(data.length-1,current+(e.key==='ArrowLeft'?-1:1)))].ts;schedule();});
  const observer=new ResizeObserver(schedule);observer.observe(canvas);
  const render=(samples,inventory)=>{rows=samples;inv=inventory;const s=rows.at(-1);time.textContent=s?'Last sample · '+date(s.ts):'Waiting for hardware samples';metric(0,num(s?.cpu,'%'),inv?.cpu?.[0]||'Processor',s?.cpu);metric(1,num(s?.gpus[0]?.load,'%'),s?.gpus[0]?.name||inv?.graphics?.[0]||'First graphics adapter',s?.gpus[0]?.load);metric(2,num(s?.load,'%'),s?num(s.used,' GiB',2**30)+' / '+num(s.total,' GiB',2**30):'System memory',s?.load);metric(3,num(s?.cpuC,' °C'),s?num(s.cpuW,' W')+' · '+num(s.cpuMHz,' MHz'):'CPU sensor',null);syncPulse(s);syncDetails(s);schedule();};
  const commandKeys=[];for(const [name,mode] of [['Utilization','Utilization'],['Temperatures','Temperature'],['Power','Power'],['Network','Network'],['Fans','Fans']]){const key='chart-'+mode;commandKeys.push(key);commandActions.set(key,{name:'Inspect '+name,desc:'Sensor history',run:()=>{group.value=mode;group.dispatchEvent(new Event('change'));chart.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}});}
  commandKeys.push('chart-expand');commandActions.set('chart-expand',{name:'Expand / restore chart',desc:'Dashboard view',run:()=>expand.click()});
  render([],null);
  render.destroy=()=>{commandKeys.forEach(k=>commandActions.delete(k));observer.disconnect();if(frame)cancelAnimationFrame(frame);nav.hidden=true;nav.replaceChildren();root.remove();main.classList.remove('monitor-page');};return render;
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
      'If the browser blocks local access, choose Open Fieldmeter in the tray for the embedded dashboard.', 'secondary-note'
    ),
  );
  const render = monitor();
  if (!grant) ({ grant } = await onboard('guest'));
  const { token } = await local('session', grant, 'POST');
  sessionStorage.setItem('rigmonitor-local-guest', '1');
  let rows = [];
  async function refresh() {
    try {
      const v = await local('sample', token);
      if (v.sample.ts !== rows.at(-1)?.ts) rows.push(v.sample);
      rows = rows.filter((r) => Date.now() - r.ts <= 120000);
      render(rows, v.inventory);
      notice('Connected locally');
      main.classList.remove('is-offline');
    } catch (e) {
      main.classList.add('is-offline');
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
  title(initial.name,'Live hardware telemetry from your authorized Windows computer.');
  const resumeThisPC = link('Resume monitoring on this PC', '/link', 'button');
  resumeThisPC.title = 'Resume an authorized local PC with your consent, or link a new one';
  resumeThisPC.hidden = initial.online;
  main.append(actions(link('← Your computers','/devices','button'), resumeThisPC));
  const render = monitor();
  let rows = initial.history.length ? initial.history : initial.latest ? [initial.latest] : [],
    inventory = initial.inventory,
    delay = 1000;
  function update(online) {
    notice(online ? 'Online' : 'Offline');
    resumeThisPC.hidden = online;
    main.classList.toggle('is-offline', !online);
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
      main.classList.add('is-offline');
      try {
        const s = await api('devices/' + id);
        rows = s.history.length ? s.history : s.latest ? [s.latest] : [];
        inventory = s.inventory;
        render(rows, inventory);
      } catch (err) {
        if ([401, 404].includes(err.status)) {
          render.destroy();
          main.replaceChildren();
          status.textContent='';
          title('Access ended','This computer is no longer available to your current session.');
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
  if (['/', '/privacy', '/login', '/signup'].includes(route)) {
    const user = await api('me').catch(e => {
      if (e.status === 401) return null;
      throw e;
    });
    if (!user) document.querySelector('[data-nav="guest"]')?.removeAttribute('hidden');
    if (user) {
      document.querySelector('[data-nav="guest"]')?.remove();
      if (route !== '/privacy') {
        location.replace('/devices');
        return;
      }
    }
  }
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

