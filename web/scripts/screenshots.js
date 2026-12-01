// Screenshots contain only synthetic test telemetry and a disposable in-memory account.
const {chromium}=require('playwright-core'),{build}=require('../server'),WebSocket=require('ws');
const {once}=require('node:events'),{randomBytes}=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {sample}=require('./simulate');
(async()=>{
  const origin='http://127.0.0.1:31882',app=await build({origin,production:false,database:':memory:'});
  let browser,ingest;
  try{
    await app.listen({host:'127.0.0.1',port:31882});
    browser=await chromium.launch({channel:'msedge',headless:true});
    const context=await browser.newContext({viewport:{width:1440,height:1000}}),page=await context.newPage();
    const out=path.resolve(__dirname,'../../docs/images');fs.mkdirSync(out,{recursive:true});
    await page.goto(origin);await page.getByRole('heading',{level:1}).waitFor();
    await page.screenshot({path:path.join(out,'overview.png'),fullPage:true});
    const credentials={email:'demo@example.invalid',password:randomBytes(24).toString('hex')};
    await context.request.post(origin+'/api/signup',{headers:{origin},data:credentials});
    await context.request.post(origin+'/api/login',{headers:{origin},data:credentials});
    const link=(await app.inject({method:'POST',url:'/api/link/start'})).json();
    await context.request.post(origin+'/api/link/approve',{headers:{origin},data:{userCode:link.userCode,name:'Demo workstation'}});
    const d=(await app.inject({method:'POST',url:'/api/link/poll',payload:{deviceCode:link.deviceCode}})).json();
    ingest=new WebSocket(origin.replace('http:','ws:')+'/ingest',{headers:{Authorization:'Bearer '+d.deviceToken}});await once(ingest,'open');
    ingest.send(JSON.stringify(sample()));
    await page.goto(origin+'/devices/'+d.deviceId);await page.getByText('22%',{exact:true}).first().waitFor();
    await page.screenshot({path:path.join(out,'dashboard.png'),fullPage:false});
    await page.goto(origin+'/licenses');await page.getByRole('heading',{name:'Third-party licenses',exact:true}).waitFor();
    await page.screenshot({path:path.join(out,'licenses.png'),fullPage:true});
    console.log('Saved three screenshots using synthetic data.');
  }finally{ingest?.terminate();await browser?.close();await app.close();}
})().catch(e=>{console.error(e.message);process.exitCode=1});
