# JsonHost — Upload JSON, Get a URL

A small **Jsonbin.io-style** web app: upload a JSON file (or paste JSON), choose
**how long it should stay alive**, and get a **URL that serves exactly that JSON** —
ready to `fetch()` from any other app, script, or project.

- 📁 Upload a `.json` file (drag & drop) or paste JSON
- ⏱️ Duration picker: 1 hour → 90 days → **never expires** (auto-deleted after expiry)
- 🔗 You get 3 links per upload:
  - **Raw URL** `/r/<id>` — returns the JSON, with open CORS (use this in your app)
  - **API URL** `/api/<id>` — same JSON + `X-Expires-At` header
  - **Viewer page** `/view/<id>` — pretty-printed JSON with copy/download
- 🔒 Optional password protection, custom URL slug (`/r/my-data`), delete token
- ☁️ **Optional Jsonbin.io mode** — store the bin on *your own* Jsonbin account using
  your API key, so it lives as long as your account does
- 🗂️ "My uploads" list (in the browser) with copy/view/delete

## Run locally

Requires Node.js ≥ 18. No dependencies to install (zero-dependency server).

```bash
npm start          # or: node server.js
# open http://localhost:3000
```

Environment variables:

| Variable       | Default | Meaning                                   |
|----------------|---------|-------------------------------------------|
| `PORT`         | `3000`  | Port to listen on                         |
| `HOST`         | `0.0.0.0` | Bind address                            |
| `DATA_DIR`     | `./data` | Where uploads + index are stored         |
| `MAX_UPLOAD_MB`| `2`     | Max JSON size in MB                       |

## How the two storage modes work

### 1. Built-in (this server)
Files are saved under `DATA_DIR/files/` with an index in `DATA_DIR/store.json`.
Each upload gets `expiresAt = now + chosen duration`; an hourly sweep (and lazy
checks on access) deletes expired files. `410 Gone` is returned after expiry.

> ⚠️ **Persistence warning:** this only lasts as long as the host's disk does.
> On ephemeral hosts (free tiers that restart/redeploy), attach a **persistent
> disk/volume** and set `DATA_DIR` to it (e.g. Render Persistent Disk, a VPS
> folder, Docker volume — see the included `Dockerfile`). Otherwise uploads can
> be lost on restart/redeploy.

### 2. Jsonbin.io (your account — long-term)
Pick "☁️ My Jsonbin.io account", paste a Master Key from
<https://jsonbin.io/api-key>, and the bin is created on **your** account as a
private bin via `POST https://api.jsonbin.io/v3/b`. The key is forwarded only for
that one request and is **never stored or logged** by this server (you may
optionally remember it in your own browser's localStorage).

You get the raw bin URL `https://api.jsonbin.io/v3/b/<id>?meta=false`.
Note: Jsonbin bins don't have a native auto-expiry — manage/delete them from your
Jsonbin dashboard. That's exactly why this mode keeps files the longest.

## Use your URL in another app

```js
// JavaScript
const res = await fetch("https://your-host/r/abc123XYZ9");
const data = await res.json();
```
```python
# Python
import requests
data = requests.get("https://your-host/r/abc123XYZ9").json()
```
```bash
# cURL
curl "https://your-host/r/abc123XYZ9"
```

Password-protected uploads (built-in mode): send header `x-json-password: <pw>`
or append `?password=<pw>` to the URL.

## API

| Method | Route             | Description |
|--------|-------------------|-------------|
| `POST` | `/api/upload`     | `{content, name, slug, expiresInSeconds, password, storage, jsonbinApiKey}` → URLs + delete token |
| `GET`  | `/r/:id`          | Raw JSON (CORS `*`) |
| `GET`  | `/api/:id`        | Raw JSON |
| `GET`  | `/api/:id/meta`   | Metadata: name, createdAt, expiresAt, size, hasPassword |
| `DELETE` | `/api/:id`      | Header `x-delete-token: <token from upload>` |
| `GET`  | `/view/:id`       | Pretty viewer page |
| `GET`  | `/api/health`     | Health check |

## Deploy

Any Node host works (`npm start`, set `PORT`). Quick paths:

- **Render:** New Web Service → connect repo → Runtime: Node, Build: *(blank)*,
  Start: `npm start`. Add a Persistent Disk mounted at `/app/data` for
  long-term built-in storage (or just use Jsonbin mode).
- **Railway / Fly.io / VPS:** same start command; mount a volume at `DATA_DIR`.
- **Docker:** `docker build -t jsonhost . && docker run -p 3000:3000 -v jsonhost-data:/app/data jsonhost`
