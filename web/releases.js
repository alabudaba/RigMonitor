const fs = require('node:fs'), path = require('node:path');
const { createHash } = require('node:crypto');
function validateManifest(m) {
  if (!m || typeof m.version !== 'string' || typeof m.sha256 !== 'string' ||
      !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*)?$/.test(m.version) ||
      m.filename !== 'RigMonitor.exe' || !/^[a-f0-9]{64}$/.test(m.sha256) ||
      !Number.isSafeInteger(m.size) || m.size <= 0 ||
      (m.tag !== undefined && m.tag !== 'v' + m.version) ||
      (m.sourceRevision !== undefined && (typeof m.sourceRevision !== 'string' || !/^[a-f0-9]{40}$/.test(m.sourceRevision))))
    throw Error('Invalid release manifest');
  return m;
}
async function loadRelease(directory) {
  const manifest = validateManifest(JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8')));
  // Every deployment serves its own packaged, verified bytes. No external executable URL is used.
  const file = path.join(directory, manifest.filename), hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  const stat = fs.statSync(file);
  if (manifest.size !== stat.size || manifest.sha256 !== hash.digest('hex')) throw Error('Release manifest verification failed');
  return { file, manifest, mtime: stat.mtimeMs };
}
module.exports = { validateManifest, loadRelease };
