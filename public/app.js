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
};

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
    els.expiryPreview.innerHTML = `☁️ <b>Jsonbin mode:</b> this bin will be stored on <b>your Jsonbin.io account</b> and will <b>not auto-expire</b>. Manage or delete it anytime from your Jsonbin dashboard — perfect for holding a file for a long time.`;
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
  updateExpiryPreview();
}
els.storageBuiltin.addEventListener('click', () => setStorage('builtin'));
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

async function deleteUpload(u) {
  if (u.storage === 'jsonbin') {
    if (!confirm(`Remove "${u.name || u.id}" from this list?\n\nNote: the bin itself lives on your Jsonbin.io account — delete it there to remove it permanently.`)) return;
    removeUpload(u.id, u.storage);
    toast('Removed from this browser list.');
    return;
  }
  const token = u.deleteToken || prompt(`Enter the delete token for "${u.name || u.id}" (shown when you uploaded it):`);
  if (!token) return;
  try {
    const res = await fetch(`/api/${encodeURIComponent(u.id)}`, { method: 'DELETE', headers: { 'X-Delete-Token': token } });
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
    const res = await fetch('/api/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: currentJsonText.trim(),
        name: els.binName.value.trim() || 'data',
        slug: storageMode === 'builtin' ? els.customSlug.value.trim() : '',
        expiresInSeconds: selectedSeconds,
        password: storageMode === 'builtin' ? els.password.value : '',
        storage: storageMode,
        jsonbinApiKey: storageMode === 'jsonbin' ? els.jsonbinKey.value.trim() : '',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Upload failed (${res.status}).`);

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
updateExpiryPreview();
renderMyUploads();
