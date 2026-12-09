// Local development server: serves public/ and runs the same api/ functions as Vercel.  Usage: node dev-server.js
const http = require('http');
const fs = require('fs');
const path = require('path');

require('./lib/env').loadEnv(); // .env in the project, or .nps-fudo.env in the home folder

const PORT = Number(process.env.PORT || 3000);
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml' };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };
  if (url.pathname.startsWith('/api/')) {
    const file = path.join(__dirname, 'api', path.basename(url.pathname) + '.js');
    if (!fs.existsSync(file)) return res.status(404).json({ error: 'not found' });
    req.query = Object.fromEntries(url.searchParams);
    const chunks = [];
    for await (const c of req) chunks.push(c);
    try { req.body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined; } catch { return res.status(400).json({ error: 'json' }); }
    delete require.cache[require.resolve(file)];
    return require(file)(req, res);
  }
  const rel = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const f = path.join(__dirname, 'public', rel);
  if (!f.startsWith(path.join(__dirname, 'public')) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return res.status(404).end('not found');
  res.setHeader('content-type', TYPES[path.extname(f)] || 'application/octet-stream');
  fs.createReadStream(f).pipe(res);
}).listen(PORT, () => {
  console.log('NPS dev server: http://localhost:' + PORT + '/?brand=fudo&account_id=12345  (' + (process.env.ANTHROPIC_API_KEY ? 'Claude classifier' : 'keyword classifier, no ANTHROPIC_API_KEY') + ')');
  console.log('Preview (nothing is saved): http://localhost:' + PORT + '/preview.html');
});
