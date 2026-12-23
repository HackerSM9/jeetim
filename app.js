'use strict';
/* JsonHost — home page logic */

const $ = (id) => document.getElementById(id);
const els = {
  tabFile: $('tabFile'), tabPaste: $('tabPaste'),
  filePane: $('filePane'), pastePane: $('pastePane'),
  dropzone: $('dropzone'), fileInput: $('fileInput'), fileName: $('fileName'),
  pasteArea: $('pasteArea'), jsonStatus: $('jsonStatus'),
  binName: $('binName'), customSlug: $('customSlug'),
  durationPills: $('durationPills'), expiryPreview: $('expiryPreview'),
  storageBuiltin: $('storageBuiltin'), storageJsonbin: $('storageJsonbin'),
  jsonbinPanel: $('jsonbinPanel'), jsonbinKey: $('jsonbinKey'), rememberKey: $('rememberKey'),
  password: $('password'), uploadBtn: $('uploadBtn'), errorBox: $('errorBox'),
  resultCard: $('resultCard'), resultUrl: $('resultUrl'),
  resultViewUrl: $('resultViewUrl'), resultApiUrl: $('resultApiUrl'), resultMeta: $('resultMeta'),
  tokenBox: $('tokenBox'), deleteTokenText: $('deleteTokenText'),
  snippetBox: $('snippetBox'), myUploadsList: $('myUploadsList'), toast: $('toast'),
  ghNotice: $('ghNotice'),
  previewNotice: $('previewNotice'),
  jsonbinConnStatus: $('jsonbinConnStatus'),
};

/* GitHub Pages = static hosting only (no Node server / database).
   Detection: hostname ends with github.io */
const isGitHubPagesHost = () => location.hostname.endsWith('github.io');
const basePath = () => location.pathname.slice(0, location.pathname.lastIndexOf('/') + 1);
/* Arena live-preview sandbox: the page runs inside an e2b.app iframe and
   external fetches (api.jsonbin.io) are blocked there. */
const isPreviewHost = () => location.hostname.includes('.e2b.app');

let currentJsonText = '';       // the JSON candidate (file content or pasted text)
let currentJsonValid = false;
let selectedSeconds = 86400;    // default: 1 day
let selectedLabel = '1 day';
let storageMode = 'builtin';    // 'builtin' | 'jsonbin'
let lastRawUrl = '';
let snippetKind = 'js';

/* ------------------------------------------------------------ helpers -- */
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => els.toast.classList.remove('show'), 2600);
}

function copyText(text, msg = 'Copied to clipboard 📋') {
  if (navigator.clipboard && window.isSecureContext !== false) {
    navigator.clipboard.writeText(text).then(() => toast(msg)).catch(() => fallbackCopy(text, msg));
  } else {
    fallbackCopy(text, msg);
  }
}
function fallbackCopy(text, msg) {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); toast(msg); } catch (_) { toast('Copy failed — select and copy manually.'); }
  ta.remove();
}

const fmtSize = (b) => b < 1024 ? `${b} B` : b < 1024 * 1024 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1024 / 1024).toFixed(2)} MB`;
const fmtDate = (ts) => ts ? new Date(ts).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never';

function timeLeftText(expiresAt) {
  if (!expiresAt) return 'never expires ♾️';
  const ms = expiresAt - Date.now();
  if (ms <= 0) return 'expired';
  const s = Math.floor(ms / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  if (d >= 1) return `expires in ${d}d ${h}h`;
  if (h >= 1) return `expires in ${h}h ${m}m`;
  if (m >= 1) return `expires in ${m}m`;
  return `expires in ${s}s`;
}

function showError(msg) {
  if (!msg) { els.errorBox.classList.remove('show'); els.errorBox.textContent = ''; return; }
  els.errorBox.textContent = msg;
  els.errorBox.classList.add('show');
  els.errorBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ---------------------------------------------- JSON checking / tabs -- */
function setJsonCandidate(text, sourceName) {
  currentJsonText = text || '';
  const trimmed = currentJsonText.trim();
  if (!trimmed) {
    currentJsonValid = false;
    els.jsonStatus.className = 'json-status idle';
    els.jsonStatus.textContent = 'No JSON yet — upload a file or paste JSON to check it.';
    return;
  }
  try {
    const parsed = JSON.parse(trimmed);
    currentJsonValid = true;
    const type = Array.isArray(parsed) ? `Array (${parsed.length} items)` : parsed === null ? 'null' : typeof parsed === 'object' ? `Object (${Object.keys(parsed).length} keys)` : typeof parsed;
    els.jsonStatus.className = 'json-status ok';
    els.jsonStatus.textContent = `✅ Valid JSON — ${type}, ${fmtSize(new Blob([trimmed]).size)}${sourceName ? ` · from ${sourceName}` : ''}`;
  } catch (e) {
    currentJsonValid = false;
    els.jsonStatus.className = 'json-status bad';
    els.jsonStatus.textContent = `❌ Invalid JSON: ${e.message}`;
  }
}

function showPane(mode) {
  const isFile = mode === 'file';
  els.filePane.classList.toggle('hidden', !isFile);
  els.pastePane.classList.toggle('hidden', isFile);
  els.tabFile.classList.toggle('active', isFile);
  els.tabPaste.classList.toggle('active', !isFile);
  if (!isFile) els.pasteArea.focus();
}
els.tabFile.addEventListener('click', () => showPane('file'));
els.tabPaste.addEventListener('click', () => showPane('paste'));
els.pasteArea.addEventListener('input', () => setJsonCandidate(els.pasteArea.value));

/* ------------------------------------------------------------ file -- */
function handleFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    els.fileName.textContent = `📄 ${file.name} (${fmtSize(file.size)})`;
    els.fileName.classList.remove('hidden');
    if (!els.binName.value) els.binName.value = file.name.replace(/\.json$/i, '');
    setJsonCandidate(String(reader.result || ''), file.name);
  };
  reader.onerror = () => showError('Could not read that file. Please try again.');
  reader.readAsText(file);
}
els.dropzone.addEventListener('click', () => els.fileInput.click());
els.dropzone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); els.fileInput.click(); } });
els.fileInput.addEventListener('change', () => handleFile(els.fileInput.files[0]));
['dragenter', 'dragover'].forEach((ev) => els.dropzone.addEventListener(ev, (e) => { e.preventDefault(); els.dropzone.classList.add('drag'); }));
['dragleave', 'drop'].forEach((ev) => els.dropzone.addEventListener(ev, (e) => { e.preventDefault(); els.dropzone.classList.remove('drag'); }));
els.dropzone.addEventListener('drop', (e) => handleFile(e.dataTransfer.files && e.dataTransfer.files[0]));

/* --------------------------------------------------------- duration -- */
function updateExpiryPreview() {
  if (storageMode === 'jsonbin') {
    if (!selectedSeconds) {
      els.expiryPreview.innerHTML = `☁️ <b>Jsonbin mode — never expires:</b> stored on <b>your Jsonbin.io account</b> and stays live until you delete it. Works 100% on GitHub Pages, no server needed.`;
    } else {
      const at = Date.now() + selectedSeconds * 1000;
      els.expiryPreview.innerHTML = `☁️ <b>Jsonbin mode — ${selectedLabel}:</b> stored on <b>your Jsonbin.io account</b> (works on GitHub Pages ✓).<br>⏱️ Expiry is tracked here in this browser (until <b>${fmtDate(at)}</b>): tick “remember key” below and, when you next open this site after expiry, the bin is <b>auto-deleted from Jsonbin</b> for you. Until then the Jsonbin URL stays live — that is what holds your file for a long time.`;
    }
    return;
  }
  if (!selectedSeconds) {
    els.expiryPreview.innerHTML = `♾️ <b>Never expires.</b> This JSON will stay at its URL until you delete it manually.`;
  } else {
    const at = Date.now() + selectedSeconds * 1000;
    els.expiryPreview.innerHTML = `⏱️ This JSON will be <b>alive for ${selectedLabel}</b> and then automatically deleted.<br>🗓️ Expires on <b>${fmtDate(at)}</b>.`;
  }
}
els.durationPills.addEventListener('click', (e) => {
  const pill = e.target.closest('.pill');
  if (!pill) return;
  els.durationPills.querySelectorAll('.pill').forEach((p) => p.classList.remove('active'));
  pill.classList.add('active');
  selectedSeconds = parseInt(pill.dataset.seconds, 10) || 0;
  selectedLabel = pill.dataset.label;
  updateExpiryPreview();
});

/* ---------------------------------------------------------- storage -- */
function setStorage(mode) {
  storageMode = mode;
  els.storageBuiltin.classList.toggle('active', mode === 'builtin');
  els.storageJsonbin.classList.toggle('active', mode === 'jsonbin');
  els.jsonbinPanel.classList.toggle('hidden', mode !== 'jsonbin');
  // Password protection exists only in built-in (server) mode — Jsonbin bins
  // are readable by anyone who has the link, there is no password option.
  els.password.disabled = mode === 'jsonbin';
  els.password.placeholder = mode === 'jsonbin'
    ? 'Not available in Jsonbin mode (anyone with the link can read)'
    : 'Leave blank for a public URL';
  if (mode === 'jsonbin') testJsonbinConnection();
  updateExpiryPreview();
}
els.storageBuiltin.addEventListener('click', () => {
  setStorage('builtin');
  if (isGitHubPagesHost()) toast('⚠️ Built-in mode needs a Node server host — on GitHub Pages please use ☁️ Jsonbin mode.');
});
els.storageJsonbin.addEventListener('click', () => setStorage('jsonbin'));
els.storageBuiltin.addEventListener('keydown', (e) => { if (e.key === 'Enter') setStorage('builtin'); });
els.storageJsonbin.addEventListener('keydown', (e) => { if (e.key === 'Enter') setStorage('jsonbin'); });

// Remembered Jsonbin key (browser only)
try {
  const savedKey = localStorage.getItem('jh_jsonbin_key');
  if (savedKey) { els.jsonbinKey.value = savedKey; els.rememberKey.checked = true; }
} catch (_) {}

/* --------------------------------------------------------- snippets -- */
function snippetFor(kind, url) {
  if (kind === 'py') {
    return `# Python — fetch your JSON anywhere\nimport requests\n\nresp = requests.get("${url}")\ndata = resp.json()\nprint(data)`;
  }
  if (kind === 'curl') {
    return `# cURL — fetch your JSON from a terminal\ncurl "${url}"`;
  }
  return `// JavaScript — fetch your JSON anywhere\nconst res = await fetch("${url}");\nconst data = await res.json();\nconsole.log(data);`;
}
function renderSnippet() {
  if (!lastRawUrl) return;
  els.snippetBox.textContent = snippetFor(snippetKind, lastRawUrl);
}
document.querySelectorAll('.code-tab').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.code-tab').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    snippetKind = btn.dataset.snippet;
    renderSnippet();
  });
});
$('copySnippet').addEventListener('click', () => copyText(els.snippetBox.textContent, 'Code snippet copied 📋'));
$('copyResultUrl').addEventListener('click', () => copyText(els.resultUrl.value, 'JSON URL copied 📋'));
$('copyToken').addEventListener('click', () => copyText(els.deleteTokenText.textContent, 'Delete token copied 🔑'));

/* -------------------------------------------------------- my uploads -- */
const LS_KEY = 'jh_uploads';
function loadUploads() {
  try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch (_) { return []; }
}
function saveUploads(list) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(list)); } catch (_) {}
}
function addUpload(rec) {
  const list = loadUploads().filter((u) => u.id !== rec.id || u.storage !== rec.storage);
  list.unshift(rec);
  saveUploads(list);
  renderMyUploads();
}
function removeUpload(id, storage) {
  saveUploads(loadUploads().filter((u) => !(u.id === id && u.storage === storage)));
  renderMyUploads();
}

function renderMyUploads() {
  const list = loadUploads();
  if (!list.length) {
    els.myUploadsList.innerHTML = '<p class="empty-note">No uploads yet. Create your first JSON URL above 👆</p>';
    return;
  }
  els.myUploadsList.innerHTML = '';
  list.forEach((u) => {
    const expired = u.expiresAt && Date.now() > u.expiresAt;
    const row = document.createElement('div');
    row.className = 'upload-item';
    const expiryHtml = expired
      ? '<span class="expired-badge">⛔ expired</span>'
      : u.storage === 'jsonbin'
        ? '<span class="forever-badge">☁️ on Jsonbin (no expiry)</span>'
        : u.expiresAt
          ? `⏱️ ${timeLeftText(u.expiresAt)}`
          : '<span class="forever-badge">♾️ never expires</span>';

    row.innerHTML = `
      <div class="info">
        <div class="name">${escapeHtml(u.name || u.id)}</div>
        <div class="sub"><a href="${escapeAttr(u.rawUrl)}" target="_blank" rel="noopener">${escapeHtml(u.rawUrl)}</a></div>
        <div class="sub">${expiryHtml}${u.expiresAt && !expired ? ` · until ${escapeHtml(fmtDate(u.expiresAt))}` : ''} · ${fmtSize(u.size || 0)} · ${escapeHtml(String(u.storage === 'jsonbin' ? 'Jsonbin.io' : 'This server'))}</div>
      </div>`;
    const actions = document.createElement('div');
    actions.style.display = 'flex'; actions.style.gap = '8px'; actions.style.flexWrap = 'wrap';

    const viewBtn = document.createElement('a');
    viewBtn.className = 'btn copy small'; viewBtn.textContent = '👀 View';
    viewBtn.href = u.viewUrl; viewBtn.target = '_blank'; viewBtn.rel = 'noopener';

    const copyBtn = document.createElement('button');
    copyBtn.className = 'btn copy small'; copyBtn.type = 'button'; copyBtn.textContent = '📋 Copy URL';
    copyBtn.addEventListener('click', () => copyText(u.rawUrl));

    const delBtn = document.createElement('button');
    delBtn.className = 'btn danger-ghost small'; delBtn.type = 'button'; delBtn.textContent = '🗑️ Delete';
    delBtn.addEventListener('click', () => deleteUpload(u));

    actions.append(viewBtn, copyBtn, delBtn);
    row.appendChild(actions);
    els.myUploadsList.appendChild(row);
  });
}

function savedJsonbinKey() {
  try { return localStorage.getItem('jh_jsonbin_key') || ''; } catch (_) { return ''; }
}

/* Direct browser -> Jsonbin.io upload. This is what makes the app work on
   GitHub Pages (static hosting): no server of ours is involved at all.
   The bin is public-readable (anyone with the link can GET it, like a share
   link) but only the owner (Master Key) can modify/delete it. */
async function uploadViaJsonbinDirect(contentText, name, key) {
  const parsed = JSON.parse(contentText);
  let res;
  try {
    res = await fetch('https://api.jsonbin.io/v3/b', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Master-Key': key,
        'X-Bin-Private': 'false',
        'X-Bin-Name': name,
      },
      body: JSON.stringify(parsed),
    });
  } catch (netErr) {
    const e = new Error('Direct browser → api.jsonbin.io failed (network/CORS): ' + netErr.message);
    e.isNetworkError = true;
    throw e;
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const hint = res.status >= 500
      ? ' This looks like a temporary Jsonbin server error — please press Upload again in a moment.'
      : ' Please check your API key (free at https://jsonbin.io/api-key).';
    const e = new Error(`Jsonbin rejected the upload (${res.status}): ${data.message || res.statusText}.${hint}`);
    e.isHttpError = true;
    throw e;
  }
  const id = data.metadata && data.metadata.id;
  if (!id) throw new Error('Jsonbin did not return a bin id.');
  const expiresAt = selectedSeconds ? Date.now() + selectedSeconds * 1000 : null;
  const viewBase = `${location.origin}${basePath()}view.html`;
  return {
    ok: true,
    storage: 'jsonbin',
    id,
    name,
    size: new Blob([contentText]).size,
    createdAt: Date.now(),
    expiresAt,
    rawUrl: `https://api.jsonbin.io/v3/b/${id}?meta=false`,
    apiUrl: `https://api.jsonbin.io/v3/b/${id}?meta=false`,
    viewUrl: `${viewBase}?id=${encodeURIComponent(id)}&src=jsonbin${expiresAt ? `&exp=${expiresAt}` : ''}`,
    deleteToken: null,
  };
}

/* Jsonbin upload with fallback:
   1) direct from the browser (works on GitHub Pages / any real hosting)
   2) if the browser call is blocked (network/CORS, e.g. inside the Arena
      preview iframe) and this app runs on a Node server, retry through
      that server (POST api/upload) — works on hosts with internet egress.
   HTTP rejections (bad key, Jsonbin 5xx) are NOT retried: they are real
   answers from Jsonbin. */
async function uploadViaJsonbin(contentText, name) {
  const key = els.jsonbinKey.value.trim() || savedJsonbinKey();
  if (!key) throw new Error('Jsonbin mode needs your API key. Get one free at https://jsonbin.io/api-key and paste it above.');
  try {
    return await uploadViaJsonbinDirect(contentText, name, key);
  } catch (directErr) {
    if (!directErr.isNetworkError) throw directErr;
    if (isGitHubPagesHost()) {
      throw new Error(directErr.message + '\nOn GitHub Pages there is no server fallback. Check your connection / disable VPN or ad-blocker for api.jsonbin.io, then try again. (In the Arena preview, use 🚀 Built-in mode instead.)');
    }
    try {
      const res = await fetch('api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content: contentText, name, storage: 'jsonbin', jsonbinApiKey: key }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Server proxy failed (${res.status})`);
      const expiresAt = selectedSeconds ? Date.now() + selectedSeconds * 1000 : null;
      return {
        ...data,
        expiresAt,
        viewUrl: `${location.origin}${basePath()}view.html?id=${encodeURIComponent(data.id)}&src=jsonbin${expiresAt ? `&exp=${expiresAt}` : ''}`,
      };
    } catch (proxyErr) {
      throw new Error(directErr.message + '\nFallback via this server also failed: ' + proxyErr.message + '\n💡 ' + (isPreviewHost()
        ? 'This Arena preview blocks Jsonbin calls both from the page and from the sandbox server — use 🚀 Built-in mode here for testing. ☁️ Jsonbin mode will work on your deployed GitHub Pages site.'
        : 'Try again in a moment, or use 🚀 Built-in mode.'));
    }
  }
}

/* One-time reachability check shown in the Jsonbin panel. Any HTTP answer
   (even 404 for the dummy id) means the network path works; a TypeError
   means the call is blocked before it leaves the page (preview iframe /
   network / blocker). */
let _jbPingDone = false;
async function testJsonbinConnection() {
  const el = els.jsonbinConnStatus;
  if (!el || _jbPingDone) return;
  _jbPingDone = true;
  el.textContent = '🌐 Testing connection to api.jsonbin.io…';
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const res = await fetch('https://api.jsonbin.io/v3/b/000000000000000000000000', { signal: ctrl.signal });
    clearTimeout(t);
    el.innerHTML = `🌐 api.jsonbin.io reachable from this page ✅ (server answered HTTP ${res.status})`;
  } catch (e) {
    el.innerHTML = isPreviewHost()
      ? '🌐 api.jsonbin.io is <b>blocked from this Arena preview</b> ❌ — Jsonbin mode cannot upload here. Use 🚀 Built-in mode in preview; Jsonbin mode works on your deployed site.'
      : '🌐 Could not reach api.jsonbin.io from this page ❌ (' + escapeHtml(e.message) + '). Check internet / VPN / ad-blocker, then press Upload again.';
  }
}

/* On GitHub Pages there is no server to enforce expiry, so when the owner
   opens this site with a remembered Jsonbin key, expired bins are deleted
   from Jsonbin for real (DELETE needs the owner's Master Key). */
async function sweepExpiredJsonbinUploads() {
  const key = savedJsonbinKey();
  if (!key) return;
  const expired = loadUploads().filter((u) => u.storage === 'jsonbin' && u.expiresAt && Date.now() > u.expiresAt);
  for (const u of expired) {
    try {
      const res = await fetch(`https://api.jsonbin.io/v3/b/${encodeURIComponent(u.id)}`, {
        method: 'DELETE',
        headers: { 'X-Master-Key': key },
      });
      if (res.ok || res.status === 404) removeUpload(u.id, u.storage);
    } catch (_) { /* offline etc. — try again next visit */ }
  }
}

async function deleteUpload(u) {
  if (u.storage === 'jsonbin') {
    const key = els.jsonbinKey.value.trim() || savedJsonbinKey()
      || prompt('Enter your Jsonbin.io Master Key to delete this bin from your Jsonbin account:');
    if (!key) return;
    if (!confirm(`Delete "${u.name || u.id}" from your Jsonbin.io account permanently?\nIts URL will stop working.`)) return;
    try {
      const res = await fetch(`https://api.jsonbin.io/v3/b/${encodeURIComponent(u.id)}`, {
        method: 'DELETE',
        headers: { 'X-Master-Key': key },
      });
      if (!res.ok && res.status !== 404) throw new Error(`Jsonbin delete failed (${res.status}). Check your API key.`);
      removeUpload(u.id, u.storage);
      toast('🗑️ Deleted from Jsonbin.io — the URL no longer works.');
    } catch (e) {
      showError(e.message);
    }
    return;
  }
  const token = u.deleteToken || prompt(`Enter the delete token for "${u.name || u.id}" (shown when you uploaded it):`);
  if (!token) return;
  try {
    const res = await fetch(`api/${encodeURIComponent(u.id)}`, { method: 'DELETE', headers: { 'X-Delete-Token': token } });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Delete failed.');
    removeUpload(u.id, u.storage);
    toast('🗑️ Deleted — the URL no longer works.');
  } catch (e) {
    showError(e.message);
  }
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function escapeAttr(s) { return escapeHtml(s); }

/* ------------------------------------------------------------ upload -- */
els.uploadBtn.addEventListener('click', async () => {
  showError('');
  if (!currentJsonText.trim()) {
    return showError('Please upload a .json file or paste some JSON first.');
  }
  if (!currentJsonValid) {
    return showError('That is not valid JSON. Please fix it — check the message under the upload area above.');
  }
  if (storageMode === 'jsonbin' && !els.jsonbinKey.value.trim()) {
    return showError('Jsonbin mode needs your API key. Get one free at https://jsonbin.io/api-key and paste it above.');
  }
  if (storageMode === 'builtin' && els.customSlug.value.trim() && !/^[A-Za-z0-9_-]{3,32}$/.test(els.customSlug.value.trim())) {
    return showError('Custom URL must be 3–32 characters: letters, numbers, - or _ only.');
  }

  const btn = els.uploadBtn;
  btn.disabled = true;
  btn.textContent = storageMode === 'jsonbin' ? '☁️ Uploading to Jsonbin.io…' : '⬆️ Uploading…';

  try {
    let data;
    if (storageMode === 'jsonbin') {
      // Browser -> Jsonbin.io directly. Works anywhere, incl. GitHub Pages.
      data = await uploadViaJsonbin(currentJsonText.trim(), els.binName.value.trim() || 'data');
    } else {
      if (isGitHubPagesHost()) {
        throw new Error('Built-in storage needs a Node server (GitHub Pages is static-only and cannot store files). Please switch to "☁️ My Jsonbin.io account" above — it works perfectly on GitHub Pages with your own Jsonbin key.');
      }
      const res = await fetch('api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: currentJsonText.trim(),
          name: els.binName.value.trim() || 'data',
          slug: els.customSlug.value.trim(),
          expiresInSeconds: selectedSeconds,
          password: els.password.value,
          storage: 'builtin',
        }),
      });
      data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || `Upload failed (${res.status}).`);
    }

    // remember / forget Jsonbin key per checkbox
    try {
      if (storageMode === 'jsonbin') {
        if (els.rememberKey.checked) localStorage.setItem('jh_jsonbin_key', els.jsonbinKey.value.trim());
        else localStorage.removeItem('jh_jsonbin_key');
      }
    } catch (_) {}

    lastRawUrl = data.rawUrl;
    els.resultUrl.value = data.rawUrl;
    els.resultViewUrl.href = data.viewUrl;
    els.resultViewUrl.textContent = data.viewUrl;
    els.resultApiUrl.href = data.apiUrl;
    els.resultApiUrl.textContent = data.apiUrl;

    const chips = [];
    chips.push(`<span class="meta-chip">📄 <b>${escapeHtml(data.name || data.id)}</b></span>`);
    chips.push(`<span class="meta-chip">💾 <b>${fmtSize(data.size || 0)}</b></span>`);
    chips.push(`<span class="meta-chip">🗄️ Stored on <b>${data.storage === 'jsonbin' ? 'your Jsonbin.io account' : 'this server'}</b></span>`);
    if (data.expiresAt) chips.push(`<span class="meta-chip warn">⏱️ <b>${fmtDate(data.expiresAt)}</b> (${timeLeftText(data.expiresAt)})</span>`);
    else chips.push(`<span class="meta-chip">♾️ <b>Never expires</b></span>`);
    els.resultMeta.innerHTML = chips.join('');

    if (data.deleteToken) {
      els.tokenBox.classList.remove('hidden');
      els.deleteTokenText.textContent = data.deleteToken;
    } else {
      els.tokenBox.classList.add('hidden');
    }

    renderSnippet();
    els.resultCard.classList.add('show');
    els.resultCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    els.resultUrl.select();

    addUpload({
      id: data.id, storage: data.storage, name: data.name,
      rawUrl: data.rawUrl, apiUrl: data.apiUrl, viewUrl: data.viewUrl,
      expiresAt: data.expiresAt, createdAt: data.createdAt, size: data.size,
      deleteToken: data.deleteToken || null,
    });
    toast('🎉 Your JSON URL is ready — copied below!');
  } catch (e) {
    showError(e.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '⬆️ Upload JSON & Get My URL';
  }
});

/* -------------------------------------------------------------- init -- */
if (isPreviewHost() && els.previewNotice) els.previewNotice.classList.remove('hidden');
if (isGitHubPagesHost()) {
  if (els.ghNotice) els.ghNotice.classList.remove('hidden');
  setStorage('jsonbin'); // the only mode that can work on static hosting
} else {
  setStorage(storageMode);
}
updateExpiryPreview();
renderMyUploads();
sweepExpiredJsonbinUploads(); // delete expired Jsonbin bins (owner browser)
