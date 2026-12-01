// Read-only verification. Never creates releases, tags, resources or deployments.
const fs = require('node:fs'), path = require('node:path'), { createHash } = require('node:crypto');
const { validateManifest } = require('../web/releases');
const repository = 'alabudaba/RigMonitor';
const allowed = new Set(['api.github.com','github.com','release-assets.githubusercontent.com','objects.githubusercontent.com']);
async function download(url, consume) {
  for (let i=0;i<6;i++) {
    const u = new URL(url);
    if (u.protocol!=='https:' || !allowed.has(u.hostname) || u.username || u.password || u.port) throw Error('Untrusted GitHub redirect');
    const r = await fetch(u, {redirect:'manual', signal:AbortSignal.timeout(120000), headers:{'User-Agent':'RigMonitor-release-verifier','Accept':'application/vnd.github+json'}});
    if ([301,302,303,307,308].includes(r.status)) { await r.body?.cancel(); url = new URL(r.headers.get('location'),u).href; continue; }
    if (!r.ok) throw Error(`GitHub returned HTTP ${r.status}`);
    return consume(r);
  }
  throw Error('Too many redirects');
}
async function verify(directory) {
  const m = validateManifest(JSON.parse(fs.readFileSync(path.join(directory,'manifest.json'))));
  if (m.tag !== 'v' + m.version || typeof m.sourceRevision !== 'string' || !/^[a-f0-9]{40}$/.test(m.sourceRevision))
    throw Error('GitHub verification requires an exact tag and source revision');
  if (m.sourceDirty!==false || m.distributionReady!==true) throw Error('Candidate is not approved for distribution');
  const api = endpoint => download(`https://api.github.com/repos/${repository}/${endpoint}`,r=>r.json());
  const release = await api('releases/tags/'+m.tag);
  if (release.draft || release.tag_name!==m.tag) throw Error('Release is not public');
  let ref = (await api('git/ref/tags/'+m.tag)).object;
  for (let i=0;ref.type==='tag'&&i<5;i++) ref = (await api('git/tags/'+ref.sha)).object;
  if (ref.type!=='commit' || ref.sha!==m.sourceRevision) throw Error('Tag does not match built source');
  const lines = fs.readFileSync(path.join(directory,'SHA256SUMS'),'utf8').trim().split(/\r?\n/);
  const expected = new Map(lines.map(line=>{
    const match=/^([a-f0-9]{64})  ([A-Za-z0-9._-]+)$/.exec(line);
    if (!match) throw Error('Invalid checksum entry'); return [match[2],match[1]];
  }));
  for (const name of ['RigMonitor.exe',`RigMonitor-${m.version}-sources.zip`,`RigMonitor-${m.version}-win-x64.zip`,'manifest.json','LICENSE','THIRD-PARTY-NOTICES.md','desktop-inventory.json','RELEASE-NOTES.md'])
    if (!expected.has(name)) throw Error('Missing distribution asset '+name);
  for (const [name, hash] of expected) {
    const url=`https://github.com/${repository}/releases/download/${m.tag}/${name}`;
    const assets=release.assets.filter(a=>a.name===name);
    if (assets.length!==1 || assets[0].browser_download_url!==url) throw Error('Missing/untrusted asset '+name);
    await download(url,async r=>{
      let size=0; const actual=createHash('sha256');
      for await(const part of r.body){size+=part.length;if(size>512*1024*1024)throw Error('Asset exceeds size limit');actual.update(part);}
      if (actual.digest('hex')!==hash || (name===m.filename && (size!==m.size || hash!==m.sha256))) throw Error('Asset integrity mismatch '+name);
    });
    console.log('Verified '+name);
  }
  // Verify the published checksum document as well, against the locally reviewed copy.
  await download(`https://github.com/${repository}/releases/download/${m.tag}/SHA256SUMS`,async r=>{
    if(await r.text()!==fs.readFileSync(path.join(directory,'SHA256SUMS'),'utf8'))throw Error('Published checksums differ');
  });
  const receipt={verified:true,tag:m.tag,sourceRevision:m.sourceRevision,url:`https://github.com/${repository}/releases/download/${m.tag}/RigMonitor.exe`,sha256:m.sha256,size:m.size,verifiedAt:new Date().toISOString()};
  fs.writeFileSync(path.join(directory,'github-verification.json'),JSON.stringify(receipt,null,2)+'\n');
}
if(require.main===module) verify(path.resolve(process.argv[2]||'release')).catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={download,verify};
