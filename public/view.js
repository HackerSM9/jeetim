'use strict';
/* JsonHost — viewer page (/view/:id) */

const $ = (id) => document.getElementById(id);
const id = decodeURIComponent(location.pathname.replace(/^\/view\//, '').replace(/\.json$/i, ''));

let currentPassword = sessionStorage.getItem('jh_pw_' + id) || '';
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
  const base = `${location.origin}/r/${encodeURIComponent(id)}`;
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
  chips.push(`<span class="meta-chip">🗓️ Created <b>${fmtDate(meta.createdAt)}</b></span>`);
  chips.push(`<span class="meta-chip">${meta.expiresAt ? `Expires <b>${fmtDate(meta.expiresAt)}</b>` : '♾️ <b>Never expires</b>'}</span>`);
  chips.push(`<span class="meta-chip" id="countdownChip"><b>${countdownText(meta.expiresAt)}</b></span>`);
  if (meta.hasPassword) chips.push(`<span class="meta-chip">🔒 <b>Password protected</b></span>`);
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

async function load() {
  if (!id) return showError('Missing ID', 'This viewer link is incomplete.');

  // metadata first (tells us about expiry / password)
  try {
    const metaRes = await fetch(`/api/${encodeURIComponent(id)}/meta`);
    const metaData = await metaRes.json().catch(() => ({}));
    if (metaRes.status === 410) return showError('⏰ This JSON has expired', 'It reached the end of its chosen duration and was automatically deleted.');
    if (!metaRes.ok) return showError('😕 Not found', metaData.error || 'This JSON link does not exist or was deleted.');
    meta = metaData;
  } catch (_) {
    return showError('😕 Could not load', 'Network error while loading this JSON.');
  }

  $('viewTitle').textContent = meta.name || `JSON: ${meta.id}`;
  $('viewSub').textContent = `${location.origin}/r/${meta.id}`;
  renderStats();
  $('openRawBtn').href = rawUrl();
  $('copyRawBtn').addEventListener('click', () => copyText(rawUrl(), 'Raw JSON URL copied 📋'));

  // show delete button only if this browser uploaded it (token saved locally)
  try {
    const mine = JSON.parse(localStorage.getItem('jh_uploads') || '[]');
    const rec = mine.find((u) => u.id === meta.id && u.storage === 'builtin');
    if (rec && rec.deleteToken) {
      $('deleteBtn').classList.remove('hidden');
      $('deleteBtn').addEventListener('click', async () => {
        if (!confirm('Delete this JSON permanently? Its URL will stop working.')) return;
        const res = await fetch(`/api/${encodeURIComponent(meta.id)}`, { method: 'DELETE', headers: { 'X-Delete-Token': rec.deleteToken } });
        if (res.ok) {
          localStorage.setItem('jh_uploads', JSON.stringify(mine.filter((u) => u.id !== meta.id)));
          showError('🗑️ Deleted', 'This JSON was deleted. Its URL no longer works.');
        } else {
          toast('Delete failed.');
        }
      });
    }
  } catch (_) {}

  if (meta.hasPassword && !currentPassword) {
    $('passwordGate').classList.remove('hidden');
    $('gatePassword').focus();
    return;
  }

  await loadContent();
}

async function loadContent() {
  try {
    const headers = currentPassword ? { 'X-Json-Password': currentPassword } : {};
    const res = await fetch(`/api/${encodeURIComponent(id)}`, { headers });
    if (res.status === 401) {
      currentPassword = '';
      sessionStorage.removeItem('jh_pw_' + id);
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
    try { parsed = JSON.parse(rawText); }
    catch (_) { parsed = rawText; }

    $('passwordGate').classList.add('hidden');
    $('errorGate').classList.add('hidden');
    const view = $('jsonView');
    view.innerHTML = typeof parsed === 'string' ? escapeHtml(parsed) : highlightJson(parsed);
    view.classList.remove('hidden');
    $('openRawBtn').href = rawUrl();

    const url = rawUrl();
    $('viewSnippet').textContent = `// JavaScript\nconst res = await fetch("${url}");\nconst data = await res.json();\nconsole.log(data);`;
    $('howCard').classList.remove('hidden');
    document.title = `${meta.name || meta.id} — JsonHost`;
  } catch (_) {
    showError('😕 Could not load JSON', 'Network error. Please try again.');
  }
}

$('gateUnlock').addEventListener('click', () => {
  currentPassword = $('gatePassword').value;
  if (!currentPassword) return toast('Enter the password first.');
  sessionStorage.setItem('jh_pw_' + id, currentPassword);
  loadContent();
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
