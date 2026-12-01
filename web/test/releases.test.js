const {test}=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {build}=require('../server'),{validateManifest}=require('../releases');
const bytes=Buffer.from('test fixture, never an executable');
const manifest={version:'2.0.0-rc.4',tag:'v2.0.0-rc.4',filename:'RigMonitor.exe',sha256:crypto.createHash('sha256').update(bytes).digest('hex'),size:bytes.length,
  sourceRevision:'a'.repeat(40),sourceDirty:false,distributionReady:true,url:'https://github.com/alabudaba/RigMonitor/releases/download/v2.0.0-rc.4/RigMonitor.exe'};
test('Malformed release metadata fails closed',()=>{
  for(const patch of [
    {filename:'../RigMonitor.exe'},
    {version:'../../x'},
    {tag:'v3'},
    {sha256:'invalid'},
    {size:-1},
    {sourceRevision:'HEAD'}
  ]) assert.throws(()=>validateManifest({...manifest,...patch}));
});
test('Production serves independent verified downloads without redirects',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rigmonitor-release-'));
  let app;
  try {
    const localManifest={...manifest};
    delete localManifest.url;
    fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(localManifest));
    const options={
      origin:'https://rigmonitor.fly.dev',
      production:true,
      flyProxy:true,
      database:':memory:',
      downloads:true,
      releaseDirectory:dir
    };
    await assert.rejects(build(options));
    fs.writeFileSync(path.join(dir,'RigMonitor.exe'),bytes);
    app=await build(options);
    const headers={
      host:'rigmonitor.fly.dev',
      'x-forwarded-proto':'https',
      'fly-forwarded-proto':'https'
    };
    for(const method of ['GET','HEAD']){
      const res=await app.inject({
        method,
        url:'/download?url=https://evil.invalid/a.exe',
        headers
      });
      assert.equal(res.statusCode,200);
      assert.equal(res.headers.location,undefined);
      assert.equal(res.headers['cache-control'],'no-store');
      assert.equal(Number(res.headers['content-length']),bytes.length);
      if(method==='GET') assert.deepEqual(res.rawPayload,bytes);
    }
    fs.writeFileSync(path.join(dir,'RigMonitor.exe'),'invalid');
    await assert.rejects(build(options));
  } finally {
    if(app) await app.close();
    fs.rmSync(dir,{recursive:true,force:true});
  }
});
test('local development downloads enforce checksum and license endpoint is accessible without JS',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'rigmonitor-local-release-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(manifest));fs.writeFileSync(path.join(dir,'RigMonitor.exe'),bytes);
  const options={origin:'http://127.0.0.1:31661',production:false,database:':memory:',downloads:true,releaseDirectory:dir};
  const app=await build(options);t.after(()=>app.close());
  assert.deepEqual((await app.inject('/download')).rawPayload,bytes);
  const page=await app.inject('/licenses');assert.equal(page.statusCode,200);assert.match(page.body,/<h1>Third-party licenses/);assert.match(page.body,/Mono.Posix.NETStandard/);
  assert.equal((await app.inject('/licenses/text/LICENSE')).statusCode,200);
  assert.equal((await app.inject('/licenses/text/..%2F..%2F.env')).statusCode,404);
  fs.writeFileSync(path.join(dir,'RigMonitor.exe'),'changed');await assert.rejects(build(options));
});
