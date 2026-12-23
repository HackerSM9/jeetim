/**
 * JsonHost — upload JSON, get a URL.
 *
 * Zero-dependency Node server (Node >= 18, global fetch used for Jsonbin proxy).
 *
 * Storage modes:
 *  1. "builtin"  — this server stores the JSON on disk with an expiry you choose.
 *  2. "jsonbin"  — proxied to the user's own Jsonbin.io account (API key is
 *                 forwarded for this one request only and never stored/logged).
 *
 * Routes:
 *  POST   /api/upload        { content, name, slug, expiresInSeconds, password, storage, jsonbinApiKey }
 *  GET    /api/:id           raw JSON (CORS open — use it from any app)
 *  GET    /api/:id/meta      metadata (name, createdAt, expiresAt, size, hasPassword)
 *  DELETE /api/:id           header: x-delete-token: <token returned at upload>
 *  GET    /r/:id             same raw JSON, short link
 *  GET    /view/:id          pretty viewer page
 *  GET    /api/health
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = parseInt(process.env.PORT || '3000', 10);
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const FILES_DIR = path.join(DATA_DIR, 'files');
const STORE_FILE = path.join(DATA_DIR, 'store.json');
// Frontend files live at the repo root (index.html, view.html, app.js, ...)
// so the same folder also works as a GitHub Pages site.
const PUBLIC_DIR = __dirname;
const MAX_BYTES = parseInt(process.env.MAX_UPLOAD_MB || '2', 10) * 1024 * 1024;
const MAX_EXPIRY_SECONDS = 10 * 365 * 24 * 3600; // 10 years
const RESERVED = new Set([
  'api', 'view', 'r', 'health', 'upload', 'index', 'favicon.ico',
  'styles.css', 'app.js', 'view.js', 'view.html', 'index.html',
]);

// ---------------------------------------------------------------- store ----
fs.mkdirSync(FILES_DIR, { recursive: true });

let store = {};
try {
  if (fs.existsSync(STORE_FILE)) store = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8') || '{}');
} catch (e) {
  console.error('[jsonhost] could not read store, starting empty:', e.message);
  store = {};
}

function saveStore() {
  const tmp = STORE_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
  fs.renameSync(tmp, STORE_FILE);
}

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomToken = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url').replace(/[_-]/g, 'x');

function randomId() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let id = '';
  const buf = crypto.randomBytes(10);
  for (let i = 0; i < 10; i++) id += alphabet[buf[i] % alphabet.length];
  return id;
}

function isExpired(entry) {
  return !!entry.expiresAt && Date.now() > entry.expiresAt;
}

function purge(id) {
  delete store[id];
  try { fs.unlinkSync(path.join(FILES_DIR, id + '.json')); } catch (_) {}
  saveStore();
}

// Periodic cleanup of expired uploads
setInterval(() => {
  const dead = Object.keys(store).filter((id) => isExpired(store[id]));
  dead.forEach(purge);
  if (dead.length) console.log(`[jsonhost] purged ${dead.length} expired upload(s)`);
}, 60_000).unref();

function checkPassword(entry, provided) {
  if (!entry.passwordHash) return true;
  if (!provided) return false;
  return sha256(entry.passwordSalt + ':' + provided) === entry.passwordHash;
}

function publicMeta(entry) {
  return {
    id: entry.id,
    name: entry.name || '',
    createdAt: entry.createdAt,
    expiresAt: entry.expiresAt || null,
    size: entry.size,
    hasPassword: !!entry.passwordHash,
    expired: isExpired(entry),
  };
}

// ---------------------------------------------------------------- http -----
function baseUrl(req) {
  const proto = (req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = req.headers['x-forwarded-host'] || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function cors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Delete-Token, X-Json-Password, Authorization');
  res.setHeader('Access-Control-Expose-Headers', 'X-Expires-At, X-Json-Id');
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  cors(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limit) {
        reject(Object.assign(new Error(`Upload too large. Max size is ${Math.round(limit / 1024 / 1024)} MB.`), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) return sendJson(res, 404, { error: 'Not found' });
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream', 'Cache-Control': 'no-cache, no-store, must-revalidate' });
    res.end(data);
  });
}

function cleanId(raw) {
  return decodeURIComponent(raw || '').replace(/\.json$/i, '');
}

function getPasswordFromReq(req, url) {
  return req.headers['x-json-password'] || url.searchParams.get('password') || null;
}

// Returns raw JSON content for a builtin upload, or sends the error response.
function serveRawJson(req, res, url, id) {
  const entry = store[id];
  if (!entry) return sendJson(res, 404, { error: 'JSON not found. It may have been deleted.' });
  if (isExpired(entry)) {
    purge(id);
    return sendJson(res, 410, { error: 'This JSON has expired and was deleted.', expired: true });
  }
  if (!checkPassword(entry, getPasswordFromReq(req, url))) {
    return sendJson(res, 401, { error: 'This JSON is password protected.', requiresPassword: true });
  }
  let content;
  try {
    content = fs.readFileSync(path.join(FILES_DIR, id + '.json'), 'utf8');
  } catch (_) {
    return sendJson(res, 404, { error: 'JSON not found. It may have been deleted.' });
  }
  cors(res);
  res.writeHead(200, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'public, max-age=60',
    'X-Json-Id': id,
    'X-Expires-At': entry.expiresAt ? new Date(entry.expiresAt).toISOString() : 'never',
  });
  res.end(content);
}

// -------------------------------------------------------------- handlers ---
async function handleUpload(req, res) {
  const raw = await readBody(req, MAX_BYTES + 256 * 1024);
  let payload;
  try {
    payload = JSON.parse(raw || '{}');
  } catch (_) {
    return sendJson(res, 400, { error: 'Request body must be JSON with a "content" field.' });
  }

  const content = payload.content;
  if (typeof content !== 'string' || !content.trim()) {
    return sendJson(res, 400, { error: 'Please provide JSON content (upload a file or paste JSON).' });
  }
  if (Buffer.byteLength(content, 'utf8') > MAX_BYTES) {
    return sendJson(res, 413, { error: `JSON is too large. Max size is ${Math.round(MAX_BYTES / 1024 / 1024)} MB.` });
  }

  let parsed;
  try {
    parsed = JSON.parse(content);
  } catch (e) {
    return sendJson(res, 400, { error: 'Invalid JSON: ' + e.message });
  }

  const name = String(payload.name || 'data').slice(0, 80);
  const storage = payload.storage === 'jsonbin' ? 'jsonbin' : 'builtin';
  const base = baseUrl(req);

  // ---- Jsonbin.io mode: forward to the user's own Jsonbin account ----
  if (storage === 'jsonbin') {
    const apiKey = String(payload.jsonbinApiKey || '').trim();
    if (!apiKey) {
      return sendJson(res, 400, { error: 'Jsonbin API key is required for Jsonbin storage. Get one at https://jsonbin.io/api-key' });
    }
    try {
      const upstream = await fetch('https://api.jsonbin.io/v3/b', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Master-Key': apiKey,
          'X-Bin-Private': 'false', // anyone with the link can read; only owner key can delete
          'X-Bin-Name': name,
        },
        body: JSON.stringify(parsed),
      });
      const data = await upstream.json().catch(() => ({}));
      if (!upstream.ok) {
        return sendJson(res, 502, {
          error: `Jsonbin rejected the upload (${upstream.status}): ${data.message || upstream.statusText}. Check your API key.`,
        });
      }
      const id = data.metadata && data.metadata.id;
      if (!id) return sendJson(res, 502, { error: 'Jsonbin did not return a bin id.' });
      return sendJson(res, 200, {
        ok: true,
        storage: 'jsonbin',
        id,
        name,
        size: Buffer.byteLength(content, 'utf8'),
        createdAt: Date.now(),
        expiresAt: null, // Jsonbin bins have no native expiry — managed in your Jsonbin dashboard
        rawUrl: `https://api.jsonbin.io/v3/b/${id}?meta=false`,
        apiUrl: `https://api.jsonbin.io/v3/b/${id}?meta=false`,
        viewUrl: `https://jsonbin.io/b/${id}`,
        deleteToken: null,
        note: 'Stored on your Jsonbin.io account. Anyone with the link can read it; only your Master Key can delete it. Manage it from your Jsonbin dashboard.',
      });
    } catch (e) {
      return sendJson(res, 502, { error: 'Could not reach api.jsonbin.io from this server: ' + e.message + '. (This sandbox/host blocks outbound calls to api.jsonbin.io. The browser app now uploads to Jsonbin directly from the browser — use that, or use Built-in mode here.)' });
    }
  }

  // ---- Built-in mode: store on this server with expiry ----
  let id;
  const slug = payload.slug ? String(payload.slug).trim() : '';
  if (slug) {
    if (!/^[A-Za-z0-9_-]{3,32}$/.test(slug)) {
      return sendJson(res, 400, { error: 'Custom URL must be 3–32 characters: letters, numbers, - or _ only.' });
    }
    if (RESERVED.has(slug.toLowerCase())) {
      return sendJson(res, 400, { error: `"${slug}" is a reserved name. Please choose another custom URL.` });
    }
    if (store[slug] && !isExpired(store[slug])) {
      return sendJson(res, 409, { error: `The URL /r/${slug} is already taken. Choose another one.` });
    }
    if (store[slug]) purge(slug);
    id = slug;
  } else {
    do { id = randomId(); } while (store[id]);
  }

  let expiresAt = null;
  if (payload.expiresAt) {
    const t = new Date(payload.expiresAt).getTime();
    if (!Number.isFinite(t) || t <= Date.now()) return sendJson(res, 400, { error: 'Expiry time must be in the future.' });
    expiresAt = t;
  } else if (payload.expiresInSeconds != null && Number(payload.expiresInSeconds) > 0) {
    const secs = Math.min(Math.floor(Number(payload.expiresInSeconds)), MAX_EXPIRY_SECONDS);
    if (!Number.isFinite(secs) || secs <= 0) return sendJson(res, 400, { error: 'Invalid duration.' });
    expiresAt = Date.now() + secs * 1000;
  }

  const deleteToken = randomToken(24);
  const password = payload.password ? String(payload.password) : '';
  const salt = password ? crypto.randomBytes(16).toString('hex') : null;

  const entry = {
    id,
    name,
    createdAt: Date.now(),
    expiresAt,
    size: Buffer.byteLength(content, 'utf8'),
    deleteTokenHash: sha256(deleteToken),
    passwordSalt: salt,
    passwordHash: password ? sha256(salt + ':' + password) : null,
  };

  fs.writeFileSync(path.join(FILES_DIR, id + '.json'), content.endsWith('\n') ? content : content + '\n');
  store[id] = entry;
  saveStore();

  return sendJson(res, 201, {
    ok: true,
    storage: 'builtin',
    id,
    name,
    size: entry.size,
    createdAt: entry.createdAt,
    expiresAt,
    rawUrl: `${base}/r/${id}`,
    apiUrl: `${base}/api/${id}`,
    viewUrl: `${base}/view.html?id=${id}&src=builtin`,
    deleteToken, // shown once — needed to delete later
  });
}

async function handleRequest(req, res) {
  const url = new URL(req.url, 'http://localhost');
  const pathname = url.pathname;
  const method = req.method || 'GET';

  if (method === 'OPTIONS') {
    cors(res);
    res.writeHead(204);
    return res.end();
  }

  // Root + static frontend
  if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
    return serveFile(res, path.join(PUBLIC_DIR, 'index.html'));
  }
  if (method === 'GET' && pathname === '/view.html') {
    return serveFile(res, path.join(PUBLIC_DIR, 'view.html'));
  }
  const staticFile = ['styles.css', 'app.js', 'view.js', 'favicon.svg']
    .find((f) => pathname === '/' + f || pathname === '/view/' + f);
  if (method === 'GET' && staticFile) {
    return serveFile(res, path.join(PUBLIC_DIR, staticFile));
  }

  // Health
  if (pathname === '/api/health') {
    return sendJson(res, 200, { ok: true, service: 'jsonhost', uploads: Object.keys(store).length, time: new Date().toISOString() });
  }

  // Upload
  if (method === 'POST' && pathname === '/api/upload') {
    try {
      return await handleUpload(req, res);
    } catch (e) {
      const status = e.status || 500;
      if (!res.headersSent) return sendJson(res, status, { error: e.message || 'Upload failed.' });
      return;
    }
  }

  // Viewer page
  const viewMatch = pathname.match(/^\/view\/([^/]+)$/);
  if (method === 'GET' && viewMatch) {
    return serveFile(res, path.join(PUBLIC_DIR, 'view.html'));
  }

  // Raw short link
  const rawMatch = pathname.match(/^\/r\/([^/]+)$/);
  if (method === 'GET' && rawMatch) {
    return serveRawJson(req, res, url, cleanId(rawMatch[1]));
  }

  // API: /api/:id/meta , /api/:id
  const metaMatch = pathname.match(/^\/api\/([^/]+)\/meta$/);
  if (method === 'GET' && metaMatch) {
    const id = cleanId(metaMatch[1]);
    const entry = store[id];
    if (!entry) return sendJson(res, 404, { error: 'JSON not found. It may have been deleted.' });
    if (isExpired(entry)) {
      purge(id);
      return sendJson(res, 410, { error: 'This JSON has expired and was deleted.', expired: true });
    }
    return sendJson(res, 200, publicMeta(entry));
  }

  const apiMatch = pathname.match(/^\/api\/([^/]+)$/);
  if (apiMatch && method === 'GET') {
    return serveRawJson(req, res, url, cleanId(apiMatch[1]));
  }
  if (apiMatch && method === 'DELETE') {
    const id = cleanId(apiMatch[1]);
    const entry = store[id];
    if (!entry) return sendJson(res, 404, { error: 'JSON not found.' });
    const token = req.headers['x-delete-token'] || '';
    if (!token || sha256(token) !== entry.deleteTokenHash) {
      return sendJson(res, 403, { error: 'Invalid or missing delete token.' });
    }
    purge(id);
    return sendJson(res, 200, { ok: true, deleted: id });
  }

  if (pathname.startsWith('/api/') || pathname.startsWith('/r/')) {
    return sendJson(res, 404, { error: 'Not found: ' + pathname });
  }

  // Pretty 404 for browsers
  res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(`<!doctype html><title>404 — JsonHost</title><body style="font-family:system-ui;padding:2rem">
    <h1>404 — page not found</h1><p>The JSON link may have expired or been deleted.</p>
    <p><a href="/">← Create a new JSON URL</a></p></body>`);
}

const server = http.createServer((req, res) => {
  handleRequest(req, res).catch((err) => {
    console.error('[jsonhost]', err);
    if (!res.headersSent) sendJson(res, 500, { error: 'Internal server error.' });
    else res.end();
  });
});

server.listen(PORT, HOST, () => {
  console.log(`[jsonhost] running at http://${HOST}:${PORT}  (data dir: ${DATA_DIR}, max upload: ${Math.round(MAX_BYTES / 1024 / 1024)} MB)`);
});
