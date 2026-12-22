// Small local server: serves the page and runs "Send to all". Only reachable from this computer.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');
const messenger = require('./messenger');

const root = __dirname;
const port = Number(process.env.PORT) || 3000;
// Only these files are served.
const files = {
  '/index.html': 'text/html; charset=utf-8',
  '/app.js': 'text/javascript; charset=utf-8',
  '/style.css': 'text/css; charset=utf-8',
};
// Files to attach are kept here until the run that uses them ends.
const os = require('os');
const crypto = require('crypto');
const UPLOADS = path.join(os.tmpdir(), 'lgu-gc-sender-uploads');
const MAX_FILE = 25 * 1024 * 1024; // Messenger's limit per file
const MAX_FILES = 10;
const uploads = new Map(); // id -> file path
fs.rmSync(UPLOADS, { recursive: true, force: true });
const safeName = s => (path.basename(String(s || '')).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().slice(-120)) || 'file';
function forget(ids) {
  for (const id of ids) { uploads.delete(id); fs.rm(path.join(UPLOADS, id), { recursive: true, force: true }, () => {}); }
}
function saveUpload(req, name) {
  return new Promise((resolve, reject) => {
    if (Number(req.headers['content-length']) > MAX_FILE) return reject(new Error('Each file must be 25 MB or smaller.'));
    const id = crypto.randomBytes(12).toString('hex');
    const dir = path.join(UPLOADS, id);
    fs.mkdirSync(dir, { recursive: true });
    const file = path.join(dir, safeName(name));
    const out = fs.createWriteStream(file);
    let size = 0, failed = false;
    const fail = e => { if (failed) return; failed = true; out.destroy(); fs.rm(dir, { recursive: true, force: true }, () => {}); reject(e); };
    req.on('data', c => { size += c.length; if (size > MAX_FILE) { fail(new Error('Each file must be 25 MB or smaller.')); req.destroy(); } });
    req.on('error', fail);
    out.on('error', fail);
    out.on('finish', () => { if (failed) return; if (!size) return fail(new Error('The file is empty.')); uploads.set(id, file); resolve(id); });
    req.pipe(out);
  });
}
const hosts = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
// Websites allowed to use this app, besides the page on this computer: your own hosted copy (for example on Vercel).
// Listed in config.json as "allowedOrigins", e.g. ["https://my-lgu-gc-sender.vercel.app"].
let allowed = [];
try { allowed = (JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8')).allowedOrigins || []).map(o => new URL(o).origin); }
catch (e) { if (e.code !== 'ENOENT') console.log('config.json could not be read: ' + e.message); }
const okOrigin = o => !!o && (hosts.has(o.replace(/^https?:\/\//, '')) || allowed.includes(o));
const okLink = s => { try { const u = new URL(s); return u.protocol === 'https:' && /(^|\.)(facebook\.com|messenger\.com|m\.me)$/.test(u.hostname) && u.pathname.length > 1; } catch { return false; } };

const send = (res, code, body) => {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
};

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const parts = [];
    req.on('data', c => { size += c.length; if (size > 1e6) { reject(new Error('Too large')); req.destroy(); } else parts.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(parts).toString('utf8') || '{}')); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}

async function api(req, res, p) {
  // Block other websites from using this server (they would send messages from your account).
  if (!hosts.has(req.headers.host)) return send(res, 403, { error: 'Forbidden' });
  const origin = req.headers.origin;
  if (origin && !okOrigin(origin)) return send(res, 403, { error: 'Forbidden' });
  if (req.method === 'POST' && !origin) return send(res, 403, { error: 'Forbidden' });
  // Let your hosted copy read the answers (CORS), including Chrome's check for pages that reach this computer.
  if (origin && allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Private-Network': 'true', 'Access-Control-Max-Age': '600' });
      return res.end();
    }
  }

  if (p === '/api/status' && req.method === 'GET') return send(res, 200, messenger.job);
  if (p === '/api/stop' && req.method === 'POST') { messenger.stop(); return send(res, 200, { ok: true }); }
  // Only one Edge window at a time: either sending or reading names.
  const busy = () => messenger.job.running || messenger.names.running;
  if (p === '/api/names' && req.method === 'GET') return send(res, 200, messenger.names);
  if (p === '/api/names' && req.method === 'POST') {
    if (busy()) return send(res, 409, { error: 'Busy. Wait until sending or reading names finishes.' });
    let body;
    try { body = await readJson(req); } catch { return send(res, 400, { error: 'Bad request.' }); }
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length || items.length > 300 || items.some(it => !it || typeof it.id !== 'string' || !okLink(it.link))) return send(res, 400, { error: 'A GC link is not valid.' });
    messenger.getNames(items.map(({ id, link }) => ({ id, link })));
    return send(res, 200, { ok: true });
  }
  if (p === '/api/upload' && req.method === 'POST') {
    if (busy()) return send(res, 409, { error: 'Busy. Wait until sending or reading names finishes.' });
    if (uploads.size >= 50) forget([...uploads.keys()]);
    try { return send(res, 200, { id: await saveUpload(req, new URL(req.url, 'http://x').searchParams.get('name')) }); }
    catch (e) { return send(res, 400, { error: e.message }); }
  }
  if (p === '/api/send-all' && req.method === 'POST') {
    if (busy()) return send(res, 409, { error: 'Busy. Wait until sending or reading names finishes.' });
    let body;
    try { body = await readJson(req); } catch { return send(res, 400, { error: 'Bad request.' }); }
    const items = Array.isArray(body.items) ? body.items : [];
    const ids = Array.isArray(body.files) ? body.files : [];
    if (!items.length || items.length > 300) return send(res, 400, { error: 'No GCs to send to.' });
    if (ids.length > MAX_FILES || ids.some(id => !uploads.has(id))) return send(res, 400, { error: 'A file is missing. Attach it again.' });
    for (const it of items) {
      if (!it || typeof it.id !== 'string' || !okLink(it.link) || typeof it.text !== 'string' || (!it.text.trim() && !ids.length) || it.text.length > 20000) return send(res, 400, { error: 'A GC link or the message is not valid.' });
    }
    messenger.run(items.map(({ id, link, text }) => ({ id, link, text })), ids.map(id => uploads.get(id))).finally(() => forget(ids));
    return send(res, 200, { ok: true });
  }
  send(res, 404, { error: 'Not found' });
}

http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (p.startsWith('/api/')) { api(req, res, p).catch(() => send(res, 500, { error: 'Server error.' })); return; }
  if (p === '/') p = '/index.html';
  if (!files[p]) { res.writeHead(404).end('Not found'); return; }
  fs.readFile(path.join(root, p), (err, data) => {
    if (err) { res.writeHead(404).end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': files[p], 'Cache-Control': 'no-store' });
    res.end(data);
  });
}).on('error', e => {
  // Already running (for example started by auto-start): nothing more to do.
  if (e.code === 'EADDRINUSE') { console.log(`The app is already running at http://localhost:${port}`); process.exit(0); }
  throw e;
}).listen(port, '127.0.0.1', () => {
  const url = `http://localhost:${port}`;
  console.log(`Multiple GC sender running at ${url}  (Ctrl+C to stop)`);
  if (allowed.length) console.log('Also usable from: ' + allowed.join(', '));
  if (process.env.NO_OPEN) return;
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open ${url}` : `xdg-open ${url}`;
  exec(cmd, () => {});
});
