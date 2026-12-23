'use strict';
/* JsonHost — viewer page. Works in BOTH deployments:
   - Node server:  view.html?id=<id>&src=builtin   -> fetches our /api
   - GitHub Pages: view.html?id=<id>&src=jsonbin   -> fetches api.jsonbin.io directly
   Legacy links /view/<id> (built-in) are also supported. */

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);

let id = params.get('id') || '';
let src = params.get('src') || 'builtin';
if (!id) {
  // legacy /view/<id> path form
  const m = location.pathname.match(/\/view\/([^/]+)$/);
  if (m) { id = decodeURIComponent(m[1].replace(/\.json$/i, '')); src = 'builtin'; }
}
const expParam = parseInt(params.get('exp') || '', 10) || null;
const isJsonbin = src === 'jsonbin';
const basePath = () => location.pathname.slice(0, location.pathname.lastIndexOf('/') + 1);

let currentPassword = '';
try { currentPassword = sessionStorage.getItem('jh_pw_' + id) || ''; } catch (_) {}
let rawText = '';
let meta = null;

const fmtSize = (b) => !b ? '—' : b < 1024 ? `${b} B` : b < 1024 * 1024 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1024 / 1024).toFixed(2)} MB`;
const fmtDate = (ts) => ts ? new Date(ts).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never';

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove('show'), 2600);
}
function copyText(text, msg = 'Copied 📋') {
  if (navigator.clipboard && window.isSecureContext !== false) {
    navigator.clipboard.writeText(text).then(() => toast(msg)).catch(() => fallback());
  } else fallback();
  function fallback() {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast(msg); } catch (_) { toast('Copy failed — select and copy manually.'); }
    ta.remove();
  }
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function highlightJson(obj) {
  let html = escapeHtml(JSON.stringify(obj, null, 2));
  html = html.replace(/("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*")(\s*:)?|\btrue\b|\bfalse\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, (m, str, _esc, colon) => {
    if (str !== undefined) {
      return colon ? `<span class="k">${m.slice(0, m.length - colon.length)}</span>${colon}` : `<span class="s">${m}</span>`;
    }
    if (m === 'true' || m === 'false' || m === 'null') return `<span class="b">${m}</span>`;
    return `<span class="n">${m}</span>`;
  });
  return html;
}

function rawUrl() {
  if (isJsonbin) return `https://api.jsonbin.io/v3/b/${encodeURIComponent(id)}?meta=false`;
  const base = `${location.origin}${basePath()}r/${encodeURIComponent(id)}`;
  return meta && meta.hasPassword && currentPassword ? `${base}?password=${encodeURIComponent(currentPassword)}` : base;
}

function countdownText(expiresAt) {
  if (!expiresAt) return '♾️ never expires';
  const ms = expiresAt - Date.now();
  if (ms <= 0) return '⛔ expired';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  if (d > 0) return `⏱️ expires in ${d}d ${h}h ${m}m`;
  if (h > 0) return `⏱️ expires in ${h}h ${m}m ${sec}s`;
  if (m > 0) return `⏱️ expires in ${m}m ${sec}s`;
  return `⏱️ expires in ${sec}s`;
}

function renderStats() {
  if (!meta) return;
  const chips = [];
  if (meta.name) chips.push(`<span class="meta-chip">📄 <b>${escapeHtml(meta.name)}</b></span>`);
  chips.push(`<span class="meta-chip">🆔 <b>${escapeHtml(meta.id)}</b></span>`);
  chips.push(`<span class="meta-chip">💾 <b>${fmtSize(meta.size)}</b></span>`);
  if (meta.createdAt) chips.push(`<span class="meta-chip">🗓️ Created <b>${fmtDate(meta.createdAt)}</b></span>`);
  chips.push(`<span class="meta-chip">${meta.expiresAt ? `Expires <b>${fmtDate(meta.expiresAt)}</b>` : '♾️ <b>Never expires</b>'}</span>`);
  chips.push(`<span class="meta-chip" id="countdownChip"><b>${countdownText(meta.expiresAt)}</b></span>`);
  if (meta.hasPassword) chips.push(`<span class="meta-chip">🔒 <b>Password protected</b></span>`);
  chips.push(`<span class="meta-chip">🗄️ <b>${isJsonbin ? 'Jsonbin.io' : 'JsonHost server'}</b></span>`);
  $('viewStats').innerHTML = chips.join('');
  setInterval(() => {
    const c = $('countdownChip');
    if (c) c.innerHTML = `<b>${countdownText(meta.expiresAt)}</b>`;
  }, 1000);
}

function showError(title, text) {
  $('viewTitle').textContent = 'JsonHost';
  $('errorTitle').textContent = title;
  $('errorText').textContent = text;
  $('errorGate').classList.remove('hidden');
  $('passwordGate').classList.add('hidden');
  $('jsonView').classList.add('hidden');
}

function wireButtons() {
  $('openRawBtn').href = rawUrl();
  $('copyRawBtn').onclick = () => copyText(rawUrl(), 'Raw JSON URL copied 📋');
}

function showRecord(record) {
  $('passwordGate').classList.add('hidden');
  $('errorGate').classList.add('hidden');
  const view = $('jsonView');
  view.innerHTML = typeof record === 'string' ? escapeHtml(record) : highlightJson(record);
  view.classList.remove('hidden');
  wireButtons();
  const url = rawUrl();
  $('viewSnippet').textContent = `// JavaScript\nconst res = await fetch("${url}");\nconst data = await res.json();\nconsole.log(data);`;
  $('howCard').classList.remove('hidden');
  document.title = `${(meta && meta.name) || meta.id} — JsonHost`;
}

function myLocalRecord() {
  try {
    const mine = JSON.parse(localStorage.getItem('jh_uploads') || '[]');
    return mine.find((u) => u.id === meta.id && u.storage === (isJsonbin ? 'jsonbin' : 'builtin'));
  } catch (_) { return null; }
}

function maybeShowDelete() {
  const rec = myLocalRecord();
  if (!rec) return;
  if (!isJsonbin && !rec.deleteToken) return;
  $('deleteBtn').classList.remove('hidden');
  $('deleteBtn').addEventListener('click', async () => {
    if (!confirm('Delete this JSON permanently? Its URL will stop working.')) return;
    try {
      if (isJsonbin) {
        const key = localStorage.getItem('jh_jsonbin_key') || prompt('Enter your Jsonbin.io Master Key to delete this bin:');
        if (!key) return;
        const res = await fetch(`https://api.jsonbin.io/v3/b/${encodeURIComponent(meta.id)}`, {
          method: 'DELETE', headers: { 'X-Master-Key': key },
        });
        if (!res.ok && res.status !== 404) throw new Error('delete failed');
      } else {
        const res = await fetch(`api/${encodeURIComponent(meta.id)}`, {
          method: 'DELETE', headers: { 'X-Delete-Token': rec.deleteToken },
        });
        if (!res.ok) throw new Error('delete failed');
      }
      try {
        const mine = JSON.parse(localStorage.getItem('jh_uploads') || '[]');
        localStorage.setItem('jh_uploads', JSON.stringify(mine.filter((u) => u.id !== meta.id)));
      } catch (_) {}
      showError('🗑️ Deleted', 'This JSON was deleted. Its URL no longer works.');
    } catch (_) {
      toast('Delete failed — check your key/token.');
    }
  });
}

/* ---------------------------------------------------------- Jsonbin -- */
async function loadJsonbin() {
  try {
    const res = await fetch(`https://api.jsonbin.io/v3/b/${encodeURIComponent(id)}`);
    if (res.status === 404) {
      return showError('😕 Not found', 'This Jsonbin bin does not exist or was deleted.');
    }
    if (!res.ok) throw new Error(`Jsonbin returned ${res.status}`);
    const data = await res.json();
    const record = data.record !== undefined ? data.record : data;
    const md = data.metadata || {};
    rawText = JSON.stringify(record);
    meta = {
      id,
      name: md.name || '',
      createdAt: md.createdAt ? Date.parse(md.createdAt) : null,
      size: new Blob([rawText]).size,
      expiresAt: expParam,
      hasPassword: false,
    };
    $('viewTitle').textContent = meta.name || `JSON: ${meta.id}`;
    $('viewSub').textContent = rawUrl();
    renderStats();
    maybeShowDelete();

    if (expParam && Date.now() > expParam) {
      return showError('⏰ Expiry time reached',
        'This JSON reached the expiry time chosen by its owner. On Jsonbin the bin stays live until the owner deletes it (the owner browser auto-deletes it when this site is opened with the API key remembered). You can still open the raw Jsonbin URL above.');
    }
    showRecord(record);
  } catch (_) {
    showError('😕 Could not load JSON', 'Could not reach api.jsonbin.io from your browser. Check your internet connection and try again.');
  }
}

/* ------------------------------------------------- built-in (server) -- */
async function loadBuiltinMeta() {
  const metaRes = await fetch(`api/${encodeURIComponent(id)}/meta`);
  const metaData = await metaRes.json().catch(() => ({}));
  if (metaRes.status === 410) {
    showError('⏰ This JSON has expired', 'It reached the end of its chosen duration and was automatically deleted.');
    return false;
  }
  if (!metaRes.ok) {
    showError('😕 Not found', metaData.error || 'This JSON link does not exist or was deleted.');
    return false;
  }
  meta = metaData;
  $('viewTitle').textContent = meta.name || `JSON: ${meta.id}`;
  $('viewSub').textContent = `${location.origin}${basePath()}r/${meta.id}`;
  renderStats();
  wireButtons();
  maybeShowDelete();
  return true;
}

async function loadBuiltinContent() {
  try {
    const headers = currentPassword ? { 'X-Json-Password': currentPassword } : {};
    const res = await fetch(`api/${encodeURIComponent(id)}`, { headers });
    if (res.status === 401) {
      currentPassword = '';
      try { sessionStorage.removeItem('jh_pw_' + id); } catch (_) {}
      $('passwordGate').classList.remove('hidden');
      $('jsonView').classList.add('hidden');
      return;
    }
    if (res.status === 410) return showError('⏰ This JSON has expired', 'It reached the end of its chosen duration and was automatically deleted.');
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      return showError('😕 Could not load JSON', d.error || `Server returned ${res.status}.`);
    }
    rawText = await res.text();
    let parsed;
    try { parsed = JSON.parse(rawText); } catch (_) { parsed = rawText; }
    showRecord(parsed);
  } catch (_) {
    showError('😕 Could not load JSON', 'Network error. Please try again.');
  }
}

async function load() {
  if (!id) return showError('Missing ID', 'This viewer link is incomplete.');
  if (isJsonbin) return loadJsonbin();
  try {
    if (!(await loadBuiltinMeta())) return;
  } catch (_) {
    return showError('😕 Could not load', 'Network error while loading this JSON. (Built-in viewer links need the JsonHost Node server — on GitHub Pages use Jsonbin links.)');
  }
  if (meta.hasPassword && !currentPassword) {
    $('passwordGate').classList.remove('hidden');
    $('gatePassword').focus();
    return;
  }
  await loadBuiltinContent();
}

$('gateUnlock').addEventListener('click', () => {
  currentPassword = $('gatePassword').value;
  if (!currentPassword) return toast('Enter the password first.');
  try { sessionStorage.setItem('jh_pw_' + id, currentPassword); } catch (_) {}
  loadBuiltinContent();
});
$('gatePassword').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('gateUnlock').click(); });

$('downloadBtn').addEventListener('click', () => {
  if (!rawText) return toast('Load the JSON first (enter password if required).');
  const blob = new Blob([rawText], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(meta && meta.name) || id}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});
$('copySnippetBtn').addEventListener('click', () => copyText($('viewSnippet').textContent, 'Snippet copied 📋'));

load();
