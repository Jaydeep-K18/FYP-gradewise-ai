# Deployment

GradeWise runs as four parts: MongoDB, the web app (Express API that also serves the built React client), the grading worker, and `htr-service` (Python, CPU inference with the fine-tuned model). All four are defined in [`docker-compose.yml`](../docker-compose.yml).

## Resource needs (measured)

| Part | RAM | Notes |
|---|---|---|
| htr-service | about 650 MB resident (measured in the container after a 2-page request) | PyTorch CPU + TrOCR-small (62M params) + text detector; about 0.4 s per line and about 14 s per page natively on an 8-core laptop CPU; with the container's default `OMP_NUM_THREADS=2`, about 45–65 s per page |
| API / worker | about 200 MB each | Node 22; the worker can run inside the API process with `EMBEDDED_WORKER=true` |
| MongoDB | small | Uploaded scans are stored in GridFS (`STORAGE_DRIVER=gridfs`) when the host disk is not persistent |

## Recommended: one small VM with Docker Compose

Free platform tiers do not fit htr-service, as checked on 2026-11-19:
- **Render:** free web services have 256–512 MB of RAM, sleep after 15 minutes idle, and background workers are not free. Sources: [Render: platforms with a free tier](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026), [Render pricing review](https://jwatte.com/blog/render-com-platform-review/).
- **Hugging Face:** the docs list free "CPU basic" Spaces as 2 vCPU / 16 GB, but the same docs say compute (Docker) Spaces need a paid plan, and users report free Docker Spaces being restricted. Sources: [Spaces overview](https://huggingface.co/docs/hub/en/spaces-overview), [community thread](https://discuss.huggingface.co/t/official-community-complaint-revert-free-cpu-basic-spaces-and-remove-anti-developer-sdk-restrictions/177703).

- **Vercel (Hobby, free):** only part of the app fits ([function limits](https://vercel.com/docs/functions/limitations), [Hobby plan](https://vercel.com/docs/plans/hobby), [Daemons](https://vercel.com/kb/guide/vercel-daemons), checked 2026-11-19).
  - **Functions:** at most 300 s, 2 GB and 1 vCPU, with a 4.5 MB request body.
  - **Shared monthly quota:** 4 active CPU-hours.
  - **Daemons (background workers):**
    - Beta.
    - No persistent storage.
    - Hobby quota: 420 GB-hours of memory per month, so a 1 GiB worker running all month (about 720 GB-hours) stops around day 17.
  - **What fits:** the React client could be served from Vercel, with a rewrite of `/api/*` to the VM. The client uses a relative `/api` with `SameSite=Lax` cookies, so it must stay same-origin.
  - **What doesn't fit:** htr-service (about 2 GB for both cascade models, minutes of CPU per paper) and the worker belong on the VM.

Verify all of these before relying on them.

A single Linux VM with **2–4 vCPU / 4 GB RAM** runs everything; raise `OMP_NUM_THREADS` to the number of vCPUs for faster pages, using the [GitHub Student Developer Pack](https://education.github.com/pack) cloud credits or any small paid VM:

```bash
git clone <your repo> gradewise && cd gradewise
# copy the deployed model (not in git): htr/models/current/  (about 250 MB, from the training machine)
cp server/.env.example .env.compose
# edit .env.compose: JWT_SECRET (32+ random chars), HTR_SERVICE_TOKEN (random), CLIENT_ORIGIN=https://your-domain,
# GEMINI_API_KEY (optional: without it every answer goes to manual marking)
docker compose --env-file .env.compose up -d --build
```

Then put HTTPS in front of port 4000, for example Caddy (`caddy reverse-proxy --from your-domain --to localhost:4000`). Session cookies are `Secure` in production, so HTTPS is required.

## Alternative: split hosting

- **MongoDB:** MongoDB Atlas (M0 free cluster, 512 MB), `MONGODB_URI=mongodb+srv://…`, with `STORAGE_DRIVER=gridfs`.
- **Web app + worker:** any Docker host, using the root `Dockerfile` with `EMBEDDED_WORKER=true` so one service runs both.
- **htr-service:** any Docker host with at least 2 GB RAM, using `htr/Dockerfile` (port 7860). Set `HTR_SERVICE_TOKEN` on both sides and `HTR_SERVICE_URL=https://…` on the app.

## Environment variables (production)

| Variable | Where | Required | Purpose |
|---|---|---|---|
| `NODE_ENV=production` | app | yes | production mode; serves the built client |
| `MONGODB_URI` | app | yes | database |
| `JWT_SECRET` | app | yes | session signing (32+ random characters) |
| `CLIENT_ORIGIN` | app | yes | public URL, for CORS |
| `STORAGE_DRIVER=gridfs` | app | when the disk is not persistent | private storage of uploaded scans |
| `TRANSCRIPTION_ENGINE=htr` | app | default | our model reads the handwriting |
| `HTR_SERVICE_URL`, `HTR_SERVICE_TOKEN` | app + htr | yes | worker → htr-service |
| `GEMINI_API_KEY` | app | optional | rubric grading of transcribed text; without it, answers go to manual marking |
| `GRADING_CONCURRENCY` | app | default `6` | grading calls per paper sent together (still under `AI_REQUESTS_PER_MINUTE`); `1` = one after another |
| `HTR_MODEL` | htr | default `/srv/models/current` | deployed (main) model folder |
| `HTR_FAST_MODEL` | htr | default `/srv/models/small` | first-pass model of the cascade; `none` = single model |
| `HTR_CASCADE_THRESHOLD` | htr | default `0.8` | lines whose first-pass calibrated confidence is below this are re-read by the main model |
| `HTR_DETECTOR_GPU` | htr | default `0` | `1` = text detector on a CUDA GPU (install `onnxruntime-gpu`); with `HTR_HALF=1 HTR_BATCH_SIZE=16 HTR_SEGMENT_WORKERS=4` this is the GPU-host setup |
| `HTR_ENHANCE` | htr | default `none` | experimental line-crop cleaning (E7). It made full pages worse, so leave it off; a mode needs its own `calibration-<mode>.json` |
| `HTR_ILLEGIBLE_BELOW` | app | default `0.15` | lines below this confidence reach the grader as `[illegible]` |
| `HTR_MIN_INK_COVERAGE` | app | default `0.85` | pages where less of the writing was placed in a read line are flagged for review |

## What is not deployed

- **The annotation workspace (Handwriting data)** is a local research tool. Contributors' line images live in `htr/data/` on the project machine and are never shipped in an image.
- **Training** runs on Colab and is not part of the deployment.

## Verified locally (2026-11-19, Docker 29.8)

- **Web app image** (`docker build -t gradewise-app .`, 663 MB): starts with `NODE_ENV=production`, `/api/health` responds, it serves the built client, and unauthenticated API calls get 401.
- **htr-service image** (`docker build -t gradewise-htr htr`): `/health` reports the deployed model and calibration. `/v1/transcribe` rejects requests without `X-HTR-Token` (401) and transcribes a real 2-page scan (62 lines).

## Verification checklist (after deploying)

1. `GET /api/health` returns `aiConfigured` as expected.
2. The dashboard's "Handwriting recogniser" card shows the service online and the model version.
3. Register a teacher, create an assessment, upload one test scan, and see it reach "needs review" with line boxes on the scan.
4. Confirm that unauthenticated requests to `/api/submissions/:id/files/0` return 401.
