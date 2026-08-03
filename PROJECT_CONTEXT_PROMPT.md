# Clinic Voice AI Receptionist — Full Project Context

Paste everything below into a fresh Claude chat to bring it fully up to speed on this project's architecture, what's been built, what's broken, and what's left. Replace anything in `<angle brackets>` before pasting if asked to reference live values (never paste real secrets into a chat — reference env var names only).

---

## What this project is

A clinic booking system with an AI voice receptionist ("Vera"). Two originally-separate repos got wired together:

1. **`Clinic-Application-main/Downloads/clinic-dashboard/clinic-dashboard/`** — the clinic's web dashboard (React + TanStack Start + Vite), backed by Supabase (Postgres). Staff manage doctors/patients/appointments here; it also has a "Receptionist" page with a live voice-call widget.
2. **`speech-to-speech-main/speech-to-speech-main/`** — an open-source, self-hostable voice pipeline (VAD → STT → LLM → TTS) exposing an OpenAI-Realtime-protocol-compatible WebSocket server. Runs entirely locally/CPU in this setup.

We connected them so the AI receptionist can run on our own infrastructure instead of (or alongside) the third-party Vapi service the dashboard originally used.

---

## Architecture, end to end

```
Browser tab (Receptionist page)          Real phone call
        │                                        │
        │ WebSocket (raw, native)                │ PSTN
        ▼                                        ▼
frontend/src/lib/realtimeVoiceClient.ts   Twilio (Media Streams)
        │                                        │
        │                                        │ WS (mu-law 8kHz)
        │                                        ▼
        │                          scripts/twilio_media_stream_adapter.py
        │                          (FastAPI: /twilio/voice webhook +
        │                           /twilio/media-stream WS; converts
        │                           mu-law 8kHz <-> PCM16 16kHz via audioop)
        │                                        │
        └──────────────┬─────────────────────────┘
                        ▼
        ws://127.0.0.1:8765/v1/realtime
        (speech_to_speech.s2s_pipeline — VAD/STT/LLM/TTS server)
                        │
                        │ tool calls (check_availability, book_appointment)
                        ▼
        Same-origin relay: frontend's /api/s2s-tool-call
        OR direct Python dispatch (Twilio path)
                        │
                        ▼
                    Supabase (Postgres)
        tables: doctors, patients, appointments, profiles
        (call_logs, patient_tokens tables are MISSING — see Known Gaps)
```

**Key architectural fact**: this repo's Realtime WebSocket server does NOT execute tool calls itself. It only emits `response.function_call_arguments.done` events. Whatever client is connected (browser JS, or the Twilio adapter) must execute the tool and send the result back as a `function_call_output` item. This is documented in `speech-to-speech-main/speech-to-speech-main/src/speech_to_speech/api/openai_realtime/README.md` under "Tool Calling Design."

---

## Section 1: clinic-dashboard frontend

- Stack: React + `@tanstack/react-router` + `@tanstack/react-start` (Nitro-based server layer) + Vite. Dev server: `npm run dev` (port 3000).
- API routes live at `frontend/src/routes/api/*.ts` (migrated from an old, broken `server/api/*.post.ts` convention that was silently 404ing — this was a real pre-existing bug we found and fixed). Each uses `createFileRoute('/api/<name>')({ server: { handlers: { POST: async ({ request }) => ... } } })`.
  - `check-availability.ts` — queries `doctors` + `appointments` tables, returns open slots for a date/doctor.
  - `book-appointment.ts` — find-or-create patient by phone, inserts into `appointments` (unique constraint on `doctor_id + scheduled_at` prevents double-booking).
  - `vapi-webhook.ts` — Vapi's end-of-call webhook, upserts into `call_logs` (table doesn't exist yet, see gaps).
  - `send-appointment-sms.ts`, `sarvam-voice.ts` — SMS/voice notification helpers.
  - `s2s-tool-call.ts` — relay endpoint our own local speech-to-speech browser client calls (`{name, arguments}` → dispatches to check-availability/book-appointment internally, attaching the real `x-vapi-secret` server-side so the browser never sees it).
  - `log-s2s-call.ts` — logs a completed local browser call to `call_logs` (also blocked by the missing table).
- Supabase schema: `supabase/schema.sql` (core tables + RLS policies), plus incremental `phase10`–`phase13` SQL files for `call_logs`, `patient_tokens`, SMS triggers, tracking RPCs — **only `schema.sql`'s tables actually exist in the live project**; the phase files were never run there.
- `src/routes/dashboard/receptionist.tsx` — the AI Receptionist page. Has a "Live call — Vera AI" widget that either uses:
  - `@vapi-ai/web` SDK (if `VITE_VAPI_PUBLIC_KEY`/`VITE_VAPI_ASSISTANT_ID` are set), or
  - **our own local realtime client** (if `VITE_S2S_WS_URL` is set — takes priority), or
  - a scripted demo (neither configured).
- `src/lib/realtimeVoiceClient.ts` + `pcmCodec.ts` + `realtimeAudioPlayer.ts` + `public/audio-worklets/pcm-capture-worklet.js` — the browser-side realtime WS client: captures mic via `AudioWorkletNode` at 16kHz PCM16, streams to the local speech-to-speech server, plays back streamed TTS audio with barge-in support (stops playback instantly when the caller starts talking).
- `src/lib/s2sTools.ts` — tool JSON schemas for the browser session (mirrors the *existing* Vapi tool convention: `doctor_id` + `scheduled_at` passed directly, since `check_availability`'s results already include `doctor_id`; avoids ambiguous doctor-name matching).
- Important fixed bug: `session.update`'s audio format must be `{}` (empty, implying the 16kHz pipeline default) — sending `{format:'pcm16', sample_rate:16000}` fails server-side Pydantic validation and causes a WS close code 1008. The valid explicit shape is only `{type:'audio/pcm', rate:24000}`; 16kHz must be implicit.

### Env vars (frontend `.env`)
`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_KEY` (server-only), `VITE_VAPI_*` (optional, Vapi), `VAPI_WEBHOOK_SECRET` (shared secret for tool-call endpoints), `VITE_S2S_WS_URL` (points at the local speech-to-speech server, e.g. `ws://127.0.0.1:8765/v1/realtime`), `SARVAM_API_KEY`, `FAST2SMS_API_KEY` (optional integrations).

---

## Section 2: speech-to-speech pipeline

- Run: `python -m speech_to_speech.s2s_pipeline --tts kokoro --device cpu --thresh 0.7 --min_speech_ms 450 --enable_live_transcription False --unanswered_reopen_ms 2000` (flags tuned from real latency debugging — see Known Gaps/lessons below).
- Components, all CPU in this setup: Silero VAD → Parakeet TDT (STT, `nvidia/parakeet-tdt-0.6b-v3`, HF Hub) → OpenAI `gpt-5.4-mini` via Responses API (LLM) → Kokoro-82M (TTS, `hexgrad/Kokoro-82M`, HF Hub).
- Exposes `ws://0.0.0.0:8765/v1/realtime`, an OpenAI-Realtime-protocol-compatible WebSocket. No auth, no CORS enforcement on this socket (anyone reaching the port can connect) — fine for local testing, would need a reverse proxy/auth layer for real production exposure.
- `src/speech_to_speech/tools/clinic_appointments.py` — the actual tool implementations: `check_availability(date, doctor=None)` and `book_appointment(patient_name, date, time, doctor, caller_phone, reason=None, dob=None)`, mirroring the frontend's Supabase logic exactly (same find-or-create-patient-by-phone, same unique-constraint handling). `dob` is accepted for verbal identity confirmation only — **not stored** (the `patients` table has no dob column, only integer `age`).
- `scripts/clinic_voice_client.py` — reference Python client (mic/speaker via `sounddevice`) demonstrating the full client-side tool-dispatch loop: session.update with tools → receive `response.function_call_arguments.done` → execute tool → send `function_call_output` + `response.create`. This is the pattern both the browser client and the Twilio adapter mirror.

### Known-fixed latency bug (important lesson)
`--enable_live_transcription` defaults to `True` and causes Parakeet to re-transcribe the *entire growing audio buffer* every time VAD "reopens" a soft-ended turn (for live partial captions). Combined with `unanswered_reopen_ms` (default 7000ms — keeps reopening an unanswered turn), this created a runaway feedback loop: STT time grew from under 1s to over **475 seconds** in one observed case, because slower STT meant the turn never got "answered" in time, so it kept reopening and reprocessing more and more audio. Fix: `--enable_live_transcription False` (our clients don't use partial-transcript events anyway) plus a tighter `--unanswered_reopen_ms 2000`.

---

## Section 3: Twilio Media Streams adapter (real phone calls)

- `scripts/twilio_media_stream_adapter.py` — standalone FastAPI service (run separately, e.g. port 8766: `uvicorn scripts.twilio_media_stream_adapter:app --host 0.0.0.0 --port 8766`).
- `POST /twilio/voice` — Twilio's voice webhook. Validates `X-Twilio-Signature` using `TWILIO_AUTH_TOKEN` (via `twilio.request_validator.RequestValidator`). Extracts the caller's real number from the signed `From` form field (the authoritative source — not re-derived from the stream later). Returns TwiML `<Connect><Stream>` pointing at the WS endpoint, passing `callerPhone` and `callSid` through as `<Parameter>`s. Also records the validated `callSid` in a short-lived in-memory allowlist.
- `WS /twilio/media-stream` — Twilio's bidirectional Media Stream. On `start` event, checks the `callSid` against that allowlist (closes with 1008 if it's not there — guards against someone connecting to the WS without ever going through the validated webhook, since Twilio doesn't sign individual WS messages). Then opens its own connection to the speech-to-speech server (same `session.update` pattern as `clinic_voice_client.py`) and bridges audio both directions via the stdlib `audioop` module: Twilio's mu-law 8kHz ↔ the pipeline's PCM16 16kHz. Forwards `input_audio_buffer.speech_started` as a Twilio `clear` event for barge-in. Dispatches tool calls via the same `dispatch_tool_call`, with `caller_phone` fixed to the value extracted from the webhook — the LLM's tool schema for `book_appointment` has no phone-number field at all, so it's structurally impossible for the model to ask the caller to read out digits.
- `scripts/twilio_outbound_call.py` — test helper using the Twilio Python SDK's REST API to have Twilio *call you* (workaround for testing without ISD dialing capability to a US Twilio number). Note: on an outbound call, Twilio's webhook `From` field is the *Twilio number*, not the real callee — so caller-ID-based patient lookup will be wrong for calls placed this way. This only matters for outbound-call testing; real inbound calls get the correct caller ID.
- Public reachability: Twilio can't reach `localhost`. Requires a public tunnel (we used `ngrok http 8766`) and `PUBLIC_BASE_URL` set to that tunnel's URL so the generated TwiML's Stream URL is correct. Free-tier ngrok URLs change every time the tunnel restarts.

### Env vars
`TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` (for the outbound-call test script), `PUBLIC_BASE_URL` (the ngrok/public URL), `S2S_HOST`/`S2S_PORT` (default `127.0.0.1:8765`), plus the pipeline's own `OPENAI_API_KEY`, `SUPABASE_URL`, `SUPABASE_KEY` (service_role — needed because RLS blocks anon-key inserts into `patients`/`appointments`; only staff-authenticated or service_role writes are allowed per `schema.sql`'s policies).

---

## Known gaps / unfinished business

1. **`call_logs` and `patient_tokens` tables don't exist** in the live Supabase project — `supabase/phase10-call-logs.sql` and `phase11-patient-tokens.sql` were apparently never run there. This silently breaks: the dashboard's "Recent calls" panel, Vapi's own end-of-call webhook logging, and our new `log-s2s-call` endpoint (which now correctly reports the error instead of lying about success, but the underlying gap remains). Needs those SQL files run in the Supabase SQL editor.
2. **Single pipeline slot** (`--num_pipelines` defaults to 1) — the server can only handle one call at a time. A second connection attempt while one is active gets rejected with a clear `session_limit_reached` error (this used to show a confusing generic message due to a client-side bug that's now fixed).
3. **CPU-only inference** — no GPU on this machine. Expect 1-3s per-turn latency even after the live-transcription fix; first-turn-after-connect can spike higher due to model/cache warmup contention, especially with several services (frontend, adapter, ngrok, pipeline) all running on the same CPU simultaneously.
4. **HF Space deployment** — a `Dockerfile.space` was prepared (CPU-only, proper `EXPOSE`/`CMD`, non-root) for deploying the speech-to-speech server to a Hugging Face Space, but never actually deployed (needs the user's HF account). Also flagged: free-tier Spaces sleep after inactivity, which would kill a persistent voice WebSocket — a real architectural mismatch for this use case if pursued.
5. **Outbound-call caller-ID quirk** — see Twilio section above; only affects the outbound-call test workflow, not real inbound calls.

---

## What to do with this context

Given all of the above, [insert your actual question/request here — e.g. "explain how X works," "help me debug Y," "add feature Z"].
