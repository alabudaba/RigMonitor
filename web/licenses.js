const fs = require('node:fs'), path = require('node:path');
const escape = text => text.replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
module.exports = app => {
  const root = path.join(__dirname, '..');
  const files = new Map(['LICENSE', 'THIRD-PARTY-NOTICES.md', 'docs/RELINKING.md', 'docs/backend-licenses.md']
    .map(file => [path.basename(file), path.join(root, file)]));
  for (const name of fs.readdirSync(path.join(root, 'docs/third-party')))
    if (/^[\w.-]+$/.test(name) && fs.statSync(path.join(root, 'docs/third-party', name)).isFile())
      files.set(name, path.join(root, 'docs/third-party', name));
  const documents = [...files].map(([name, file]) => [name, fs.readFileSync(file, 'utf8')]);
  const body = documents.map(([name, text]) => `<details><summary>${escape(name)}</summary><a href="/licenses/text/${encodeURIComponent(name)}">Open plain text</a><pre>${escape(text)}</pre></details>`).join('\n');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Third-party licenses · RigMonitor</title><link rel="stylesheet" href="/style.css"></head><body><main class="license-page"><a href="/">RigMonitor home</a><h1>Third-party licenses</h1><p>RigMonitor is MIT licensed. Bundled libraries retain their own licenses. These documents include copyright notices, exact versions, source links and replacement information. Copy source URLs from the plain-text notices into your browser.</p>${body}</main></body></html>`;
  app.get('/licenses', (req, reply) => reply.type('text/html; charset=utf-8').send(html));
  app.get('/licenses/text/:name', (req, reply) => {
    const doc = documents.find(([name]) => name === req.params.name);
    return doc ? reply.type('text/plain; charset=utf-8').send(doc[1]) : reply.code(404).send({error:'Document not found'});
  });
};
