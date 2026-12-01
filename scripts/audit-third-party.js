const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'), hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const originals={
 'BlackSharp-LICENSE.txt':'c6c0fb1ab8557f8a068689cdb4522bfd09e01b6cc853f5aa9aa3f7c141c2f67c',
 'DiskInfoToolkit-LICENSE.txt':'3f3d9e0024b1921b067d6f7f88deb4a60cbe7a78e76c64e3f1d7fc3b779b9d04',
 'hidsharp-2.6.4-LICENSE.txt':'b065e07179f06490c96bf946e73f821086b2f29efde395f092aea69a907eae16',
 'LibreHardwareMonitor-LICENSE.txt':'1f256ecad192880510e84ad60474eab7589218784b9a50bc7ceee34c2b91f1d5',
 'LibreHardwareMonitor-NOTICES.txt':'a60d5ee62f4d700caff38566f42874d554b8b530437c72804fb28b958cfbda9b',
 'microsoft.aspnetcore.app.runtime.win-x64-10.0.15-LICENSE.txt':'d7a68596ab69b06f51ca278a6545148e4269a9381c26d597c13df5d88e08cf5b',
 'microsoft.aspnetcore.app.runtime.win-x64-10.0.15-THIRD-PARTY-NOTICES.TXT':'307d014f65d8482314f1400ddeae7a0cbabb96c2207bcc77f6233cc10588e5d9',
 'microsoft.netcore.app.runtime.win-x64-10.0.15-LICENSE.TXT':'d7a68596ab69b06f51ca278a6545148e4269a9381c26d597c13df5d88e08cf5b',
 'microsoft.netcore.app.runtime.win-x64-10.0.15-THIRD-PARTY-NOTICES.TXT':'6d15e10a101c6bfff2ab4429ed061bf76c456fc4b23ad6b03e0d0f8377148a21',
 'microsoft.windowsdesktop.app.runtime.win-x64-10.0.15-LICENSE':'a89886665765362eb77e0f8e26602c924520041d1711b2eedc136434fe4d01ab',
 'Mono-LICENSE.txt':'844242559dbdb96cb9cbe103b06c2bc8a349f19ad0b89d5c3cf830a8914333f6',
 'RAMSPDToolkit-LICENSE.txt':'3f3d9e0024b1921b067d6f7f88deb4a60cbe7a78e76c64e3f1d7fc3b779b9d04'
};
const documents=Object.entries(originals).map(([name,expected])=>{
 const b=fs.readFileSync(path.join(root,'docs/third-party',name)),s=b.toString('utf8'),sha256=hash(b);
 if(sha256!==expected)throw Error('Original notice changed: '+name);
 return {name,bytes:b.length,sha256,unchanged:true,licenses:[...new Set(s.match(/Mozilla Public License|GNU LESSER GENERAL PUBLIC LICENSE|MIT License|Apache License|BSD License|GNU GENERAL PUBLIC LICENSE/g)||[])],review:name==='Mono-LICENSE.txt'?'Aggregate Mono license; build-time GPL is not a blanket runtime license':name==='LibreHardwareMonitor-NOTICES.txt'?'Retains Aga.Controls BSD and PawnIO LGPL texts': 'Full document read; retained verbatim'};
});
const inventory=JSON.parse(fs.readFileSync(path.resolve(process.argv[2]||path.join(root,'release/desktop-inventory.json'))));
const pawn=inventory.entries.find(e=>e.name==='LibreHardwareMonitorLib.dll').resources.filter(r=>r.name.includes('.PawnIo.'));
const binaryDir=path.resolve(process.argv[3]||path.join(root,'artifacts/licensing/pawn-0.2.2'));
const modules=pawn.map(r=>{const name=r.name.split('.PawnIo.')[1];const match=hash(fs.readFileSync(path.join(binaryDir,name)))===r.sha256;if(!match)throw Error('PawnIO binary mismatch: '+name);return {name,sha256:r.sha256,officialRelease:'0.2.2',match};});
if(modules.length!==12)throw Error('Unexpected PawnIO module count');
fs.writeFileSync(path.join(root,'docs/third-party-audit.json'),JSON.stringify({documents,modules,findings:['403 bundle entries in the original rc.3; see each candidate inventory for actual current contents.','Upstream PawnIO README says 0.1.6; all twelve embedded payloads match official 0.2.2 assets.','Mono native helpers require provenance confirmation; see licensing-status.json.']},null,2)+'\n');
console.log('All 12 original documents preserved; all 12 embedded modules match PawnIO.Modules 0.2.2.');
