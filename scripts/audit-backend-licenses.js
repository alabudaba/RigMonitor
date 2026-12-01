const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const root = path.resolve(__dirname, '..'), lock = require('../web/package-lock.json');
const rows = [], notices = [];
function collect(dir, prefix = '', depth = 0) {
  const result = [];
  for (const e of fs.readdirSync(dir, {withFileTypes:true})) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const rel = prefix + e.name, full = path.join(dir, e.name);
    if (e.isFile() && /^(licen[sc]e|copying|notice|copyright)([._-]|$)/i.test(e.name)) result.push([rel,fs.readFileSync(full,'utf8')]);
    else if (e.isDirectory() && depth < 4) result.push(...collect(full, rel+'/', depth+1));
  }
  return result;
}
for (const [location, info] of Object.entries(lock.packages)) {
  if (!location || info.dev) continue;
  const dir = path.join(root,'web',location), pkg = JSON.parse(fs.readFileSync(path.join(dir,'package.json')));
  if (pkg.version !== info.version) throw Error('Run npm ci: '+location);
  const texts = collect(dir);
  const supplement = path.join(root, 'docs/backend-supplemental', pkg.name.replaceAll('/', '__') + '-' + pkg.version + '.txt');
  if (fs.existsSync(supplement)) texts.push(['upstream supplemental license', fs.readFileSync(supplement,'utf8')]);
  rows.push({name:pkg.name,version:pkg.version,license:info.license || pkg.license || 'UNKNOWN',
    source:typeof pkg.repository==='string'?pkg.repository:pkg.repository?.url, tarball:info.resolved,integrity:info.integrity,
    notices:texts.map(([name,text])=>({name,sha256:crypto.createHash('sha256').update(text).digest('hex')}))});
  notices.push(`## ${pkg.name} ${pkg.version}\n\nLicense: ${rows.at(-1).license}\n\nSource: ${rows.at(-1).source || info.resolved}\n\n` +
    texts.map(([name,text])=>`### ${name}\n\n\`\`\`text\n${text}\n\`\`\`\n`).join('\n'));
}
fs.writeFileSync(path.join(root,'docs/backend-inventory.json'),JSON.stringify(rows,null,2)+'\n');
fs.writeFileSync(path.join(root,'docs/backend-licenses.md'),'# Backend third-party notices\n\nGenerated from locked production npm packages and installed license files by scripts/audit-backend-licenses.js. Native vendored notices are retained. These dependencies run on the server and are not bundled in RigMonitor.exe. Node and Debian notices remain in the upstream image. Development-only Playwright is excluded.\n\n'+notices.join('\n'));
const missing = rows.filter(r=>!r.notices.length || r.license==='UNKNOWN' || r.name==='@epic-web/invariant');
console.log(JSON.stringify({packages:rows.length,unresolved:missing.map(r=>r.name)}));
if (missing.length) process.exitCode=1;
