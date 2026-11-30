const WebSocket = require('ws');
function sample(ts = Date.now()) {
  return {
    version: 1,
    type: 'sample',
    ts,
    cpu: 22,
    cores: [20, 24],
    cpuMHz: 2400,
    cpuC: null,
    cpuW: null,
    load: 50,
    used: 4 * 2 ** 30,
    total: 8 * 2 ** 30,
    gpus: [],
    volumes: [{ letter: 'C:', size: 100 * 2 ** 30, free: 40 * 2 ** 30 }],
    readBps: null,
    writeBps: null,
    rxBps: null,
    txBps: null,
    uptimeS: 1200,
    drives: [],
    fansRpm: [],
  };
}
module.exports = { sample };
if (require.main === module) {
  const origin = process.env.FIELDMETER_ORIGIN,
    token = process.env.FIELDMETER_DEVICE_TOKEN;
  if (!origin || !token || !/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))
    throw Error('Set a local development origin and a disposable linked device token');
  const ws = new WebSocket(origin.replace('http:', 'ws:') + '/ingest', {
    headers: { Authorization: 'Bearer ' + token },
  });
  let timer;
  ws.on('open', () => {
    timer = setInterval(() => ws.send(JSON.stringify(sample())), 1500);
  });
  ws.on('error', () => {
    console.error('Simulation connection failed');
    process.exitCode = 1;
  });
  ws.on('close', () => clearInterval(timer));
}
