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
const compactButton=button('Sidebar',()=>{const v=document.body.classList.toggle('compact-nav');compactButton.setAttribute('aria-pressed',String(v));},'compact-toggle');compactButton.setAttribute('aria-label','Toggle compact navigation');compactButton.setAttribute('aria-pressed','false');document.querySelector('.topbar').append(compactButton);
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
  aside.append(steps([['Connect a PC','Run the Windows application (currently RigMonitor.exe).'],['Approve the link','Compare the pairing code and confirm your account.'],['Open your dashboard','See live hardware statistics from another device.']]));
  form.append(link(signup ? 'Already registered? Log in' : 'Create an account', signup ? '/login' : '/signup','auth-switch'));
  main.append(add(el('div',null,'auth-layout'),form,aside));
}
function steps(items){const wrap=el('div',null,'steps');items.forEach(([h,p],i)=>wrap.append(add(el('div',null,'step'),el('b',String(i+1)),add(el('div'),el('strong',h),el('p',p)))));return wrap;}
function landing() {
  main.querySelector('.loading-initial')?.remove();
  const hero=el('section',null,'hero');
  const copy=add(el('div'),el('p','PRECISION TELEMETRY / WINDOWS','eyebrow'),el('h1','Know your machine.'),el('p','A clear view of your PC, wherever you are. Follow processor, graphics, memory and storage activity as it happens.','intro'),actions(link('Open Guest Mode','/guest','button primary'),link('Sign in','/login','button')));
  const visual=el('div',null,'hero-visual');
  const demo=el('canvas',null,'hero-scene');demo.setAttribute('aria-label','Illustrative open-frame computer, not live data');visual.append(add(el('div',null,'preview-head'),el('h3','Hardware Explorer'),el('small','LOGICAL MODEL / PREVIEW')),demo,el('p','Explore the hardware behind every reading. No live data in this preview.','secondary-note'));rigScene(demo,()=>{},true);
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
  notice('Waiting for RigMonitor.exe on this PC. Allow local network access if prompted.');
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
  throw new Error('Setup did not finish. Run the Windows app (RigMonitor.exe), check local network permission and try again. You can also choose the mode in the tray.');
}
function downloadApp() {
  const a = link('Download RigMonitor for Windows', '/download');
  a.download = 'RigMonitor.exe';
  a.dataset.filename = 'RigMonitor.exe';
  a.title = 'The current Windows app is named RigMonitor.exe. Public distribution requires approval.';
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
  guide.append(steps([['Run the Windows app','Open RigMonitor.exe from your PC.'],['Compare pairing codes','The short code expires after ten minutes.'],['Approve or deny','The choice applies to the account shown above.']]));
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
  !Number.isFinite(v)
    ? 'N/A'
    : new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(v / factor) + unit;
// V2.1: optional GPU telemetry. No identity is inferred from matching RPM.
const gpuFanList=g=>Array.isArray(g?.fanSensors)?g.fanSensors.slice(0,8):[];
const gpuOrders=new WeakMap(),fanOrders=new WeakMap();
const gpuOrder=r=>{if(!r)return '[]';if(!gpuOrders.has(r))gpuOrders.set(r,JSON.stringify((r.gpus||[]).map(g=>g.name)));return gpuOrders.get(r);};
const fanOrder=g=>{if(!g)return '[]';if(!fanOrders.has(g))fanOrders.set(g,JSON.stringify(gpuFanList(g).map(f=>f.name)));return fanOrders.get(g);};
const gpuSignature=r=>JSON.stringify([gpuOrder(r), (r?.gpus||[]).map(fanOrder),r?.fansRpm?.length||0]);
function suffixStart(rows,signature){if(!rows.length)return 0;const key=signature(rows.at(-1));let i=rows.length-1;while(i>0&&signature(rows[i-1])===key)i--;return rows[i].ts;}
const historyBoundaries=new WeakMap();
function gpuHistory(rows,i,field,fanIndex=null,scale=1){
  const latest=rows.at(-1),g=latest?.gpus?.[i];if(!g)return ()=>null;
  let cache=historyBoundaries.get(rows);if(!cache||cache.latest!==latest){cache={latest,order:gpuOrder(latest),gpuStart:suffixStart(rows,gpuOrder),fans:new Map()};historyBoundaries.set(rows,cache);}
  const fans=gpuFanList(g),fan=fans[fanIndex],ambiguous=(latest.gpus||[]).filter(x=>x.name===g.name).length>1;
  let start=cache.gpuStart,fanKey=null;
  if(fanIndex!==null){fanKey=fanOrder(g);if(!cache.fans.has(i)){let j=rows.length-1;while(j>0&&rows[j-1].ts>=cache.gpuStart&&fanOrder(rows[j-1].gpus?.[i])===fanKey)j--;cache.fans.set(i,rows[j].ts);}start=cache.fans.get(i);}
  const duplicate=fanIndex!==null&&fans.filter(x=>x.name===fan?.name).length>1;
  return r=>{if(r.ts<start||gpuOrder(r)!==cache.order||((ambiguous||duplicate)&&r.ts!==latest.ts))return null;const x=r.gpus?.[i];if(fanIndex!==null&&fanOrder(x)!==fanKey)return null;const v=fanIndex===null?x?.[field]:gpuFanList(x)[fanIndex]?.rpm;return Number.isFinite(v)?v/scale:null;};
}
function gpuNum(v,u,d=1){return Number.isFinite(v)?new Intl.NumberFormat(undefined,{minimumFractionDigits:d,maximumFractionDigits:d}).format(v)+u:'N/A';}
const gpuMetrics=[['Utilization','%','load'],['Core temperature','°C','tempC'],['Hotspot temperature','°C','hotspotC'],['Core clock',' MHz','clockMHz'],['Memory clock',' MHz','memoryClockMHz'],['Core voltage',' V','voltageV'],['Power',' W','powerW'],['VRAM used',' MiB','vramMiB'],['Fan control','%','fanPct']];
function gpuField(g,field,unit){return gpuNum(g?.[field],unit,field==='voltageV'?3:field==='clockMHz'||field==='memoryClockMHz'||field==='fanPct'?0:1);}
function gpuInspector(g,i,rows){return {id:'gpu:'+i,label:'GPU '+(i+1),model:g.name,v:g.load,u:'%',fields:[...gpuMetrics.slice(1).map(([label,unit,field])=>[label,gpuField(g,field,unit)]),['VRAM total',num(g.vramTotalMiB,' MiB')],...gpuFanList(g).map((f,j)=>['Fan '+(j+1)+' · '+f.name,gpuNum(f.rpm,' RPM',0)])],series:[...gpuMetrics.map(([label,unit,field])=>[label,unit,gpuHistory(rows,i,field)]),...gpuFanList(g).map((f,j)=>['Fan '+(j+1)+' · '+f.name,' RPM',gpuHistory(rows,i,'rpm',j)])]};}
// Logical adapter assembly: physical fan placement is not known. Average only
// valid nonnegative channels for a representative speed, and stop when every measured channel is zero.
function gpuRotorRate(g){const vals=gpuFanList(g).map(f=>f.rpm).filter(v=>Number.isFinite(v)&&v>=0);if(!vals.length)return .0045;const rpm=vals.reduce((a,b)=>a+b,0)/vals.length;return rpm===0?0:Math.min(.012,.002+rpm*.000003);}
function rotorIcon(){const blade=el('span',null,'hx-blade'),svg=svgNode('svg',{viewBox:'0 0 40 40','aria-hidden':'true'});svg.append(svgNode('circle',{cx:20,cy:20,r:19,fill:'#17272e',stroke:'#49646e'}));for(let k=0;k<7;k++)svg.append(svgNode('path',{d:'M20 18 Q24 3 30 8 Q35 12 24 21 Z',fill:'#82aab4',transform:'rotate('+k*360/7+' 20 20)'}));svg.append(svgNode('circle',{cx:20,cy:20,r:4,fill:'#c2e2e8'}));blade.append(svg);return blade;}
function svgNode(tag,attrs){const n=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [k,v] of Object.entries(attrs||{}))n.setAttribute(k,String(v));return n;}
function sparkline(path,samples,get,min,max){const data=samples.slice(-30);let prev=null,d='';const end=data.at(-1)?.ts??0,start=end-43500;for(const row of data){const v=get(row);if(!Number.isFinite(v)){prev=null;continue;}const x=2+156*Math.max(0,Math.min(1,(row.ts-start)/43500)),y=30-28*Math.max(0,Math.min(1,(v-min)/Math.max(1,max-min)));d+=(prev===null||row.ts-prev>5000?'M':'L')+x.toFixed(2)+' '+y.toFixed(2)+' ';prev=row.ts;}path.setAttribute('d',d);}
// NextGen spatial instrument. Canvas projects actual 3D vertices in the browser.
// The enclosure is illustrative; all values come from the shared monitor state.
function rigScene(canvas, onSelect, preview=false) {
  const ctx=canvas.getContext('2d'); let yaw=.48,pitch=.23,zoom=1,explode=0,target=0,quality='standard',overlay='activity',selected='cpu',hover='',sample=null,parts=[],hits=[],raf=0,visible=true,active=true,dead=false,last=0;
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
  const shapes=[]; let form=preview?'desktop':'unknown',cutaway=false,spin=0,gpuSpin=0,frameAt=0,live=false,transform=p=>p,basePlane=false;
  const centers={cpu:[-44,65,30],ram:[42,58,18],board:[-68,-5,-23],gpu:[-15,-47,55],storage:[94,-83,27],fans:[106,42,33],battery:[0,-60,30]};
  const offsets={cpu:[-42,38,95],ram:[62,36,70],board:[-38,0,-65],gpu:[-45,-12,118],storage:[88,-35,65],fans:[65,45,82],battery:[0,-50,80]};
  const desktopCenters={...centers};
  const shade=(c,f)=>'#'+[1,3,5].map(i=>Math.min(255,Math.round(parseInt(c.slice(i,i+2),16)*f)).toString(16).padStart(2,'0')).join('');
  function poly(id,points,color,edge=null,rotor=null){shapes.push({id,points:points.map(transform),color,edge,basePlane,rotor:rotor?{...rotor,origin:rotor.center,center:transform(rotor.center),local:points,apply:transform}:null});}
  function box(id,x,y,z,w,h,d,c='#293941',edge=null){
    const p=[[x,y,z],[x+w,y,z],[x+w,y+h,z],[x,y+h,z],[x,y,z+d],[x+w,y,z+d],[x+w,y+h,z+d],[x,y+h,z+d]];
    [[0,1,2,3],[0,4,7,3],[1,5,6,2],[4,5,6,7],[3,2,6,7],[0,1,5,4]].forEach((face,i)=>poly(id,face.map(j=>p[j]),shade(c,[.42,.62,.78,.94,1.33,.49][i]),edge));
  }
  function disk(id,x,y,z,r,color,segments=28){poly(id,Array.from({length:segments},(_,i)=>[x+r*Math.cos(i*Math.PI*2/segments),y+r*Math.sin(i*Math.PI*2/segments),z]),color);}
  function trace(id,pts,width,color,z){for(let i=1;i<pts.length;i++){const [x,y]=pts[i-1],[a,b]=pts[i],d=Math.hypot(a-x,b-y)||1,u=-(b-y)/d*width/2,v=(a-x)/d*width/2;poly(id,[[x+u,y+v,z],[a+u,b+v,z],[a-u,b-v,z],[x-u,y-v,z]],color);}}
  function screw(id,x,y,z,r=2){disk(id,x,y,z,r,'#85939b',12);trace(id,[[x-r*.6,y],[x+r*.6,y]],.55,'#273039',z+.08);}
  function fan(id,x,y,z,r){
    box(id,x-r-3,y-r-3,z-8,2*r+6,2*r+6,8,'#272d32');const groupStart=shapes.length;const anchor=transform([x,y,z+1]);
    disk(id,x,y,z+.1,r+1.3,'#78828a');disk(id,x,y,z+.3,r,'#101418');disk(id,x,y,z+.5,r*.91,'#242b31');disk(id,x,y,z+.6,r*.85,'#11171b');
    for(let k=0;k<9;k++){const a=k*Math.PI*2/9;const blade=[[.16,0],[.29,-.22],[.51,-.40],[.76,-.43],[.93,-.28],[.88,-.05],[.64,.13],[.37,.16]].map(([u,v])=>[x+r*(u*Math.cos(a)-v*Math.sin(a)),y+r*(u*Math.sin(a)+v*Math.cos(a)),z+1]);poly(id,blade,k%2?'#78838a':'#59676e','#3f4a51',{center:[x,y,z+1]});}
    disk(id,x,y,z+2,r*.25,'#2d353c');disk(id,x,y,z+2.2,r*.19,'#818e97');disk(id,x,y,z+2.4,r*.115,'#252e34');
    for(const dx of [-1,1])for(const dy of [-1,1])screw(id,x+dx*(r+1),y+dy*(r+1),z+.3,1.7);for(let j=groupStart;j<shapes.length;j++){shapes[j].fanAnchor=anchor;shapes[j].fanLayer=(j-groupStart)*.035+2;}
  }
  function chip(id,x,y,z,w,h){box(id,x,y,z,w,h,2,'#20262b');box(id,x+2,y+2,z+2,w-4,h-4,.5,'#3b444b');for(let i=0;i<Math.min(12,w/2);i++){const a=x+1+i*(w-2)/Math.min(12,w/2);box(id,a,y-1,z, .7,2,.4,'#c4ae7c');box(id,a,y+h-1,z,.7,2,.4,'#c4ae7c');}}
  function board(x,y,z,w,h){box('board',x,y,z,w,h,4,'#193e38','#244c43');
    for(let i=0;i<20;i++){const u=x+8+i*(w-16)/20, v=y+8+(i%5)*4;trace('board',[[u,v],[u,v+h*.24],[u+6,v+h*.24+6],[u+6,v+h*.46]],.58,i%4===0?'#b28d53':'#527c65',z+4.1);disk('board',u,v,z+4.2,1,'#b59c62',8);}
    for(let i=0;i<12;i++){const u=x+9+(i%6)*(w-18)/6,v=y+h*.53+Math.floor(i/6)*12;chip('board',u,v,z+4.3,7,6);}
    for(let i=0;i<7;i++){const u=x+8+i*10;box('board',u,y+h-15,z+4,7,9,6,'#777d80');disk('board',u+3.5,y+h-10.5,z+10.1,2.6,'#c0c4c4',12);}
    for(const u of [x+5,x+w-5])for(const v of [y+5,y+h-5])screw('board',u,v,z+4.3,2.3);
  }
  function memory(x,y,z,len=74){box('ram',x,y,z,8,len,14,'#152b25');box('ram',x-1,y+1,z+10,10,len-2,7,'#343b43');box('ram',x-1,y+3,z+17,10,len-6,1,'#81858a');box('ram',x+1,y+5,z+18,6,len-10,1,'#2d333b');for(let j=0;j<7;j++)box('ram',x+2,y+6+j*(len-10)/7,z+19,4,2,.4,'#9dabb1');box('ram',x,y+3,z+19,1,len-6,.8,'#53c9da');}
  function storage(x,y,z,w=42,h=17){box('storage',x,y,z,w,h,8,'#46535e');box('storage',x+2,y+2,z+8,w-4,h-4,1,'#a5acb0');box('storage',x+5,y+4,z+9,w*.45,h-8,.4,'#222d35');for(const u of [x+3,x+w-3])screw('storage',u,y+3,z+9.2,1.3);}
  function buildLaptop(){
    // Base geometry is mapped onto a horizontal plane; screen uses upright geometry.
    const base=p=>[p[0],p[2]-58,-p[1]];transform=base;basePlane=true;
    box('',-139,-87,-8,278,174,9,'#5c6268');box('',-135,-83,1,270,166,3,'#282e34');
    if(cutaway){board(-124,-14,4,248,91);box('cpu',-59,18,9,35,35,3,'#b1b2a9');chip('cpu',-54,23,12,25,25);box('gpu',23,19,9,34,30,4,'#7c858b');chip('gpu',28,23,13,24,22);fan('fans',-94,44,16,23);fan('gpu',94,44,16,23);for(let i=0;i<3;i++)trace('cpu',[[-90,48-i*5],[-72,48-i*5],[-51,36-i*5],[35,36-i*5],[84,48-i*5]],3.5,'#b88550',17+i*.15);memory(-24,-8,10,45);memory(-10,-8,10,45);box('storage',46,-13,9,50,12,3,'#21443a');chip('storage',50,-10,12,15,6);box('storage',87,-11,12,7,8,1,'#d2b17a');box('battery',-118,-72,5,236,43,6,'#25292e');for(let i=0;i<4;i++)box('battery',-114+i*58,-68,11,54,35,1,'#41464c');
    }else{box('board',-129,-15,4,258,88,3,'#373e45');for(let r=0;r<5;r++)for(let j=0;j<14;j++)box('board',-117+j*17,-5+r*13,7,14,10,1.4,'#20262d');box('board',-43,-65,4,86,39,1,'#69737a');for(let i=0;i<14;i++){box('fans',-119+i*5,65,7,3,5,1,'#151a1e');box('fans',49+i*5,65,7,3,5,1,'#151a1e');}const spots=[['cpu',-51,36],['gpu',41,36],['ram',-20,3],['storage',73,-30],['battery',-80,-44]];for(const [id,x,y] of spots){disk(id,x,y,9,6,'#1e333c',16);disk(id,x,y,9.2,3.5,'#49cbe0',16);}}
    Object.assign(centers,{cpu:base([-42,36,15]),gpu:base([41,36,15]),ram:base([-20,3,13]),storage:base([73,-30,12]),fans:base([94,44,20]),board:base([0,4,7]),battery:base([-80,-44,11])});transform=p=>p;basePlane=false;
    if(!cutaway){box('',-139,-55,-94,278,156,6,'#4c555e');box('',-134,-51,-87,268,147,2,'#171e25');box('',-126,-43,-84,252,131,1,'#233b48');poly('',[[-126,-43,-82],[126,-43,-82],[126,88,-82],[-126,88,-82]],'#172b38');poly('',[[-126,88,-81],[126,88,-81],[126,20,-81],[-60,-43,-81]],'#233f50');disk('',0,93,-81,1.6,'#a8bbc2',12);}
  }
  function buildAio(){
    // Rear cutaway of a logical all-in-one: upright slim enclosure and pedestal.
    box('',-137,-118,-49,274,6,110,'#343d44');box('',-38,-112,-27,76,7,64,'#6a7379');box('',-15,-105,-20,30,73,17,'#747e83');
    box('',-155,-37,-42,310,174,12,'#555e64');box('',-149,-31,-30,298,162,4,'#252e36');
    box('',-155,-37,-26,7,174,35,'#747d82');box('',148,-37,-26,7,174,35,'#747d82');box('',-148,130,-26,296,7,35,'#606b72');box('',-148,-37,-26,296,7,35,'#606b72');
    board(-127,-23,-23,251,144);box('cpu',-64,40,-17,36,36,5,'#b5b6a9');chip('cpu',-58,46,-12,24,24);box('gpu',20,44,-17,39,30,6,'#67747b');chip('gpu',26,49,-11,25,20);fan('gpu',77,62,-3,19);fan('fans',-99,66,-3,18);
    for(let j=0;j<3;j++){trace('cpu',[[-97,65+j*4],[-72,65+j*4],[-51,58+j*4],[38,58+j*4],[77,65+j*4]],2.5,'#b88550',-2+j*.1);}
    memory(-23,-15,-17,47);memory(-9,-15,-17,47);storage(56,-15,-15,49,21);for(let x=-135;x<135;x+=8)box('',x,124,-13,4,3,4,'#131a1e');Object.assign(centers,{cpu:[-46,59,-8],gpu:[42,59,-5],ram:[-14,10,-2],board:[-75,9,-19],storage:[80,-5,-4],fans:[-99,66,-3]});
  }
  function build(){shapes.length=0;transform=p=>p;basePlane=false;Object.assign(centers,desktopCenters);if(form==='laptop'){buildLaptop();return;}if(form==='all-in-one'){buildAio();return;}
    // Neutral open test stand when form factor is unknown; never claim an actual case.
    box('',-145,-124,-70,290,5,150,'#25292d');box('',-137,-119,-63,274,7,136,'#454c52');box('',-130,-112,-56,260,5,122,'#2b3238');
    if(form==='desktop'){box('',-132,-110,-58,264,222,5,'#22272c');box('',-132,110,-58,264,6,125,'#62696e');box('',-132,-111,-58,7,228,125,'#30363c');box('',125,-111,-58,7,228,15,'#32383e');box('',125,-111,40,7,228,27,'#3c4248');for(let x=-112;x<115;x+=9)box('',x,116,-43,4,1,84,'#171c21');box('',-132,-111,60,7,228,7,'#70787d');box('',125,-111,60,7,228,7,'#70787d');box('',-132,110,60,264,7,7,'#747d82');}else{box('',-119,-110,-57,211,207,4,'#30373d');box('',-124,-112,-57,6,210,10,'#747b7f');box('',87,-112,-57,6,210,10,'#747b7f');box('',-124,95,-57,217,5,10,'#656e74');}
    board(-111,-93,-48,191,183);
    // I/O shield, VRM heatsinks, socket and capacitors
    box('board',-112,-63,-43,13,145,14,'#737d82');for(let j=0;j<8;j++)box('board',-110,-56+j*16,-29,9,9,1,'#181f26');
    for(let i=0;i<8;i++){box('board',-92+i*7,78,-43,4,10,13,'#8d989c');box('board',-93,18+i*7,-43,10,4,11,'#68737b');}
    box('cpu',-76,29,-43,64,64,4,'#8d9294');box('cpu',-71,34,-39,54,54,5,'#d1c7b1');box('cpu',-67,38,-34,46,46,4,'#adb4b7');box('cpu',-70,34,-30,52,54,8,'#434c52');
    for(let i=0;i<13;i++)box('cpu',-70+i*4,35,-22,2.1,52,27,'#aab2b5');for(let j=0;j<3;j++){box('cpu',-72,39+j*17,-24,57,2.5,3,'#bd8f58');box('cpu',-72,39+j*17,3,57,2.5,3,'#b6854d');}fan('cpu',-44,61,12,26);
    // DIMM representations are illustrative, not a reported slot count.
    for(let i=0;i<2;i++)memory(18+i*13,17,-43,76);
    // Neutral adapter assembly, not a claim of discrete GPU form factor.
    box('gpu',-106,-69,-37,174,4,81,'#255044');box('gpu',-103,-65,-34,168,33,70,'#20262c');for(let i=0;i<28;i++)box('gpu',-100+i*5.9,-32,-30,2,3,64,'#a6afb2');
    box('gpu',-105,-70,39,172,41,6,'#3a434a');box('gpu',-103,-68,45,168,3,4,'#8b969b');box('gpu',-103,-32,45,168,3,4,'#8b969b');fan('gpu',-63,-49,49,16);fan('gpu',-18,-49,49,16);fan('gpu',27,-49,49,16);box('gpu',-102,-70,52,167,1.8,1,'#47c4da');box('gpu',-110,-71,-39,5,45,87,'#999fa0');for(let i=0;i<4;i++)box('gpu',-111,-61+i*8,49,5,4,3,'#1d242a');
    const drives=Math.min(3,Math.max(1,parts.find(p=>p.id==='storage')?.count||1));for(let i=0;i<drives;i++){box('storage',76,-102+i*22,-19,49,19,64,'#373e45');storage(78,-100+i*22,44,45,15);}
    // Auxiliary fan assembly and cable routing are illustrative.
    box('fans',78,-10,-23,49,108,6,'#303a40');fan('fans',102,66,26,22);fan('fans',102,13,26,22);
    for(let i=0;i<5;i++){trace('board',[[66,67+i*2],[76,69+i*2],[87,84+i*2],[97,88+i*2]],1.5,i===0?'#a78750':'#24292e',-33+i*.1);}
    box('',-113,-108,-45,170,8,75,'#2d353b');for(let x=-125;x<120;x+=244){box('',x,-123,-52,15,4,15,'#111619');box('',x,-123,48,15,4,15,'#111619');}
  }
  function reading(id){if(id==='cpu')return overlay==='thermal'?sample?.cpuC:sample?.cpu;if(id==='gpu'){const index=selected.startsWith('gpu:')?Number(selected.split(':')[1]):0;return overlay==='thermal'?sample?.gpus?.[index]?.tempC:sample?.gpus?.[index]?.load;}if(id==='ram')return overlay==='thermal'?null:sample?.load;if(id==='storage'&&overlay==='thermal'&&selected.startsWith('storage:'))return sample?.drives?.find(d=>String(d.index)===selected.split(':')[1])?.tempC;return null;}
  function tint(v){if(!Number.isFinite(v))return '#63737d';return overlay==='thermal'?(v<40?'#609cf1':v<60?'#42d9be':v<75?'#edc16a':v<85?'#f58b42':'#ef6363'):'#39dcff';}
  function draw(now){raf=0;if(dead||!active||!visible||document.hidden)return;const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;const moving=live&&sample&&Date.now()-sample.ts<15000&&!preview&&!reduce.matches&&quality==='standard'&&(form!=='laptop'||cutaway);if(moving&&now-frameAt<42){schedule();return;}
    const dpr=Math.min(devicePixelRatio||1,quality==='standard'?1.65:1);if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
    const dt=Math.min(100,now-last||16);last=now;frameAt=now;if(moving){spin=(spin+dt*.0045)%(Math.PI*2);const index=selected.startsWith('gpu:')?Number(selected.split(':')[1]):0;gpuSpin=(gpuSpin+dt*gpuRotorRate(sample?.gpus?.[index]))%(Math.PI*2);schedule();}if(Math.abs(target-explode)>.002){explode=reduce.matches||quality!=='standard'?target:explode+(target-explode)*Math.min(1,dt/85);if(Math.abs(target-explode)>.002)schedule();}else explode=target;
    const a=quality==='2d'?0:yaw,b=quality==='2d'?0:(form==='laptop'?Math.max(.45,pitch):pitch),ca=Math.cos(a),sa=Math.sin(a),cb=Math.cos(b),sb=Math.sin(b),scale=Math.min(w/400,h/355)*zoom*(1-.24*explode);
    function project(p,id){const o=offsets[id]||[0,0,0],x=p[0]+o[0]*explode,y=p[1]+o[1]*explode,z=p[2]+o[2]*explode;const xx=x*ca-z*sa,zz=x*sa+z*ca;const depth=zz*cb+y*sb,k=740/(740-depth);return [w*.5+xx*scale*k,h*.49-(y*cb-zz*sb)*scale*k,depth];}
    const grad=ctx.createRadialGradient(w*.43,h*.35,10,w*.47,h*.48,Math.max(w,h)*.73);grad.addColorStop(0,'#353b40');grad.addColorStop(.53,'#1b2228');grad.addColorStop(1,'#0b0e12');ctx.fillStyle=grad;ctx.fillRect(0,0,w,h);
    const shadow=ctx.createRadialGradient(w*.5,h*.77,2,w*.5,h*.77,Math.min(w,h)*.46);shadow.addColorStop(0,'#050709de');shadow.addColorStop(1,'#05070900');ctx.save();ctx.translate(0,h*.77);ctx.scale(1,.45);ctx.translate(0,-h*.77);ctx.fillStyle=shadow;ctx.fillRect(0,0,w,h*2);ctx.restore();
    ctx.strokeStyle='#70808b18';ctx.lineWidth=.6;for(let n=-240;n<=240;n+=40){for(const [p,q] of [[[n,-133,-180],[n,-133,180]],[[-240,-133,n],[240,-133,n]]]){let u=project(p,''),v=project(q,'');ctx.beginPath();ctx.moveTo(u[0],u[1]);ctx.lineTo(v[0],v[1]);ctx.stroke();}}
    if(quality==='2d'){hits=[];const blocks=[['board',.08,.12,.58,.72],['cpu',.15,.19,.25,.23],['ram',.45,.19,.15,.29],['gpu',.15,.53,.46,.18],['fans',.72,.17,.2,.32],['storage',.72,.55,.2,.22],...(form==='laptop'?[['battery',.12,.76,.52,.13]]:[])];for(const [id,x,y,bw,bh] of blocks){const a=x*w,b=y*h,c=bw*w,d=bh*h;ctx.fillStyle='#172931';ctx.fillRect(a,b,c,d);ctx.strokeStyle=id===selected.split(':')[0]?'#39dcff':tint(reading(id));ctx.strokeRect(a,b,c,d);ctx.fillStyle='#d6e8ed';ctx.font='600 11px system-ui';ctx.fillText(id.toUpperCase(),a+8,b+17,c-12);const v=reading(id);if(Number.isFinite(v))ctx.fillText(num(v,overlay==='thermal'?'°C':'%'),a+8,b+32,c-12);hits.push({id,p:[[a,b],[a+c,b],[a+c,b+d],[a,b+d]]});}return;}
    const projected=shapes.map(s=>{let pts=s.points;if(s.rotor){const angle=s.id==='gpu'?gpuSpin:spin;const {local,apply}=s.rotor; const o=s.rotor.origin,ca=Math.cos(angle),sa=Math.sin(angle);pts=local.map(p=>apply([o[0]+(p[0]-o[0])*ca-(p[1]-o[1])*sa,o[1]+(p[0]-o[0])*sa+(p[1]-o[1])*ca,p[2]]));}
      const p=pts.map(v=>project(v,s.id));const z0=p.reduce((n,v)=>n+v[2],0)/p.length;let depth=s.fanAnchor?project(s.fanAnchor,s.id)[2]+s.fanLayer:z0;if(form==='laptop'){if(s.basePlane){const y=s.fanAnchor?s.fanAnchor[1]+s.fanLayer*.1:s.points.reduce((n,v)=>n+v[1],0)/s.points.length;depth=1000+y*10+((offsets[s.id]?.[1]||0)*explode)*10+z0*.006;}else depth=Math.cos(yaw)>=0?z0-2000:z0+3000;}return {...s,p,z:depth};}).sort((a,b)=>a.z-b.z);hits=[];
    const selection=selected.split(':')[0];
    for(const f of projected){ctx.beginPath();f.p.forEach((p,i)=>i?ctx.lineTo(p[0],p[1]):ctx.moveTo(p[0],p[1]));ctx.closePath();
      const xs=f.p.map(p=>p[0]),ys=f.p.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);const area=(x1-x0)*(y1-y0),large=area>1300;if(quality==='performance'&&area<3&&!f.rotor)continue;
      if(large&&quality==='standard'&&y1-y0>3){const g=ctx.createLinearGradient(x0,y0,x1,y1);g.addColorStop(0,shade(f.color,1.2));g.addColorStop(.55,f.color);g.addColorStop(1,shade(f.color,.68));ctx.fillStyle=g;}else ctx.fillStyle=f.color;ctx.fill();
      if(f.id&&overlay==='thermal'&&Number.isFinite(reading(f.id))){ctx.globalAlpha=.38;ctx.fillStyle=tint(reading(f.id));ctx.fill();ctx.globalAlpha=1;}
      if(f.id&&(f.id===selection||f.id===hover)&&large){ctx.globalAlpha=.12;ctx.fillStyle='#39dcff';ctx.fill();ctx.globalAlpha=1;ctx.strokeStyle=f.id===selection?'#64d7e0a8':'#b6f5ffb0';ctx.lineWidth=.85;ctx.stroke();}else if(f.edge||large){ctx.strokeStyle=f.edge||'#080b0e65';ctx.lineWidth=.55;ctx.stroke();}
      hits.push({id:f.id,p:f.p});}
    if(!preview){const id=hover||selection,p=project(centers[id]||centers.board,id),v=reading(id),part=parts.find(x=>x.id===(id==='gpu'&&selected.startsWith('gpu:')?selected:(hover||selected))),label=part?.label||id.toUpperCase(),str=id==='gpu'&&overlay==='thermal'?('Core '+gpuNum(v,'°C')+' / Hotspot '+gpuNum(sample?.gpus?.[selected.startsWith('gpu:')?Number(selected.split(':')[1]):0]?.hotspotC,'°C')):Number.isFinite(v)?num(v,overlay==='thermal'?'°C':'%'):(overlay!=='thermal'&&part?.u&&Number.isFinite(part.v)?num(part.v,part.u):'Not measured');ctx.font='600 12px system-ui';const tw=Math.min(w-24,Math.max(116,ctx.measureText(label).width+26,ctx.measureText(str).width*1.4+26)),xx=clamp(p[0]+25,12,w-tw-12),yy=clamp(p[1]-56,12,h-58);ctx.strokeStyle=tint(v);ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(p[0]+13,yy+34);ctx.lineTo(xx,yy+34);ctx.stroke();ctx.shadowColor='#000a';ctx.shadowBlur=12;ctx.fillStyle='#10151beF';ctx.beginPath();ctx.roundRect(xx,yy,tw,49,7);ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#596971';ctx.stroke();ctx.fillStyle='#9eafb8';ctx.fillText(label,xx+12,yy+16,tw-24);ctx.fillStyle=Number.isFinite(v)?tint(v):'#e3ebed';ctx.font=id==='gpu'&&overlay==='thermal'?'600 12px system-ui':'600 17px system-ui';ctx.fillText(str,xx+12,yy+37,tw-24);ctx.fillStyle=tint(v);ctx.beginPath();ctx.arc(p[0],p[1],3.5,0,Math.PI*2);ctx.fill();}

  }
  function schedule(){if(!raf&&!dead&&visible&&active&&!document.hidden)raf=requestAnimationFrame(draw);}
  function hit(e){const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;for(let i=hits.length-1;i>=0;i--){const f=hits[i];let inside=false;for(let j=0,k=f.p.length-1;j<f.p.length;k=j++){const a=f.p[j],b=f.p[k];if((a[1]>y)!==(b[1]>y)&&x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0])inside=!inside;}if(inside)return f.id;}return '';}
  let drag=null,points=new Map(),pinch=0;
  if(!preview){canvas.addEventListener('pointerdown',e=>{points.set(e.pointerId,[e.clientX,e.clientY]);canvas.setPointerCapture(e.pointerId);drag={x:e.clientX,y:e.clientY,moved:false};if(points.size===2){const [a,b]=[...points.values()];pinch=Math.hypot(a[0]-b[0],a[1]-b[1]);}});canvas.addEventListener('pointermove',e=>{if(points.has(e.pointerId)){points.set(e.pointerId,[e.clientX,e.clientY]);if(points.size===2){const [a,b]=[...points.values()],n=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pinch)zoom=clamp(zoom*n/pinch,.65,1.65);pinch=n;drag.moved=true;}else if(drag){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.abs(dx)+Math.abs(dy)>1){drag.moved=true;yaw+=dx*.009;pitch=clamp(pitch+dy*.007,-.65,.85);drag.x=e.clientX;drag.y=e.clientY;}}schedule();}else{const h=hit(e);if(h!==hover){hover=h;canvas.style.cursor=h?'pointer':'grab';schedule();}}});const end=e=>{if(e.type==='pointerup'&&drag&&!drag.moved&&points.size===1){const id=hit(e);if(id)onSelect(id);}points.delete(e.pointerId);drag=null;pinch=0;};canvas.addEventListener('pointerup',end);canvas.addEventListener('pointercancel',end);canvas.addEventListener('pointerleave',()=>{hover='';schedule();});canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.65,1.65);schedule();},{passive:false});canvas.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-','Home'].includes(e.key))return;e.preventDefault();if(e.key==='Home'){yaw=.48;pitch=.23;zoom=1;}else if(e.key==='+'||e.key==='-')zoom=clamp(zoom+(e.key==='+'?.12:-.12),.65,1.65);else if(e.key==='ArrowLeft'||e.key==='ArrowRight')yaw+=e.key==='ArrowLeft'?-.15:.15;else pitch=clamp(pitch+(e.key==='ArrowUp'?-.12:.12),-.65,.85);schedule();});}
  const ro=new ResizeObserver(schedule);ro.observe(canvas);const io=new IntersectionObserver(es=>{visible=es[0].isIntersecting;if(visible)schedule();else if(raf){cancelAnimationFrame(raf);raf=0;}});io.observe(canvas);document.addEventListener('visibilitychange',schedule);build();schedule();
  return {form(v){if(v!==form){form=v;cutaway=false;yaw=.48;pitch=form==='laptop'?.55:.23;zoom=1;build();schedule();}},cutaway(v){if(v!==cutaway){cutaway=v;build();schedule();if(!reduce.matches&&quality==='standard')canvas.animate([{opacity:.35,transform:'scale(.98)'},{opacity:1,transform:'scale(1)'}],{duration:260,easing:'ease-out'});}},live(v){if(v!==live){live=v;schedule();}},update(s,p,id){sample=s;if(JSON.stringify(p.map(x=>[x.id,x.count]))!==JSON.stringify(parts.map(x=>[x.id,x.count]))){parts=p;build();}else parts=p;selected=id;schedule();},rotate(){yaw+=Math.PI/4;schedule();},zoom(n){zoom=clamp(zoom*n,.65,1.65);schedule();},reset(){yaw=.48;pitch=.23;zoom=1;schedule();},explode(v){target=v?1:0;schedule();},overlay(v){overlay=v;schedule();},quality(v){quality=v;schedule();},active(v){active=v;if(v)schedule();else if(raf){cancelAnimationFrame(raf);raf=0;}},destroy(){dead=true;ro.disconnect();io.disconnect();document.removeEventListener('visibilitychange',schedule);if(raf)cancelAnimationFrame(raf);}};
}
function monitoredFormFactor(inventory){return ['desktop','laptop','all-in-one'].includes(inventory?.formFactor)?inventory.formFactor:'unknown';}
function hardwareExplorer(root, switchView){
  let sample=null,inventory=null,history=[],selected='cpu',active=false,identity='',since=0,parts=[],quality='standard',visible=true;
  const wrap=el('section',null,'hx');wrap.hidden=true;const list=el('div',null,'hx-list'),canvas=el('canvas',null,'hx-scene');canvas.tabIndex=0;canvas.setAttribute('aria-label','Logical 3D PC. Drag or use arrow keys to rotate, plus or minus to zoom. Select components using the hardware list.');
  const name=el('h2','Processor'),model=el('p',null,'hx-model'),value=el('strong','N/A','hx-value'),unit=el('span','Utilization','hx-unit'),details=el('dl'),chart=el('canvas',null,'hx-chart'),historyLabel=el('p','No history','hx-note'),historyMetric=el('select');historyMetric.setAttribute('aria-label','Component history metric');chart.tabIndex=0;chart.setAttribute('aria-label','Component history. Arrow keys inspect observations, Escape returns to latest.');let series=[],seriesKey='',pin=null;
  const statusLine=el('span','Awaiting sample','hx-state'),legend=el('span','Activity · actual reported values','hx-note');
  const scene=rigScene(canvas,id=>select(id));let form='unknown',cutaway=false;const formLabel=el('span','FORM FACTOR NOT REPORTED','hx-kicker');const tools=el('div',null,'hx-tools');
  const tool=(label,fn)=>{const b=button(label,fn,'hx-tool');tools.append(b);return b;};const cameraTools=[tool('Rotate ↻',()=>scene.rotate()),tool('Zoom +',()=>scene.zoom(1.15)),tool('Zoom −',()=>scene.zoom(1/1.15)),tool('Reset',()=>scene.reset())];let exploded=false;const exp=tool('Explode',()=>{exploded=!exploded;scene.explode(exploded);exp.setAttribute('aria-pressed',String(exploded));});exp.setAttribute('aria-pressed','false');const laptopToggle=tool('Internal cutaway',()=>{cutaway=!cutaway;scene.cutaway(cutaway);laptopToggle.textContent=cutaway?'Exterior view':'Internal cutaway';laptopToggle.setAttribute('aria-pressed',String(cutaway));});laptopToggle.hidden=true;laptopToggle.setAttribute('aria-pressed','false');
  const overlay=el('select');overlay.setAttribute('aria-label','Visualization overlay');[['activity','Activity'],['thermal','Thermal']].forEach(([v,t])=>{const o=el('option',t);o.value=v;overlay.append(o);});overlay.onchange=()=>{scene.overlay(overlay.value);legend.textContent=overlay.value==='thermal'?'GPU tint uses core temperature; hotspot is a separate sensor, not a thermal image. Bands: <40 blue · 40–60 mint · 60–75 amber · 75–85 orange · >85 red. Not safety limits.':'Activity · actual reported values';};tools.append(overlay);
  const q=el('select');q.setAttribute('aria-label','Rendering quality');[['standard','Standard 3D'],['performance','Performance'],['2d','2D schematic']].forEach(([v,t])=>{const o=el('option',t);o.value=v;q.append(o);});q.onchange=()=>{quality=q.value;root.classList.toggle('gpu-performance',quality!=='standard');scene.quality(quality);for(const b of [...cameraTools,exp,laptopToggle])b.disabled=quality==='2d';syncFans();};tools.append(q);
  const signalStrip=el('div',null,'hx-signals'),signalValues=[];for(const label of ['CPU load','GPU 1 load','Memory load','CPU power','GPU 1 power']){const v=el('strong','N/A');signalValues.push(v);signalStrip.append(add(el('div'),el('small',label),v));}const fanBox=el('div',null,'hx-fans');const fanNote=el('p','GPU model motion follows the selected adapter’s reported fan channels when available (representative speed, not physical fan mapping). Other model fans are illustrative. Anonymous RPM channels are separate; readings may overlap.','hx-note');const stage=add(el('div',null,'hx-stage'),add(el('div',null,'hx-stage-top'),formLabel,statusLine),canvas,add(el('div',null,'hx-stage-bottom'),el('span','DRAG TO ORBIT · SCROLL TO ZOOM','hx-kicker'),el('span','LOGICAL MODEL','hx-kicker')),signalStrip,tools,legend,fanNote,fanBox);
  const threadMap=el('div',null,'hx-threads');threadMap.hidden=true;const inspector=add(el('aside',null,'hx-inspector'),el('p','COMPONENT INSPECTOR','hx-kicker'),name,model,add(el('div',null,'hx-hero-value'),value,unit),details,threadMap,el('h3','Signal history'),historyMetric,chart,historyLabel);
  wrap.append(add(el('div',null,'hx-head'),add(el('div'),el('p','RIGMONITOR / SPATIAL TELEMETRY','eyebrow'),el('h2','Hardware Explorer'),el('p','Explore the detected hardware logically. The model and its physical placement are illustrative; an unknown form factor uses an open test stand.','hx-note'))),add(el('div',null,'hx-grid'),add(el('aside',null,'hx-nav'),el('p','HARDWARE INDEX','hx-kicker'),list),stage,inspector));root.after(wrap);
  const n=(v,u='',factor=1)=>num(v,u,factor);const valid=Number.isFinite;const diff=(a,b)=>valid(a)&&valid(b)&&a>=b?a-b:null;
  function descriptors(){const s=sample||{},i=inventory||{},g=s.gpus||[],f=s.fansRpm||[],d=s.drives||[];return [{id:'cpu',label:'Processor',model:i.cpu?.join(' · '),v:s.cpu,u:'%',fields:[['Clock',n(s.cpuMHz,' MHz')],['Package temperature',n(s.cpuC,' °C')],['Package power',n(s.cpuW,' W')],['Logical processors',s.cores?.length||'N/A']],series:[['Utilization','%',r=>r.cpu],['Temperature','°C',r=>r.cpuC],['Power',' W',r=>r.cpuW],['Clock',' MHz',r=>r.cpuMHz],...(s.cores||[]).map((_,j)=>['Logical CPU '+(j+1),'%',r=>r.cores?.[j]])]},{id:'ram',label:'Memory',model:'Physical memory · slot layout unknown',v:s.load,u:'%',fields:[['Used',n(s.used,' GiB',2**30)],['Total',n(s.total,' GiB',2**30)],['Available',n(diff(s.total,s.used),' GiB',2**30)],['Reported speed',i.memorySpeedMTs?.map(x=>n(x,' MT/s')).join(' · ')]],series:[['Utilization','%',r=>r.load],['Used',' GiB',r=>valid(r.used)?r.used/2**30:null]]},{id:'board',label:'Motherboard',model:i.board,fields:[['BIOS',i.bios],['Operating system',i.os]],series:[]},{id:'gpu',label:'Graphics',model:g.length?`${g.length} reported adapter(s) · logical module`:i.graphics?.join(' · '),v:g[0]?.load,u:'%',fields:[['Adapter inventory',i.graphics?.join(' · ')],['Reported adapters',g.length]],series:[]},...g.map((x,j)=>gpuInspector(x,j,history)),{id:'storage',label:'Storage',model:'Aggregate activity · independent device lists',count:d.length,fields:[['Read',n(s.readBps,' KiB/s',1024)],['Write',n(s.writeBps,' KiB/s',1024)],['Disk models',i.disks?.join(' · ')],...(s.volumes||[]).map(v=>[v.letter,n(diff(v.size,v.free),' GiB',2**30)+' used / '+n(v.size,' GiB',2**30)])],series:[['Read',' KiB/s',r=>valid(r.readBps)?r.readBps/1024:null],['Write',' KiB/s',r=>valid(r.writeBps)?r.writeBps/1024:null]]},...d.map(x=>({id:'storage:'+x.index,label:'Disk '+n(x.index),model:'Physical drive · model association unknown',v:x.tempC,u:' °C',fields:[['Reported health',x.health]],series:[['Temperature','°C',r=>r.drives?.find(y=>y.index===x.index)?.tempC]]})),...(form==='laptop'?[{id:'battery',label:'Battery',model:'Illustrative battery; battery telemetry not reported',fields:[['Battery sensors','N/A']],series:[]}]:[]),{id:'fans',label:'Cooling',model:'Anonymous reported fan channels',fields:[['Channels',f.length]],series:[]},...f.map((v,j)=>({id:'fans:'+j,label:'Fan '+(j+1),model:'Anonymous channel · location unknown',v,u:' RPM',fields:[['Channel order','Not a stable hardware ID']],series:[['Speed',' RPM',r=>r.ts>=suffixStart(history,x=>String(x?.fansRpm?.length||0))&&r.fansRpm?.length===f.length?r.fansRpm[j]:null]]}))];}
  let buttons=new Map(),lastList='';function select(id){if(id==='gpu'&&parts.some(x=>x.id==='gpu:0'))id=selected.startsWith('gpu:')?selected:'gpu:0';if(!parts.some(x=>x.id===id))return;selected=id;pin=null;seriesKey='';renderInspector();if(active&&quality==='standard'&&!matchMedia('(prefers-reduced-motion: reduce)').matches)inspector.animate([{opacity:.72,transform:'translateY(3px)'},{opacity:1,transform:'translateY(0)'}],{duration:180,easing:'ease-out'});scene.update(sample,parts,selected);}
  function renderInspector(){const p=parts.find(x=>x.id===selected)||parts[0];if(!p)return;for(const [id,b] of buttons)b.setAttribute('aria-pressed',String(id===p.id));name.textContent=p.label;model.textContent=p.model||'Inventory not reported';value.textContent=n(p.v,p.u);unit.textContent=p.u==='%'?'Utilization':p.u===' RPM'?'Reported speed':p.u?'Reported temperature':'Inventory / readings';details.replaceChildren(...p.fields.flatMap(([k,v])=>[el('dt',k),el('dd',v===null||v===undefined||v===''?'N/A':String(v))]));threadMap.hidden=p.id!=='cpu'||!sample?.cores?.length;if(!threadMap.hidden){const cores=sample.cores;if(threadMap.children.length!==cores.length){threadMap.replaceChildren(...cores.map((_,j)=>{const b=button(String(j+1),()=>{historyMetric.value='Logical CPU '+(j+1);pin=null;drawHistory();},'hx-thread');return b;}));}cores.forEach((v,j)=>{const b=threadMap.children[j];b.title='Logical CPU '+(j+1)+' · '+n(v,'%');b.setAttribute('aria-label',b.title);b.style.backgroundColor=valid(v)?'rgba(57,220,255,'+(.10+.65*v/100)+')':'#182228';});}series=p.series;const key=p.id+':'+series.map(x=>x[0]).join();if(key!==seriesKey){seriesKey=key;historyMetric.replaceChildren(...series.map(([label])=>el('option',label)));historyMetric.disabled=!series.length;pin=null;}drawHistory();}
  function drawHistory(){if(!active||!chart.clientWidth)return;const w=chart.clientWidth,h=chart.clientHeight,dpr=Math.min(devicePixelRatio||1,1.5);chart.width=w*dpr;chart.height=h*dpr;const c=chart.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);const metric=series[historyMetric.selectedIndex],last=history.at(-1)?.ts;if(!metric||!last){historyLabel.textContent='No historical readings available';return;}const [,u,get]=metric,format=v=>u===' V'?gpuNum(v,u,3):u===' RPM'?gpuNum(v,u,0):n(v,u),rows=history.filter(r=>r.ts>=last-120000&&(!selected.includes(':')||selected.startsWith('gpu:')||r.ts>=since)),vals=rows.map(get).filter(valid);if(!vals.length){historyLabel.textContent='No measured values in this window';return;}const lo=Math.min(0,...vals),hi=Math.max(u==='%'?100:1,...vals),x=t=>8+(t-last+120000)/120000*(w-16),y=v=>h-16-(v-lo)/(hi-lo)*(h-28);c.strokeStyle='#263941';for(let j=0;j<4;j++){c.beginPath();c.moveTo(8,10+j*(h-26)/3);c.lineTo(w-8,10+j*(h-26)/3);c.stroke();}let prev=null;c.strokeStyle='#39dcff';c.lineWidth=2;c.beginPath();for(const r of rows){const v=get(r);if(!valid(v)){prev=null;continue;}if(prev===null||r.ts-prev>5000)c.moveTo(x(r.ts),y(v));else c.lineTo(x(r.ts),y(v));prev=r.ts;}c.stroke();if(pin!==null&&!rows.some(r=>r.ts===pin))pin=null;const r=rows.find(r=>r.ts===pin)||rows.at(-1);if(r&&valid(get(r))){c.fillStyle='#39dcff';c.beginPath();c.arc(x(r.ts),y(get(r)),3,0,Math.PI*2);c.fill();}historyLabel.textContent='2 min · '+(pin!==null?new Date(pin).toLocaleTimeString()+' · '+format(get(r))+' · ':'')+'MIN '+format(Math.min(...vals))+' / AVG '+format(vals.reduce((a,b)=>a+b,0)/vals.length)+' / MAX '+format(Math.max(...vals));}
  chart.onclick=e=>{const r=chart.getBoundingClientRect(),end=history.at(-1)?.ts;if(!end||!history.length)return;const t=end-120000+Math.max(0,Math.min(1,(e.clientX-r.left-8)/(r.width-16)))*120000;pin=history.reduce((a,b)=>Math.abs(a.ts-t)<Math.abs(b.ts-t)?a:b).ts;drawHistory();};chart.onkeydown=e=>{if(e.key==='Escape'){pin=null;drawHistory();}if(['ArrowLeft','ArrowRight'].includes(e.key)&&history.length){e.preventDefault();let j=pin===null?history.length-1:history.findIndex(r=>r.ts===pin);pin=history[Math.max(0,Math.min(history.length-1,j+(e.key==='ArrowLeft'?-1:1)))].ts;drawHistory();}};historyMetric.onchange=()=>{pin=null;drawHistory();};
  const fanNodes=[];function syncFans(){const f=sample?.fansRpm||[];while(fanNodes.length>f.length)fanNodes.pop().node.remove();while(fanNodes.length<f.length){const j=fanNodes.length,blade=el('span',null,'hx-blade'),v=el('strong'),node=button('',()=>select('fans:'+j),'hx-fan');const rotor=svgNode('svg',{viewBox:'0 0 40 40','aria-hidden':'true'});rotor.append(svgNode('circle',{cx:20,cy:20,r:19,fill:'#17272e',stroke:'#49646e'}));for(let k=0;k<7;k++)rotor.append(svgNode('path',{d:'M20 18 Q24 3 30 8 Q35 12 24 21 Z',fill:'#82aab4',transform:'rotate('+k*360/7+' 20 20)'}));rotor.append(svgNode('circle',{cx:20,cy:20,r:4,fill:'#c2e2e8'}));blade.append(rotor);node.append(blade,add(el('span'),el('small','Fan '+(j+1)),v));fanBox.append(node);fanNodes.push({node,blade,v});}const fresh=sample&&!main.classList.contains('is-offline')&&Date.now()-sample.ts<15000;scene.live(Boolean(fresh&&active&&visible&&!document.hidden));main.classList.toggle('sample-stale',Boolean(sample&&!fresh));statusLine.textContent=!sample?'Awaiting sample':fresh?'Live sample':'Last-known / stale';fanNodes.forEach(({blade,v},j)=>{v.textContent=n(f[j],' RPM');blade.style.animationDuration=valid(f[j])&&f[j]>0?Math.max(.35,2.8-f[j]/1800)+'s':'0s';blade.classList.toggle('spinning',Boolean(fresh&&active&&visible&&!document.hidden&&quality==='standard'&&valid(f[j])&&f[j]>0));});}
  const observer=new IntersectionObserver(e=>{visible=e[0].isIntersecting;syncFans();});observer.observe(wrap);const resize=new ResizeObserver(drawHistory);resize.observe(chart);document.addEventListener('visibilitychange',syncFans);const tick=setInterval(syncFans,1000);
  function update(rows,inv){const prevOrder=gpuOrder(sample);history=rows;sample=rows.at(-1)||null;if(selected.startsWith('gpu:')&&prevOrder!==gpuOrder(sample)){selected='cpu';pin=null;}inventory=inv;const nextForm=monitoredFormFactor(inv);if(nextForm!==form){form=nextForm;cutaway=false;laptopToggle.hidden=form!=='laptop';laptopToggle.textContent='Internal cutaway';laptopToggle.setAttribute('aria-pressed','false');scene.form(form);}formLabel.textContent=form==='unknown'?'FORM FACTOR NOT REPORTED':form.toUpperCase()+' / REPORTED';[num(sample?.cpu,'%'),num(sample?.gpus?.[0]?.load,'%'),num(sample?.load,'%'),num(sample?.cpuW,' W'),num(sample?.gpus?.[0]?.powerW,' W')].forEach((v,j)=>signalValues[j].textContent=v);const sig=JSON.stringify([gpuSignature(sample),sample?.drives?.map(x=>x.index)]);if(sample){if(identity&&identity!==sig){since=sample.ts;pin=null;}if(!identity)since=history[0]?.ts||0;identity=sig;}parts=descriptors();if(!parts.some(x=>x.id===selected))selected='cpu';const key=parts.map(p=>p.id+':'+p.label).join('|');if(key!==lastList){lastList=key;buttons.clear();list.replaceChildren();for(const p of parts){const b=button(p.label,()=>select(p.id),'hx-item'+(p.id.includes(':')?' sub':''));b.setAttribute('aria-pressed','false');b.setAttribute('aria-label',p.label);list.append(b);buttons.set(p.id,b);}}if(active){renderInspector();scene.update(sample,parts,selected);}syncFans();}
  const commandKeys=['hx-open','hx-close','hx-reset'];commandActions.set('hx-open',{name:'Open Hardware Explorer',desc:'Spatial monitoring',run:()=>switchView(true)});commandActions.set('hx-close',{name:'Return to Live Dashboard',desc:'Telemetry instruments',run:()=>switchView(false)});commandActions.set('hx-reset',{name:'Reset Explorer camera',desc:'Spatial monitoring',run:()=>{switchView(true);scene.reset();}});
  scene.active(false);return {wrap,update,active(v){active=v;wrap.hidden=!v;scene.active(v);if(v){renderInspector();scene.update(sample,parts,selected);}syncFans();},destroy(){clearInterval(tick);observer.disconnect();resize.disconnect();document.removeEventListener('visibilitychange',syncFans);scene.destroy();commandKeys.forEach(k=>commandActions.delete(k));wrap.remove();}};
}

function monitor() {
  main.classList.add('monitor-page');
  const root = el('section', null, 'monitor');
  const time = el('span', 'Waiting for hardware samples', 'sample-time');
  const overview = add(el('div', null, 'monitor-section'), add(el('div', null, 'monitor-top'), el('h2', 'Live overview'), time));
  const metrics = el('div', null, 'metric-grid');
  const cards = [ ['CPU utilization','CPU','cpu'], ['GPU 1 utilization','GPU','gpu'], ['Memory usage','RAM','ram'], ['CPU temperature','TEMP','temp'] ].map(([label, tag, cls],i) => {
    const val = el('strong', '—'), sub = el('p', 'Awaiting sample', 'metric-sub');
    const ring=svgNode('svg',{viewBox:'0 0 104 104','aria-hidden':'true',class:'gauge-svg'});
    ring.append(svgNode('circle',{cx:52,cy:52,r:43,class:'gauge-track'}));for(let j=0;j<40;j++){const a=(j/40)*Math.PI*2;ring.append(svgNode('line',{x1:52+Math.cos(a)*48,y1:52+Math.sin(a)*48,x2:52+Math.cos(a)*(j%5===0?50:49),y2:52+Math.sin(a)*(j%5===0?50:49),class:'gauge-tick'}));}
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
  const palettes = ['#39dcff','#a994f5','#58d5ad','#f3ad66','#ed8299','#8aaef8','#d4ce76','#67c4c9'];
  const seriesColor=(name,i)=>name==='CPU'?'#39dcff':name.startsWith('RAM')?'#58d5ad':name==='GPU 1'?'#a994f5':palettes[(i+1)%palettes.length];
  const modes = {
    'Utilization': {unit:'%', min:0, max:100, series:[['CPU',s=>s.cpu],['GPU 1',s=>s.gpus[0]?.load],['RAM',s=>s.load]]},
    'Temperature': {unit:'°C', series:[['CPU',s=>s.cpuC],['GPU 1',s=>s.gpus[0]?.tempC]]},
    'Power': {unit:' W',min:0, series:[['CPU',s=>s.cpuW],['GPU 1',s=>s.gpus[0]?.powerW]]},
    'Clock speed': {unit:' MHz',min:0, series:[['CPU',s=>s.cpuMHz],['GPU 1',s=>s.gpus[0]?.clockMHz]]},
    'Network': {unit:' KiB/s',min:0, series:[['Receive',s=>s.rxBps==null?null:s.rxBps/1024],['Send',s=>s.txBps==null?null:s.txBps/1024]]},
    'Disk activity': {unit:' KiB/s',min:0, series:[['Read',s=>s.readBps==null?null:s.readBps/1024],['Write',s=>s.writeBps==null?null:s.writeBps/1024]]},
    'Memory': {unit:' GiB',min:0, series:[['RAM used',s=>s.used==null?null:s.used/2**30],['GPU 1 VRAM',s=>s.gpus[0]?.vramMiB==null?null:s.gpus[0].vramMiB/1024]]},
    'GPU voltage': {unit:' V',min:0,series:[['No voltage readings',()=>null]]},
    'GPU fan control': {unit:'%',min:0,max:100,series:[['No fan control readings',()=>null]]},
    'GPU fan RPM': {unit:' RPM',min:0,series:[['No named fan channels',()=>null]]},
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
    nav.append(button(heading,()=>{setCollapsed(false);switchView(false);wrap.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}));
  }
  section('processor','Processor & memory');section('graphics','Graphics');section('activity','Storage & network');section('system','System inventory');
  main.append(root);
  const viewTabs=el('div',null,'view-tabs');let explorer;
  const dashboardTab=button('Live Dashboard',()=>switchView(false));const explorerTab=button('Hardware Explorer',()=>switchView(true));
  function switchView(v){root.hidden=v;explorer.active(v);dashboardTab.setAttribute('aria-pressed',String(!v));explorerTab.setAttribute('aria-pressed',String(v));syncDashboardFans();if(!v)schedule();}
  viewTabs.append(dashboardTab,explorerTab);root.before(viewTabs);explorer=hardwareExplorer(root,switchView);dashboardTab.setAttribute('aria-pressed','true');explorerTab.setAttribute('aria-pressed','false');
  function metric(i,v,sub,percent){const c=cards[i];if(c.val.textContent!==v){c.val.textContent=v;c.val.classList.remove('value-change');if(!matchMedia('(prefers-reduced-motion: reduce)').matches){void c.val.offsetWidth;c.val.classList.add('value-change');}}c.sub.textContent=sub;if(i<3)c.arc.style.strokeDashoffset=String(100-Math.max(0,Math.min(100,percent??0)));c.card.classList.toggle('no-reading',v==='N/A');}
  function syncPulse(s){const gpuGet=gpuHistory(rows,0,'load');const getters=[r=>r.cpu,gpuGet,r=>r.load,r=>r.cpuC];getters.forEach((get,i)=>{const vals=rows.slice(-30).map(get).filter(Number.isFinite);sparkline(cards[i].sparkPath,rows,get,i===3?Math.min(0,...vals):0,i===3?Math.max(100,...vals):100);});const recent=rows.slice(-12);barPairs.forEach((pair,i)=>{const row=recent[i-(12-recent.length)];const slot=pair[0].parentElement;slot.disabled=!row;slot.title=row?new Date(row.ts).toLocaleTimeString()+' · CPU '+num(row.cpu,'%')+' · GPU '+num(gpuGet(row),'%'):'No sample';[row?.cpu,row?gpuGet(row):null].forEach((v,j)=>{pair[j].style.transform='scaleY('+Math.max(0,Math.min(1,(v??0)/100))+')';pair[j].classList.toggle('missing',v==null);});});[num(s?.cpuW,' W'),num(s?.gpus[0]?.powerW,' W'),num(s?.rxBps,' KiB/s',1024),num(s?.txBps,' KiB/s',1024)].forEach((v,i)=>signalValues[i].textContent=v);}

  // Persistent instrumentation: update values in place, retaining focus and motion.
  const percent=(used,total)=>Number.isFinite(used)&&Number.isFinite(total)&&total>0?100*used/total:null;
  function inspectMode(mode){switchView(false);group.value=mode;group.dispatchEvent(new Event('change'));chart.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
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
  function gpuFanWidget(p,key,label,rpm){const w=widget(p,key,()=>{const blade=rotorIcon(),name=el('span'),v=el('strong');return {node:add(el('div',null,'instrument-stat gpu-fan-stat'),blade,add(el('div'),name,v)),blade,name,v};});w.name.textContent=label;w.v.textContent=gpuNum(rpm,' RPM',0);w.blade.classList.toggle('spinning',Number.isFinite(rpm)&&rpm>0);w.blade.style.animationDuration=Number.isFinite(rpm)&&rpm>0?Math.max(.45,Math.min(2.8,2.8-rpm/1800))+'s':'0s';}
  function gpuSection(p,key,label){const w=widget(p,key,()=>({node:el('h3',label,'gpu-subheading')}));w.node.textContent=label;}
  function syncDetails(s){
    for(const sec of sections.values())for(const p of sec.panels.values())p.seen=false;
    const wait=s?'This device did not report these sensors.':'Waiting for the first hardware sample.';
    if(s||inv){
      const cpu=instrument('processor','cpu','Processor','CPU','Utilization');description(cpu,'model',inv?.cpu?.join(' · ')||'Processor model not reported');meter(cpu,'load','Utilization',num(s?.cpu,'%'),s?.cpu,'','cyan');reading(cpu,'clock','Clock speed',num(s?.cpuMHz,' MHz'));reading(cpu,'temp','Temperature',num(s?.cpuC,' °C'));reading(cpu,'power','Power',num(s?.cpuW,' W'));reading(cpu,'count','Logical processors',s?.cores?.length?String(s.cores.length):'N/A');finish(cpu);
      const ram=instrument('processor','memory','System memory','RAM','Memory');description(ram,'desc','Physical memory');meter(ram,'load','Utilization',num(s?.load,'%'),s?.load, num(s?.used,' GiB',2**30)+' used / '+num(s?.total,' GiB',2**30)+' total','mint');reading(ram,'used','Used',num(s?.used,' GiB',2**30));reading(ram,'total','Total',num(s?.total,' GiB',2**30));reading(ram,'speed','Memory speed',inv?.memorySpeedMTs?.map(v=>num(v,' MT/s')).join(', ')||'N/A');finish(ram);
      if(s?.cores?.length){const cores=instrument('processor','cores','Logical processor load','THREADS');const w=widget(cores,'coregrid',()=>({node:el('div',null,'instrument-core-grid')}));if(w.node.children.length!==s.cores.length){w.node.replaceChildren(...s.cores.map((_,i)=>add(el('div',null,'instrument-core'),add(el('div',null,'instrument-core-head'),el('span','CPU '+(i+1)),el('strong')),add(el('div',null,'instrument-track'),el('i',null,'instrument-fill')))));}s.cores.forEach((v,i)=>{const c=w.node.children[i];c.children[0].lastChild.textContent=num(v,'%');c.lastChild.firstChild.style.transform='scaleX('+((v??0)/100)+')';c.lastChild.classList.toggle('unmeasured',v==null);});finish(cores);}else unavailable('processor','cores-empty','Logical processor load','THREADS',wait);
    }else unavailable('processor','processor-empty','Processor & memory','CPU / RAM',wait);
    const gpus=s?.gpus||[];
    if(!gpus.length){if(inv?.graphics?.length){const p=instrument('graphics','gpu-inventory','Detected graphics adapters','GPU');description(p,'models',inv.graphics.join(' · '));description(p,'state',wait);finish(p);}else unavailable('graphics','gpu-empty','Graphics adapters','GPU',wait);}
    gpus.forEach((gpu,i)=>{const p=instrument('graphics','gpu-'+i,gpu.name||'Graphics adapter '+(i+1),'GPU '+(i+1),i===0?'Utilization':null);meter(p,'load','Utilization',num(gpu.load,'%'),gpu.load,'','violet');meter(p,'vram','Video memory',num(percent(gpu.vramMiB,gpu.vramTotalMiB),'%'),percent(gpu.vramMiB,gpu.vramTotalMiB),num(gpu.vramMiB,' MiB')+' used / '+num(gpu.vramTotalMiB,' MiB')+' total','violet');gpuSection(p,'thermal-head','THERMAL / °C');reading(p,'temp','Core temperature',gpuField(gpu,'tempC',' °C'));reading(p,'hotspot','Hotspot temperature',gpuField(gpu,'hotspotC',' °C'));gpuSection(p,'clock-head','FREQUENCY / MHz');reading(p,'clock','Core clock',gpuField(gpu,'clockMHz',' MHz'));reading(p,'memory-clock','Memory clock',gpuField(gpu,'memoryClockMHz',' MHz'));gpuSection(p,'electrical-head','ELECTRICAL');reading(p,'power','Power',gpuField(gpu,'powerW',' W'));reading(p,'voltage','Core voltage',gpuField(gpu,'voltageV',' V'));gpuSection(p,'cooling-head','GPU COOLING / REPORTED');meter(p,'fan-pct','Fan control',gpuField(gpu,'fanPct','%'),gpu.fanPct,'Reported control percentage · not derived from RPM','cyan');const fans=gpuFanList(gpu);fans.forEach((f,j)=>gpuFanWidget(p,'gpu-fan-'+j,'Fan '+(j+1)+' · '+f.name,f.rpm));if(!fans.length)description(p,'no-fans','Named GPU fan channels not reported.');finish(p);});
    if(!s)unavailable('activity','activity-empty','Storage & network','I/O',wait);else{
      const disk=instrument('activity','disk-io','Disk activity','STORAGE I/O','Disk activity');trend(disk,'read','Read',num(s.readBps,' KiB/s',1024),r=>r.readBps,'cyan');trend(disk,'write','Write',num(s.writeBps,' KiB/s',1024),r=>r.writeBps,'violet');finish(disk);
      const net=instrument('activity','network','Network throughput','NETWORK','Network');trend(net,'rx','Receive ↓',num(s.rxBps,' KiB/s',1024),r=>r.rxBps,'cyan');trend(net,'tx','Send ↑',num(s.txBps,' KiB/s',1024),r=>r.txBps,'pink');finish(net);
      if(s.volumes?.length){const p=instrument('activity','volumes','Storage volumes','CAPACITY');s.volumes.forEach((v,i)=>{const used=Number.isFinite(v.size)&&Number.isFinite(v.free)?v.size-v.free:null,load=percent(used,v.size);meter(p,'vol-'+i,v.letter+' drive',num(load,'% used'),load,num(v.free,' GiB',2**30)+' free / '+num(v.size,' GiB',2**30)+' total','cyan');});finish(p);}else unavailable('activity','volumes-empty','Storage volumes','CAPACITY',wait);
      if(s.drives?.length){const p=instrument('activity','drives','Physical drives','HEALTH');s.drives.forEach((d,i)=>{const w=widget(p,'drive-'+i,()=>{const name=el('strong'),health=el('span',null,'drive-health'),temp=el('strong');return {node:add(el('div',null,'drive-tile'),add(el('div'),name,health),add(el('div',null,'drive-temperature'),el('small','Temperature'),temp)),name,health,temp};});w.name.textContent='Disk '+num(d.index);w.health.textContent=d.health||'Unknown';w.health.dataset.health=d.health||'Unknown';w.temp.textContent=num(d.tempC,' °C');});finish(p);}else unavailable('activity','drives-empty','Physical drives','HEALTH',wait);
    }
    if(inv||s){const p=instrument('system','hardware','Hardware inventory','SYSTEM');for(const [key,label,value] of [['cpu','Processor',inv?.cpu?.join(', ')],['gpu','Graphics',inv?.graphics?.join(', ')],['form','Form factor',monitoredFormFactor(inv)],['board','Motherboard',inv?.board],['bios','BIOS',inv?.bios],['os','Windows',inv?.os],['speed','Memory speed',inv?.memorySpeedMTs?.map(v=>num(v,' MT/s')).join(', ')],['disks','Disk models',inv?.disks?.join(', ')],['uptime','Uptime',num(s?.uptimeS,' h',3600)]])reading(p,key,label,value||'N/A');finish(p);}else unavailable('system','inventory-empty','Hardware inventory','SYSTEM','Waiting for hardware inventory.');
    if(s?.fansRpm?.length){const p=instrument('system','fans','Anonymous cooling channels','COOLING','Fans');s.fansRpm.forEach((v,i)=>reading(p,'fan-'+i,'Fan '+(i+1),num(v,' RPM')));finish(p);}else unavailable('system','fans-empty','Anonymous cooling channels','COOLING',wait);
    for(const sec of sections.values()){for(const [k,p] of sec.panels)if(!p.seen){p.node.remove();sec.panels.delete(k);} /* Keep order stable when sensor availability changes. */}
  }
  function schedule(){if(!frame&&!root.hidden&&!document.hidden)frame=requestAnimationFrame(()=>{frame=0;draw();});}
  function draw(){
    const mode=modes[group.value],format=v=>mode.unit===' V'?gpuNum(v,mode.unit,3):mode.unit===' RPM'?gpuNum(v,mode.unit,0):num(v,mode.unit), latest=rows.at(-1), end=latest?.ts??Date.now(), start=end-duration;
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
    g.font='10px system-ui';g.fillStyle='#97a3ae';g.textBaseline='middle';g.textAlign='right';g.lineWidth=1;
    for(let i=0;i<=4;i++){const val=min+(max-min)*i/4,yy=y(val);g.strokeStyle='#30363e';g.beginPath();g.moveTo(left,yy);g.lineTo(right,yy);g.stroke();g.fillText(format(val),left-7,yy,left-8);}
    g.textAlign='center';for(let i=0;i<=4;i++){const xx=left+(right-left)*i/4;g.strokeStyle='#252b32';g.beginPath();g.moveTo(xx,top);g.lineTo(xx,bottom);g.stroke();g.fillText(i===4?'Latest':'−'+Math.round(duration/1000*(1-i/4))+'s',xx,bottom+15);}
    g.save();g.beginPath();g.rect(left,top,right-left,bottom-top);g.clip();
    mode.series.forEach(([name,get],i)=>{
      if(hiddenSeries.has(i))return;const color=seriesColor(name,i);
      let segments=[],seg=[];for(const s of data){const v=get(s);if(!Number.isFinite(v)||(seg.length&&s.ts-seg.at(-1).ts>5000)){if(seg.length)segments.push(seg);seg=[];}if(Number.isFinite(v))seg.push({ts:s.ts,v});}if(seg.length)segments.push(seg);
      const fade=g.createLinearGradient(0,top,0,bottom);fade.addColorStop(0,color+'24');fade.addColorStop(1,color+'00');
      for(const part of segments){if(part.length>1){g.beginPath();g.moveTo(x(part[0].ts),bottom);part.forEach(p=>g.lineTo(x(p.ts),y(p.v)));g.lineTo(x(part.at(-1).ts),bottom);g.closePath();g.fillStyle=fade;g.fill();}g.beginPath();part.forEach((p,j)=>j?g.lineTo(x(p.ts),y(p.v)):g.moveTo(x(p.ts),y(p.v)));g.strokeStyle=color;g.lineWidth=2;g.lineJoin='round';g.stroke();}
      const last=data.at(-1);if(last&&Number.isFinite(get(last))){g.fillStyle=seriesColor(name,i);g.beginPath();g.arc(x(last.ts),y(get(last)),3,0,Math.PI*2);g.fill();}
    });
    if(pinned&&hoverTs!==null&&hoverTs<start){pinned=false;hoverTs=null;}
    let selected=latest;if(hoverTs!==null&&data.length){selected=data.reduce((best,s)=>Math.abs(s.ts-hoverTs)<Math.abs(best.ts-hoverTs)?s:best,data[0]);g.strokeStyle='#9aa5b4';g.setLineDash([3,4]);g.beginPath();g.moveTo(x(selected.ts),top);g.lineTo(x(selected.ts),bottom);g.stroke();g.setLineDash([]);mode.series.forEach(([name,get],i)=>{if(hiddenSeries.has(i))return;const v=get(selected);if(Number.isFinite(v)){g.fillStyle=seriesColor(name,i);g.beginPath();g.arc(x(selected.ts),y(v),3.5,0,Math.PI*2);g.fill();}});}
    g.restore();empty.hidden=values.length>0;empty.firstChild.textContent=latest?'No readings for this metric':'Waiting for live hardware samples';
    const parts=[el('span',selected?(hoverTs===null?'Latest · ':pinned?'Pinned · ':'Selected · ')+new Date(selected.ts).toLocaleTimeString():'No sample selected')];
    mode.series.forEach(([name,get],i)=>{if(!hiddenSeries.has(i))parts.push(add(el('span'),el('span',name+' '),el('strong',format(selected?get(selected):null))));});readout.replaceChildren(...parts);
    inspect.textContent=pinned?'Sample pinned · expires with history':'Hover or tap chart to inspect';live.disabled=hoverTs===null;
    const key=JSON.stringify([group.value,duration,Array.from(hiddenSeries),data[0]?.ts,data.at(-1)?.ts,data.length]);if(summaryKey!==key){summaryKey=key;const stats=[];mode.series.forEach(([name,get],i)=>{if(hiddenSeries.has(i))return;const v=data.map(get).filter(Number.isFinite);const n=v.length;const item=add(el('div',null,'summary-item series-'+i),el('strong',name),add(el('div',null,'summary-values'),...[["MIN",n?Math.min(...v):null],["AVG",n?v.reduce((a,b)=>a+b,0)/n:null],["MAX",n?Math.max(...v):null]].map(([k,v])=>add(el('span'),el('small',k),el('b',format(v))))));item.style.setProperty('--series',seriesColor(name,i));stats.push(item);});summary.replaceChildren(...stats);}
  }
  let seriesSignature='',identityStart=0;
  function syncSeries(){const latest=rows.at(-1),g=latest?.gpus||[],f=latest?.fansRpm||[],sig=gpuSignature(latest),changed=sig!==seriesSignature;seriesSignature=sig;identityStart=suffixStart(rows,r=>String(r?.fansRpm?.length||0));
    const gpu=(field,scale=1,label='')=>g.map((x,i)=>['GPU '+(i+1)+label,gpuHistory(rows,i,field,null,scale)]);
    modes.Utilization.series=[['CPU',s=>s.cpu],...gpu('load'),['RAM',s=>s.load]];
    modes.Temperature.series=[['CPU',s=>s.cpuC],...gpu('tempC',1,' core'),...gpu('hotspotC',1,' hotspot')];
    modes.Power.series=[['CPU',s=>s.cpuW],...gpu('powerW')];modes['Clock speed'].series=[['CPU',s=>s.cpuMHz],...gpu('clockMHz',1,' core'),...gpu('memoryClockMHz',1,' memory')];
    modes.Memory.series=[['RAM used',s=>s.used==null?null:s.used/2**30],...gpu('vramMiB',1024)];
    modes['GPU voltage'].series=gpu('voltageV');modes['GPU fan control'].series=gpu('fanPct');
    modes['GPU fan RPM'].series=g.flatMap((x,i)=>gpuFanList(x).map((f,j)=>['GPU '+(i+1)+' · Fan '+(j+1)+' · '+f.name,gpuHistory(rows,i,'rpm',j)]));
    modes.Fans.series=f.map((_,i)=>['Fan '+(i+1),r=>r.ts>=identityStart&&r.fansRpm?.length===f.length?r.fansRpm[i]:null]);
    for(const key of ['Fans','GPU voltage','GPU fan control','GPU fan RPM'])if(!modes[key].series.length)modes[key].series=[['No reported channels',()=>null]];
    if(changed){hiddenSeries.clear();hoverTs=null;pinned=false;summaryKey='';setLegend();}}

  function setLegend(){legend.replaceChildren(...modes[group.value].series.map(([name],i)=>{const b=button('',()=>{if(hiddenSeries.has(i))hiddenSeries.delete(i);else if(hiddenSeries.size<modes[group.value].series.length-1)hiddenSeries.add(i);b.setAttribute('aria-pressed',String(!hiddenSeries.has(i)));schedule();},'legend-item series-toggle');const dot=el('span',null,'dot');dot.style.backgroundColor=seriesColor(name,i);b.append(dot,el('span',name));b.setAttribute('aria-pressed',String(!hiddenSeries.has(i)));b.setAttribute('aria-label','Toggle '+name+' series');return b;}));}
  group.addEventListener('change',()=>{hoverTs=null;pinned=false;hiddenSeries.clear();setLegend();schedule();});setLegend();
  canvas.addEventListener('pointermove',e=>{if(!chartState||pinned||e.pointerType==='touch')return;const b=canvas.getBoundingClientRect(),{left,right,start,end}=chartState;hoverTs=start+Math.max(0,Math.min(1,(e.clientX-b.left-left)/(right-left)))*(end-start);schedule();});
  canvas.addEventListener('pointerleave',()=>{if(!pinned){hoverTs=null;schedule();}});
  canvas.addEventListener('click',e=>{if(!chartState?.data.length)return;const b=canvas.getBoundingClientRect(),{left,right,start,end}=chartState;if(pinned){pinned=false;hoverTs=null;}else{const target=start+Math.max(0,Math.min(1,(e.clientX-b.left-left)/(right-left)))*(end-start);hoverTs=chartState.data.reduce((best,s)=>Math.abs(s.ts-target)<Math.abs(best.ts-target)?s:best,chartState.data[0]).ts;pinned=true;}schedule();});
  canvas.addEventListener('keydown',e=>{if(!chartState?.data.length)return;const data=chartState.data;if(e.key==='Escape'){hoverTs=null;pinned=false;schedule();return;}if(e.key==='Enter'||e.key===' '){e.preventDefault();pinned=!pinned;if(pinned&&hoverTs===null)hoverTs=data.at(-1).ts;if(!pinned)hoverTs=null;schedule();return;}if(!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const current=hoverTs===null?data.length-1:data.reduce((best,s,i)=>Math.abs(s.ts-hoverTs)<Math.abs(data[best].ts-hoverTs)?i:best,0);hoverTs=data[Math.max(0,Math.min(data.length-1,current+(e.key==='ArrowLeft'?-1:1)))].ts;schedule();});
  const observer=new ResizeObserver(schedule);observer.observe(canvas);
  const dashboardFanVisibility=new IntersectionObserver(entries=>{for(const entry of entries)entry.target.classList.toggle('fan-in-view',entry.isIntersecting);});
  const observedFans=new Set();function syncDashboardFans(){const latest=rows.at(-1);root.classList.toggle('gpu-fans-live',Boolean(latest&&!root.hidden&&!document.hidden&&!main.classList.contains('is-offline')&&Date.now()-latest.ts<15000));const nodes=new Set(root.querySelectorAll('.gpu-fan-stat'));for(const node of observedFans)if(!nodes.has(node)){dashboardFanVisibility.unobserve(node);observedFans.delete(node);}for(const node of nodes)if(!observedFans.has(node)){observedFans.add(node);dashboardFanVisibility.observe(node);}}
  const fanTick=setInterval(syncDashboardFans,1000);document.addEventListener('visibilitychange',syncDashboardFans);
  const render=(samples,inventory)=>{rows=samples;inv=inventory;explorer.update(rows,inv);syncSeries();const s=rows.at(-1);time.textContent=s?'Last sample · '+date(s.ts):'Waiting for hardware samples';metric(0,num(s?.cpu,'%'),inv?.cpu?.[0]||'Processor',s?.cpu);metric(1,num(s?.gpus[0]?.load,'%'),s?.gpus[0]?.name||inv?.graphics?.[0]||'First graphics adapter',s?.gpus[0]?.load);metric(2,num(s?.load,'%'),s?num(s.used,' GiB',2**30)+' / '+num(s.total,' GiB',2**30):'System memory',s?.load);metric(3,num(s?.cpuC,' °C'),s?num(s.cpuW,' W')+' · '+num(s.cpuMHz,' MHz'):'CPU sensor',null);syncPulse(s);syncDetails(s);syncDashboardFans();schedule();};
  const commandKeys=[];for(const [name,mode] of [['Utilization','Utilization'],['Temperatures','Temperature'],['Power','Power'],['Network','Network'],['Fans','Fans']]){const key='chart-'+mode;commandKeys.push(key);commandActions.set(key,{name:'Inspect '+name,desc:'Sensor history',run:()=>{switchView(false);group.value=mode;group.dispatchEvent(new Event('change'));chart.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}});}
  commandKeys.push('chart-expand');commandActions.set('chart-expand',{name:'Expand / restore chart',desc:'Dashboard view',run:()=>{switchView(false);expand.click();}});
  render([],null);
  render.destroy=()=>{clearInterval(fanTick);dashboardFanVisibility.disconnect();document.removeEventListener('visibilitychange',syncDashboardFans);explorer.destroy();viewTabs.remove();commandKeys.forEach(k=>commandActions.delete(k));observer.disconnect();if(frame)cancelAnimationFrame(frame);nav.hidden=true;nav.replaceChildren();root.remove();main.classList.remove('monitor-page');};return render;
}
async function guest() {
  let grant = location.hash.slice(1);
  if (grant) history.replaceState(null, '', '/guest');
  title(
    'Guest dashboard',
    'Run RigMonitor.exe on this PC and approve ten minutes of local access in the Windows prompt.',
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
      rows = rows.filter((r) => Date.now() - r.ts <= 120000).slice(-160);
      notice('Connected locally');
      main.classList.remove('is-offline');
      render(rows, v.inventory);
    } catch (e) {
      main.classList.add('is-offline');
      if ([401, 403].includes(e.status)) {
        render([],null);notice('Session ended. Select Reconnect to approve another ten minutes.', true);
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
        rows = rows.filter((s) => s.ts >= m.ts - 120000).slice(-160);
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

