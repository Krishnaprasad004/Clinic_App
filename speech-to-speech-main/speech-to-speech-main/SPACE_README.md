---
title: Clinic Speech-to-Speech
emoji: 🎙️
colorFrom: indigo
colorTo: blue
sdk: docker
app_port: 7860
pinned: false
---

# Clinic speech-to-speech (Hugging Face Space)

CPU-only build of this repo's realtime voice pipeline (Parakeet STT + OpenAI
LLM + Kokoro TTS), for the clinic-dashboard app's browser voice widget.
Deploys via `Dockerfile.space` — **not** the root `Dockerfile`, which is
CUDA-based and paired with `docker-compose.yml`'s multi-container GPU setup.

## ⚠️ Read this before deploying: sleep-on-inactivity

**Free-tier HF Spaces sleep after a period of inactivity.** This pipeline
holds a persistent WebSocket open for the duration of a call — if the Space
goes to sleep between calls, the next caller's connection either fails
outright or pays a multi-minute cold-start penalty while the container
restarts and re-downloads/reloads Parakeet, Kokoro, and Silero VAD.

This is a real mismatch for "AI receptionist that should always answer
immediately." Two options:

1. **Upgrade to an always-on / persistent Space tier** (paid) — the container
   never sleeps, calls connect instantly. Recommended for anything beyond
   testing.
2. **Accept cold-start latency** — fine for demos/testing, not for a real
   phone line. The clinic-dashboard app's client would also need reconnect
   handling for a Space that's mid-wake-up, which isn't built yet.

There is no in-repo evidence either way of exactly how HF's Spaces proxy
handles long-lived raw WebSocket connections through a custom Docker app
(this hasn't been tested against a live Space) — treat the first real
deployment as a validation step, not a known-working path.

## Deploy steps

You need a Hugging Face account and the `huggingface-cli` tool
(`pip install huggingface_hub`).

```bash
huggingface-cli login

# Create the Space (choose your own name/visibility)
huggingface-cli repo create clinic-speech-to-speech --type space --space_sdk docker

git remote add space https://huggingface.co/spaces/<your-username>/clinic-speech-to-speech

# HF Spaces read Dockerfile + README.md from the repo root — rename on push,
# not in this working copy (keeps the project's real README.md intact here).
cp Dockerfile.space Dockerfile
cp SPACE_README.md README.md
git add Dockerfile README.md
git commit -m "Space deploy: CPU Dockerfile + Space config"
git push space main
```

## Secrets

Set these in the Space's **Settings → Repository secrets** (never commit
them):

| Secret | Value |
|---|---|
| `OPENAI_API_KEY` | Same key used for the local server's LLM backend |
| `SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_KEY` | Supabase **service_role** key — required for booking writes, same requirement as local (RLS blocks anon-key inserts on `patients`/`appointments`; see the `patients_insert_*`/`appointments_insert_*` policies in `supabase/schema.sql`) |

## After deploying

Point the clinic-dashboard app's `VITE_S2S_WS_URL` at the Space's `wss://`
endpoint instead of `ws://127.0.0.1:8765/v1/realtime` — the exact URL is
shown on the Space's page once it's running (`Embed this Space` → copy the
direct URL, swap the scheme to `wss://` and append `/v1/realtime`).
