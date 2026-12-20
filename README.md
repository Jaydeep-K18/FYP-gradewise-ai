# GradeWise AI

AI-powered, human-in-the-loop answer sheet evaluation assistant. Teachers create an assessment by uploading the question paper and the answer key, from which the AI drafts the questions, answers, marks and criterion-level rubric for the teacher to check. They then upload scanned handwritten answer sheets and review AI-suggested marks beside the original scan. **The AI only suggests; a mark is final only after the teacher approves, edits or replaces it.**

Handwriting is read by **our own fine-tuned handwriting recognition models** (TrOCR-small and TrOCR-base fine-tuned on public line-level data, made robust to new writers by WiSE-FT weight interpolation, run as a confidence-based cascade: 11.9% CER on GNHK test, 8.1% on 283 unseen CVL writers) in a CPU inference service. A language model (Gemini) only grades the resulting *text* against the rubric. See [htr/README.md](htr/README.md) and [docs/research/htr-experiments.md](docs/research/htr-experiments.md).

- Project instructions: [CLAUDE.md](CLAUDE.md)
- Current status and next steps: [docs/STATUS.md](docs/STATUS.md)
- Architecture: [docs/architecture.md](docs/architecture.md) · API contract: [docs/api.md](docs/api.md)
- Research: [HTR model decision](docs/research/reports/Handwriting%20recognition%20model%20selection.md) · [dataset audit](docs/research/dataset-audit.md) · [HTR experiments](docs/research/htr-experiments.md) · [literature-notes.md](docs/research/literature-notes.md)

## Stack

MERN, TypeScript throughout: **M**ongoDB + Mongoose · **E**xpress 5 · **R**eact 19 (Vite, Tailwind, TanStack Query, react-pdf) · **N**ode.js. Background grading runs in a separate worker process using a MongoDB-backed job queue. The handwriting recogniser is an isolated Python service (PyTorch + Hugging Face Transformers, FastAPI), because model training and inference need the Python ML stack; everything else stays in the MERN app. Google Gemini grades transcribed text behind a vendor-neutral interface.

```
shared/   zod schemas + types shared by API and client (the single source of truth for contracts)
server/   Express API, worker, AI pipeline, tests
client/   React teacher dashboard and review workspace
htr/      handwriting recognition: segmentation, training, evaluation, inference service (Python)
docs/     architecture, API contract, research notes, status
```

## Run locally (step by step, for a new computer)

These steps are for a teammate setting the project up from scratch on Windows. On macOS/Linux use `cp` instead of `copy` and `htr/.venv/bin/python` instead of `htr\.venv\Scripts\python`.

### 1. Install the tools

- **Git**: https://git-scm.com
- **Node.js 22 or newer**: https://nodejs.org (developed on Node 26)
- **Python 3.12**: https://www.python.org (tick "Add python.exe to PATH" in the installer)

### 2. Get the code

```powershell
git clone https://github.com/Jaydeep-K18/FYP-gradewise-ai.git
```

```powershell
cd FYP-gradewise-ai
```

```powershell
npm install
```

### 3. Get the trained handwriting models (not in git)

The trained models are about 1.6 GB, too large for GitHub, so they are shared separately (ask Jaydeep for the shared folder). Put them here:

```
htr/models/current/   the main model (TrOCR-base, WiSE-FT)  - contains model.safetensors, config.json, tokenizer.json, calibration.json ...
htr/models/small/     the fast first-pass model (TrOCR-small) - same kind of files
```

Without these folders the app still runs, but it falls back to the public pretrained model, which reads handwriting much worse.

### 4. Set up the handwriting service (Python)

```powershell
python -m venv htr/.venv
```

```powershell
htr\.venv\Scripts\python -m pip install -r htr/requirements.txt
```

This installs PyTorch and Transformers (a few GB, takes a while). The first page you read also downloads the text-line detector once.

### 5. Create `server/.env`

```powershell
copy server\.env.example server\.env
```

Open `server/.env` and fill in:

| Variable | What to put |
|---|---|
| `GEMINI_API_KEY` | your own key from https://aistudio.google.com/apikey (free tier works) |
| `JWT_SECRET` | any 32+ random characters; generate with `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `MONGODB_URI` | **Option A, shared demo data:** the team's MongoDB Atlas connection string (ask Jaydeep, sent privately, never in git or chat groups). **Option B, own empty database:** leave it empty |
| `STORAGE_DRIVER` | `local` |

`server/.env` holds secrets. It is ignored by git: never commit it or share it publicly.

If you use the shared Atlas database (option A), your IP address must be allowed: in MongoDB Atlas go to *Network Access* and add your current IP (it changes when you change Wi-Fi). Then check everything with:

```powershell
npm run check:env
```

It tests the JWT secret, the database, the Gemini key and the handwriting service, and prints no secrets. ("Handwriting service not running" is normal before the app is started.)

### 6. Start the app

Option A, shared Atlas database:

```powershell
npm run dev:atlas
```

Option B, local database (first run downloads MongoDB, about 780 MB; data is kept in `.data/mongo`):

```powershell
npm run dev
```

Both start the handwriting service (`:8100`), the API (`:4000`), the grading worker and the web app. Open **http://localhost:5173**, then sign in or click *Create an account*. Each teacher account only sees its own assessments; the recorded demo (Mendeley Data Science exam, 10 papers) belongs to the demo teacher account in the shared Atlas database.

The first handwriting read is slow because the models load into memory.

### Troubleshooting

| Problem | Fix |
|---|---|
| Sign-in shows **Request failed (502)** | the API is not running. Run `npm run check:env` to see why, usually the database |
| `connection timed out` / "IP that isn't whitelisted" | add your current IP in Atlas *Network Access* |
| `bad auth : authentication failed` | wrong Atlas user or password in `MONGODB_URI` |
| `htr/.venv not found` | do step 4 |
| Gemini error | wrong key, or the free daily quota is used up |
| Port already in use / odd old behaviour | an old run is still going: close it, or `Get-Process node \| Stop-Process` |

More detail: [docs/LOCAL_SETUP.md](docs/LOCAL_SETUP.md) (Atlas) and [htr/README.md](htr/README.md) (training and evaluating the handwriting models). There is no synthetic demo data.

## Test

```bash
npm test
```

```bash
npm run typecheck
```

Server tests run the real API against an in-memory MongoDB with fake AI providers and a stub HTR service; no network or API quota is used. HTR tests: `cd htr && .venv/Scripts/python -m pytest -q tests`.

## Production

Everything runs from [`docker-compose.yml`](docker-compose.yml): MongoDB, the web app, the worker and `htr-service` with the deployed model. Hosting options, measured resource needs and the full list of environment variables are in [docs/deployment.md](docs/deployment.md).

```bash
docker compose --env-file .env.compose up -d --build
```

Never commit `server/.env` or `.env.compose`.
