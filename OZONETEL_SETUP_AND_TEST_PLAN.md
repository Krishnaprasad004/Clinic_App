# Ozonetel (KooKoo) Voice-AI Clinic Receptionist — Setup and Test Plan

Status: integration built and tested working end-to-end in development. This document describes what exists today, how to configure it against a real Ozonetel account, and the test scenarios that have already been manually verified plus the one scenario that still needs verification.

Implementation: `frontend/src/routes/api/ozonetel-voice.ts` — a GET webhook on the TanStack Start (Nitro/Vite, Node.js) server implementing Ozonetel's KooKoo voice XML protocol.

---

## 1. Architecture Summary

End-to-end call flow:

- Caller dials the clinic's Ozonetel-provisioned phone number.
- Ozonetel's platform answers the call and issues an HTTP GET to our webhook, `/api/ozonetel-voice`, on each call event (`NewCall`, `Recognize`, `Hangup`), passing:
  - `event` — the event type
  - `sid` — the call/session id
  - `cid` — the caller's phone number
  - `called_number` — the clinic number that was dialed
  - `data` — the recognized speech text (present only on `Recognize` events)
- Our webhook runs a per-call state machine (keyed by `sid`) that drives the conversation:
  - Greeting → collect patient name (extracted from speech via OpenAI, model configurable, default `gpt-5.4-mini`) → ask which service (hair/skin) → ask preferred date.
  - Calls the existing `/api/check-availability` route internally, which reads real availability data from Supabase, and reads back up to 3 open slot options via TTS.
  - Caller picks a slot and confirms yes/no.
  - On confirmation, calls the existing `/api/book-appointment` route internally, which writes a real appointment row to Supabase.
  - Sends an SMS confirmation to the caller via Ozonetel's outbound SMS API.
  - Responds `<hangup/>` to end the call.
- At every step the handler replies with KooKoo XML instructing Ozonetel what to do next:
  - `<playtext lang="ta-IN">...</playtext><recognize type="ggl" lang="ta-IN" timeout="8" silence="3"/>` — speak a prompt and listen for the caller's next utterance.
  - `<dial timeout="30" moh="default">7094126393</dial>` — transfer the live call to the human front desk.
  - `<hangup/>` — end the call.
- Ozonetel converts our `<playtext>` XML into TTS audio played to the caller, and converts the caller's speech into the `data` query param on the next `Recognize` GET, closing the loop.

Notes on current scope:
- `called_number` is captured and logged on every request but is not yet used to route between multiple clinics — there is currently only one clinic in the database. This is a documented stub in the file's header comment, not a bug.
- Idempotency: each call session tracks a `bookedAppointmentId`. If Ozonetel replays a `Recognize` event for a confirmation that was already processed (e.g., a webhook retry), the handler detects the existing `bookedAppointmentId` and replays the "already confirmed" message instead of calling `/api/book-appointment` again. Verified in testing — see Test Plan, Scenario 5.
- Failure handling: any exception from the OpenAI call or from the internal `/api/check-availability` or `/api/book-appointment` calls is caught and routed to the human-transfer path (`<dial>` with an apology), never left silent or allowed to crash the handler. Verified in testing — see Test Plan, Scenario 4. This exact path was exercised for real during development when the OpenAI API key temporarily had no quota, and the call correctly failed over to the front desk.

---

## 2. DLT-Registered SMS Template

Outbound SMS in India is regulated under TRAI's DLT (Distributed Ledger Technology) framework. In practice this means:

- You cannot send arbitrary free-text SMS from a business/transactional sender ID. The exact content template must be pre-registered against your entity ID with the telecom operators (via your SMS/voice provider's DLT aggregator), and only the designated variable slots (commonly written as `{#var#}`) may change per message. The header (sender ID) is also registered.
- Sending text that does not byte-for-byte match a registered template (aside from the variable substitutions) will typically be rejected by the carrier, regardless of whether the API call to Ozonetel itself succeeds.

Proposed sample template for the appointment-confirmation SMS this integration sends (to be submitted for DLT registration exactly as agreed with the aggregator — wording below is a realistic draft, not a confirmed registered template):

```
Your appointment with {#var#} on {#var#} is confirmed. - {#var#}
```

Suggested variable mapping for this use case:
1. `{#var#}` → clinic/service name (e.g., "Hair Consultation")
2. `{#var#}` → confirmed date/time slot
3. `{#var#}` → clinic name / sender identity signed at the end

A patient-name variant may also be useful, e.g.:

```
Dear {#var#}, your appointment for {#var#} on {#var#} is confirmed. - {#var#}
```

How to register it (general process — varies by which DLT aggregator Ozonetel or your SMS provider actually uses, so treat this as a general outline, not a step-by-step guide):
- Ozonetel (or whichever SMS/voice provider is used for the outbound SMS) partners with a DLT aggregator, which is the entity that actually submits templates to the TRAI-mandated DLT platform.
- You (the clinic/business) typically need to already have, or create, an Entity ID registration with a DLT platform (this is a one-time business registration, separate from any single provider).
- Under that Entity ID, you register:
  - A **header** (the sender ID prefix shown to recipients, e.g., a 6-character alphanumeric code).
  - A **content template**, submitted as the exact text pattern with `{#var#}` placeholders, tagged with a content type (e.g., "Transactional" or "Service Implicit/Explicit" depending on consent basis).
- Once approved (this can take anywhere from same-day to a few business days depending on the aggregator and operator), you receive a template ID / content ID, which is typically what you associate with your sending account so that messages matching that template are allowed through.
- Ozonetel's support/onboarding team (or your specific SMS provider's dashboard) is the right place to confirm the exact portal, exact field names, and current turnaround time — this document intentionally does not name a specific portal URL or specific click-path, since that depends on which aggregator is behind Ozonetel's SMS product for this account.

Action item: before relying on the SMS confirmation step in production, confirm with Ozonetel support which DLT aggregator/portal applies to this account, and register the template(s) above (or the final agreed wording) before sending live traffic — unregistered content will likely be silently dropped or rejected by the carrier even if the Ozonetel API call returns success.

---

## 3. Ozonetel Dashboard Setup Instructions

Once a real Ozonetel account/sandbox is available, the following needs to be configured on Ozonetel's side:

1. **Inbound number → webhook binding**: In the Ozonetel dashboard, locate the provisioned inbound number for the clinic and set its call-flow/application webhook URL to:
   ```
   <public-url>/api/ozonetel-voice
   ```
   where `<public-url>` is the publicly reachable HTTPS base URL of this deployment.
2. **Public HTTPS reachability**: Ozonetel must be able to reach the webhook over the public internet. During local development this has the same requirement as this project's existing Twilio integration — an ngrok-style tunnel (or equivalent) exposing the local dev server, or a real hosted deployment. A `localhost` URL will not work.
3. **Outbound SMS credentials**: Obtain an `OZONETEL_API_KEY` and a registered `senderid` (`OZONETEL_SENDER_ID`) from the Ozonetel account for the outbound SMS API (`http://in1-cpaas.ozonetel.com/outbound/outbound_sms.php`). These are currently blank placeholders in this environment; until they are set, the SMS-sending step logs a warning and skips sending rather than failing the call (deliberate, verified behavior — see Section 4 and Test Plan).
4. **Speech recognition / TTS engine**: The webhook requests `type="ggl"` recognition and `lang="ta-IN"` for both `<playtext>` and `<recognize>`. Confirm with Ozonetel that the account/plan has Tamil speech recognition enabled for the `ggl` engine (see Section 5's flagged caveat on Tamil `<recognize>` support).
5. **Human fallback number**: Confirm the front-desk number that should receive `<dial>` transfers is reachable from the Ozonetel platform (currently configured as `7094126393` via `HUMAN_FALLBACK_NUMBER`).

---

## 4. Environment Variables

| Variable | Description |
|---|---|
| `OPENAI_API_KEY` | OpenAI API key used to extract patient name/intent from recognized speech text. Already configured elsewhere in this project. |
| `VITE_APP_URL` | Public base URL of this app, used when the webhook needs to call its own internal API routes. Already configured elsewhere in this project. |
| `VAPI_WEBHOOK_SECRET` | Existing webhook secret used elsewhere in this project. Already configured. |
| `VITE_SUPABASE_URL` | Supabase project URL used for availability/booking lookups. Already configured elsewhere in this project. |
| `SUPABASE_SERVICE_KEY` | Supabase service-role key used server-side for booking writes. Already configured elsewhere in this project. |
| `OZONETEL_LLM_MODEL` | OpenAI model used for name/intent extraction in the call flow. New for this feature. Default: `gpt-5.4-mini`. |
| `HUMAN_FALLBACK_NUMBER` | Front-desk phone number the `<dial>` transfer targets on human fallback. New for this feature. Default: `7094126393`. |
| `OZONETEL_API_KEY` | API key for Ozonetel's outbound SMS API. New for this feature. Currently a blank placeholder — SMS sending is skipped (with a logged warning) when unset, by design. |
| `OZONETEL_SENDER_ID` | Registered sender ID (`senderid`) used on outbound SMS. New for this feature. Currently a blank placeholder, same skip-with-warning behavior as above. |

---

## 5. Test Plan

Scenarios 1–5 below have already been manually run against the implementation and confirmed working during development. They are written here as a checklist so they can be re-run (e.g., after a deploy or dependency bump) to confirm nothing regressed. Scenario 6 is new/unverified.

Replace `<host>` with the local dev server or deployed base URL, and `<sid>` with any unique call id string per test call (Ozonetel would normally generate this).

### Scenario 1 — Successful booking end-to-end
Checklist:
- [ ] `NewCall` produces a greeting + recognize prompt (not a hangup or error).
- [ ] Providing a name is correctly extracted and the flow asks for the service (hair/skin).
- [ ] Providing a service and a date triggers a real `/api/check-availability` call and reads back up to 3 slot options.
- [ ] Selecting a slot and confirming "yes" triggers a real `/api/book-appointment` call.
- [ ] A row appears in Supabase for the new appointment.
- [ ] An SMS confirmation attempt is made (or skipped with a logged warning if `OZONETEL_API_KEY`/`OZONETEL_SENDER_ID` are unset).
- [ ] Call ends with `<hangup/>`.

Example calls:
```bash
curl "http://<host>/api/ozonetel-voice?event=NewCall&sid=<sid>&cid=919999999999&called_number=91XXXXXXXXXX"

curl "http://<host>/api/ozonetel-voice?event=Recognize&sid=<sid>&cid=919999999999&called_number=91XXXXXXXXXX&data=my%20name%20is%20Priya"

curl "http://<host>/api/ozonetel-voice?event=Recognize&sid=<sid>&cid=919999999999&called_number=91XXXXXXXXXX&data=hair%20service"

curl "http://<host>/api/ozonetel-voice?event=Recognize&sid=<sid>&cid=919999999999&called_number=91XXXXXXXXXX&data=tomorrow"

curl "http://<host>/api/ozonetel-voice?event=Recognize&sid=<sid>&cid=919999999999&called_number=91XXXXXXXXXX&data=the%20first%20one"

curl "http://<host>/api/ozonetel-voice?event=Recognize&sid=<sid>&cid=919999999999&called_number=91XXXXXXXXXX&data=yes"
```

### Scenario 2 — Slot conflict / already-taken retry
Checklist:
- [ ] After a slot is booked (e.g., via Scenario 1 or directly in Supabase), request the same date/slot again in a new call session.
- [ ] `/api/check-availability` correctly excludes the taken slot and offers alternative options instead of the stale one.
- [ ] If the caller somehow still confirms a slot that just became unavailable, `/api/book-appointment` rejects it and the flow re-prompts with fresh availability rather than silently double-booking or crashing.

Example call (repeat the date-request step from Scenario 1 for a date/slot known to be already booked):
```bash
curl "http://<host>/api/ozonetel-voice?event=Recognize&sid=<sid2>&cid=919999999999&called_number=91XXXXXXXXXX&data=tomorrow"
```

### Scenario 3 — Human fallback via keyword
Checklist:
- [ ] Saying an English trigger word (e.g., "human", "agent", "representative", "emergency", "urgent") at any point in the conversation immediately routes to `<dial>` rather than continuing the state machine.
- [ ] The `<dial>` target matches `HUMAN_FALLBACK_NUMBER` (default `7094126393`).

Example call:
```bash
curl "http://<host>/api/ozonetel-voice?event=Recognize&sid=<sid3>&cid=919999999999&called_number=91XXXXXXXXXX&data=I%20need%20to%20talk%20to%20a%20human"
```

### Scenario 4 — Human fallback via API/LLM failure
Checklist:
- [ ] Simulate an OpenAI failure (e.g., temporarily use an invalid/quota-exhausted `OPENAI_API_KEY`) or an internal API failure (e.g., point at an unreachable Supabase/API URL).
- [ ] Confirm the handler catches the exception and responds with a `<dial>` transfer plus an apology prompt — not a hang, not a raw 500, not a silent `<hangup/>`.
- [ ] This exact condition (OpenAI key temporarily out of quota) was hit for real during development and correctly failed over to the front desk.

Example call (with a deliberately broken `OPENAI_API_KEY` set in the environment):
```bash
curl "http://<host>/api/ozonetel-voice?event=Recognize&sid=<sid4>&cid=919999999999&called_number=91XXXXXXXXXX&data=my%20name%20is%20Rahul"
```

### Scenario 5 — Idempotent replay does not double-book
Checklist:
- [ ] After a booking is confirmed for a given `sid` (i.e., `bookedAppointmentId` is set for that session), replay the same confirming `Recognize` event (same `sid`, same `data=yes`).
- [ ] Confirm `/api/book-appointment` is NOT called a second time.
- [ ] Confirm exactly one appointment row exists in Supabase for that session.
- [ ] Confirm the response is the "already confirmed" message rather than a fresh booking attempt or an error.

Example calls (send the confirm step twice with the same `sid`):
```bash
curl "http://<host>/api/ozonetel-voice?event=Recognize&sid=<sid5>&cid=919999999999&called_number=91XXXXXXXXXX&data=yes"

curl "http://<host>/api/ozonetel-voice?event=Recognize&sid=<sid5>&cid=919999999999&called_number=91XXXXXXXXXX&data=yes"
```

### Scenario 6 — Tamil-language call (NOT YET VERIFIED)
This scenario has not been run against a real Ozonetel sandbox and is flagged as an open item, not a confirmed pass.

Background: `ta-IN` is configured for both `<playtext>` (TTS) and `<recognize>` (STT). Ozonetel's own documentation confirms Tamil support on the TTS/say-as side. Tamil support specifically for the `<recognize>` speech-input tag was not found documented and needs to be verified with a real test call once sandbox credentials exist.

Checklist (to run once real Ozonetel sandbox access is available):
- [ ] Place (or simulate) a call and confirm the `<playtext lang="ta-IN">` prompts are actually spoken in Tamil by Ozonetel's TTS engine.
- [ ] Speak a response in Tamil and confirm the `data` param on the subsequent `Recognize` GET contains a correctly transcribed Tamil string (not empty, not mis-recognized as a different language, not silently falling back to English recognition).
- [ ] If Tamil `<recognize>` is not actually supported by the account/engine (`type="ggl"`), confirm with Ozonetel support what engine/type value is required for Tamil STT, and update the `<recognize>` tag accordingly.
- [ ] Re-run Scenarios 1–5 in Tamil once STT is confirmed working, to make sure the name/service/date extraction logic (via OpenAI) still performs acceptably on Tamil transcripts.

Example call (illustrative only — depends on what a real Tamil transcript from Ozonetel's STT looks like):
```bash
curl "http://<host>/api/ozonetel-voice?event=Recognize&sid=<sid6>&cid=919999999999&called_number=91XXXXXXXXXX&data=%E0%AE%A8%E0%AE%BE%E0%AE%A9%E0%AF%8D%20%E0%AE%AA%E0%AF%8D%E0%AE%B0%E0%AE%BF%E0%AE%AF%E0%AE%BE"
```
