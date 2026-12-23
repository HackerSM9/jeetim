# JsonHost — Upload JSON, Get a URL

A small **Jsonbin.io-style** web app: upload a JSON file (or paste JSON), choose
**how long it should stay alive**, and get a **URL that serves exactly that JSON** —
ready to `fetch()` from any other app, script, or project.

- 📁 Upload a `.json` file (drag & drop) or paste JSON — validated before upload
- ⏱️ Duration picker: 1 hour → 90 days → **never expires**
- 🔗 You get 3 links per upload: raw JSON URL, API URL, and a pretty viewer page
- 🔒 Optional password + custom URL slug + delete token (built-in server mode)
- ☁️ **Jsonbin.io mode** — browser uploads straight to *your* Jsonbin account:
  longest retention, and it works on static hosting (GitHub Pages) with no server
- 🗂️ "My uploads" list (in the browser) with copy/view/delete + auto-delete of expired bins

---

## 🌐 Deploy on GitHub Pages (recommended for this repo)

GitHub Pages hosts **static files only** — it cannot run a Node server or a
database. This repo is laid out for it: `index.html` and friends live at the
repo **root**, so Pages can serve them directly.

1. Go to your repo → **Settings → Pages**
2. **Build and deployment → Source: “Deploy from a branch”**
3. Branch: `main` (merge this feature branch first) or this branch
   `arena/9c1b5c34-jeetim`, folder: **`/(root)`** → **Save**
4. Wait ~1 minute. Your site is live at
   `https://<username>.github.io/jeetim/`

Then on the site, pick **“☁️ My Jsonbin.io account”**, paste your Master Key
(free at <https://jsonbin.io/api-key>), upload JSON, and copy the URL — e.g.
`https://api.jsonbin.io/v3/b/690abc123def4567?meta=false`. That URL lives on
**your** Jsonbin account and works from anywhere, for as long as your account
does. No server needed — your browser talks to Jsonbin directly.

### What works / doesn't work on GitHub Pages

| Feature | GitHub Pages (static) | Node host (Render etc.) |
|---|---|---|
| ☁️ Jsonbin mode (upload + URL) | ✅ works 100% in-browser | ✅ also works |
| 🚀 Built-in storage mode | ❌ needs a server — app warns & blocks it | ✅ works |
| Duration / expiry | Tracked in your browser; expired bins are **auto-deleted from Jsonbin** when you open the site with the key remembered (tick “remember key”) | ✅ enforced by the server, files auto-deleted |
| Password protection | ❌ (Jsonbin links are readable by anyone who has them) | ✅ |
| Viewer page `view.html?id=…&src=jsonbin` | ✅ fetches Jsonbin directly | ✅ |

Honest note on expiry in Jsonbin mode: Jsonbin itself has no expiry setting,
so the raw Jsonbin URL stays live until the bin is deleted. The duration you
pick is tracked in this browser (My Uploads shows the countdown), and with
“remember key” ticked the site deletes the bin from Jsonbin automatically
once you open it after the expiry time.

---

## 💻 Run locally (Node server mode)

Requires Node.js ≥ 18. Zero dependencies — nothing to install.

```bash
npm start          # or: node server.js
# open http://localhost:3000
```

Environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `HOST` | `0.0.0.0` | Bind address |
| `DATA_DIR` | `./data` | Where uploads + index are stored |
| `MAX_UPLOAD_MB` | `2` | Max JSON size in MB |

In this mode **built-in storage** saves files under `DATA_DIR/files/` with an
index in `DATA_DIR/store.json`, each with `expiresAt = now + chosen duration`
(expired files are swept and return `410 Gone`). ⚠️ Attach a **persistent
disk/volume** on your host (or files vanish on redeploy) — or just use Jsonbin
mode, which persists on your Jsonbin account. A `Dockerfile` with a data
volume is included.

## 🔌 Use your URL in another app

```js
// JavaScript
const res = await fetch("https://api.jsonbin.io/v3/b/690abc123def4567?meta=false");
const data = await res.json();
```
```python
# Python
import requests
data = requests.get("https://api.jsonbin.io/v3/b/690abc123def4567?meta=false").json()
```
```bash
curl "https://api.jsonbin.io/v3/b/690abc123def4567?meta=false"
```

Password-protected built-in uploads: header `x-json-password: <pw>` or `?password=<pw>`.

## 📡 API (Node server mode)

| Method | Route | Description |
|---|---|---|
| `POST` | `/api/upload` | `{content, name, slug, expiresInSeconds, password, storage, jsonbinApiKey}` → URLs + delete token |
| `GET` | `/r/:id` | Raw JSON (CORS `*`) |
| `GET` | `/api/:id` | Raw JSON |
| `GET` | `/api/:id/meta` | Metadata: name, createdAt, expiresAt, size, hasPassword |
| `DELETE` | `/api/:id` | Header `x-delete-token: <token from upload>` |
| `GET` | `/view.html?id=:id` | Pretty viewer page |
| `GET` | `/api/health` | Health check |

## 🚀 Other deploy options

- **Render/Railway/Fly/VPS:** start command `npm start`, set `PORT`, mount a
  persistent disk at `DATA_DIR` for built-in mode.
- **Docker:** `docker build -t jsonhost . && docker run -p 3000:3000 -v jsonhost-data:/app/data jsonhost`
