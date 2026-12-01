// Unlinked CPU, resident memory and network measurements on an isolated Windows profile.
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const cp = require('node:child_process'), net = require('node:net');
const { once } = require('node:events'), { promisify } = require('node:util');
const exec = promisify(cp.execFile);
const wait = ms => new Promise(resolve => setTimeout(resolve,ms));

(async () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(),'fieldmeter-metrics-'));
  const seconds = Number(process.env.BENCH_SECONDS || 24);
  if (!Number.isInteger(seconds) || seconds < 2 || seconds > 86400) throw Error('Invalid benchmark duration');
  const executable = process.env.FIELDMETER_TEST_EXE || path.resolve(__dirname,'../../release/RigMonitor.exe');
  let bytes = 0, connections = 0;
  const receiver = net.createServer(socket => {
    connections++;
    socket.on('data',data=>{bytes += data.length; socket.end();});
    socket.on('error',()=>{});
  });
  receiver.listen(0,'127.0.0.1');
  await once(receiver,'listening');
  try {
    const modes=(process.env.BENCH_MODES || 'paused,local').split(',');
    if (!modes.length || modes.some(mode=>!['paused','local'].includes(mode))) throw Error('Invalid benchmark mode');
    for (const mode of modes) {
      const profile = path.join(directory, mode);
      fs.mkdirSync(profile);
      if (mode === 'paused') fs.writeFileSync(path.join(profile,'paused'),'');
      const child = cp.spawn(executable,['/background'],{stdio:'ignore', windowsHide:true,
        env:{...process.env,FIELDMETER_PROFILE:profile,FIELDMETER_ORIGIN:'http://127.0.0.1:'+receiver.address().port}});
      try {
        await wait(16000);
        const startBytes = bytes, startConnections = connections;
        const measure = `
          $ErrorActionPreference='Stop'
          $proc=Get-Process -Id ${child.pid}
          $cpu=$proc.TotalProcessorTime.TotalSeconds
          $clock=[Diagnostics.Stopwatch]::StartNew()
          $sum=0; $n=0; $peak=0; $first=$proc.WorkingSet64; $startHandles=$proc.HandleCount
          while ($clock.Elapsed.TotalSeconds -lt ${seconds}) {
            Start-Sleep -Seconds 2
            $proc.Refresh()
            if($proc.HasExited){throw 'Candidate exited'}
            $sum+=$proc.WorkingSet64; $n++; $peak=[Math]::Max([long]$peak,$proc.WorkingSet64)
          }
          [pscustomobject]@{seconds=$clock.Elapsed.TotalSeconds;oneCorePct=100*($proc.TotalProcessorTime.TotalSeconds-$cpu)/$clock.Elapsed.TotalSeconds;meanWorkingSet=$sum/$n;peakWorkingSet=$peak;firstWorkingSet=$first;lastWorkingSet=$proc.WorkingSet64;handleChange=$proc.HandleCount-$startHandles}|ConvertTo-Json -Compress`;
        const {stdout} = await exec('powershell.exe',['-NoProfile','-Command',measure],{windowsHide:true});
        console.log(JSON.stringify({mode,...JSON.parse(stdout),configuredOriginBytes:bytes-startBytes,
          configuredOriginConnections:connections-startConnections}));
      } finally {
        if (child.exitCode === null && child.signalCode === null) {
          const done=once(child,'exit'); child.kill(); await done;
        }
      }
    }
  } finally {
    receiver.close();
    if (path.dirname(directory)===os.tmpdir() && path.basename(directory).startsWith('fieldmeter-metrics-'))
      fs.rmSync(directory,{recursive:true,force:true});
  }
})().catch(e=>{console.error(e.message);process.exitCode=1;});

