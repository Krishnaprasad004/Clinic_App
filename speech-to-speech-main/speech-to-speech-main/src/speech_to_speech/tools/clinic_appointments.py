"""Clinic appointment tools for the speech-to-speech realtime LLM.

Mirrors the booking logic in the clinic-dashboard Nuxt server routes so voice
bookings land in the same Supabase tables the dashboard reads from:

- check_availability  -> frontend/server/api/check-availability.post.ts
- book_appointment     -> frontend/server/api/book-appointment.post.ts

Tool execution in this repo's Realtime protocol is a *client* responsibility:
the server only emits ``response.function_call_arguments.done``; whatever
client is connected must call ``dispatch_tool_call`` and send the result back
as a ``function_call_output`` item. See scripts/clinic_voice_client.py.
"""

from __future__ import annotations

import os
from typing import Any, Optional

from supabase import Client, create_client

# 09:00 through 16:30 in 30-minute increments, same grid as check-availability.post.ts.
_SLOT_HOURS = [(9 + i // 2, (i % 2) * 30) for i in range(16)]


def _client() -> Client:
    url = os.environ.get("SUPABASE_URL", "")
    key = os.environ.get("SUPABASE_KEY", "")
    if not url or not key:
        raise RuntimeError("SUPABASE_URL and SUPABASE_KEY environment variables must be set")
    return create_client(url, key)


def _resolve_doctors(db: Client, doctor: Optional[str]) -> list[dict[str, Any]]:
    """Look up doctors by name (case-insensitive substring match). No filter -> all doctors."""
    query = db.table("doctors").select("id, name, specialty").order("name")
    if doctor:
        query = query.ilike("name", f"%{doctor}%")
    result = query.execute()
    return result.data or []


# ---------------------------------------------------------------------------
# Tool schemas (sent to the LLM via session.update -> session.tools)
# ---------------------------------------------------------------------------

CHECK_AVAILABILITY_SCHEMA: dict[str, Any] = {
    "type": "function",
    "name": "check_availability",
    "description": (
        "Look up open appointment slots for a given day, optionally for one named doctor. "
        "Returns up to 8 open slots with doctor name and a human-readable time. "
        "Call this before book_appointment to confirm a slot is actually open."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "date": {
                "type": "string",
                "description": "Date to check, as YYYY-MM-DD.",
            },
            "doctor": {
                "type": "string",
                "description": "Doctor's name to filter by. Omit to check every doctor.",
            },
        },
        "required": ["date"],
    },
}

BOOK_APPOINTMENT_SCHEMA: dict[str, Any] = {
    "type": "function",
    "name": "book_appointment",
    "description": (
        "Book a confirmed appointment for the caller. Never ask the caller to read out their "
        "phone number -- it is attached automatically from the call itself, not something you collect."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "patient_name": {"type": "string", "description": "Caller's full name."},
            "dob": {
                "type": "string",
                "description": (
                    "Caller's date of birth, YYYY-MM-DD, used only to help confirm identity "
                    "verbally. It is not stored."
                ),
            },
            "date": {"type": "string", "description": "Appointment date, YYYY-MM-DD."},
            "time": {"type": "string", "description": "Appointment time, 24-hour HH:MM, e.g. '14:30'."},
            "doctor": {"type": "string", "description": "Name of the doctor to book with."},
            "reason": {"type": "string", "description": "Reason for the visit."},
        },
        "required": ["patient_name", "date", "time", "doctor"],
    },
}

TOOL_SCHEMAS: list[dict[str, Any]] = [CHECK_AVAILABILITY_SCHEMA, BOOK_APPOINTMENT_SCHEMA]


# ---------------------------------------------------------------------------
# Tool 1: check_availability
# ---------------------------------------------------------------------------


def check_availability(date: str, doctor: Optional[str] = None) -> dict[str, Any]:
    """Mirrors check-availability.post.ts: same slot grid, same booked-slot exclusion."""
    db = _client()
    doctors = _resolve_doctors(db, doctor)
    if not doctors:
        return {"available_slots": []}

    doctor_ids = [d["id"] for d in doctors]
    booked_result = (
        db.table("appointments")
        .select("doctor_id, scheduled_at")
        .gte("scheduled_at", f"{date}T00:00:00")
        .lte("scheduled_at", f"{date}T23:59:59")
        .in_("doctor_id", doctor_ids)
        .execute()
    )
    booked_set = {f"{row['doctor_id']}|{row['scheduled_at'][:16]}" for row in (booked_result.data or [])}

    slots: list[dict[str, Any]] = []
    for d in doctors:
        for h, m in _SLOT_HOURS:
            key = f"{d['id']}|{date}T{h:02d}:{m:02d}"
            if key in booked_set:
                continue
            hour_12 = h - 12 if h > 12 else h
            slots.append(
                {
                    "doctor_id": d["id"],
                    "doctor_name": d["name"],
                    "display_time": f"{hour_12}:{m:02d} {'PM' if h >= 12 else 'AM'}",
                    # Assumes both this service and the dashboard run in the same
                    # timezone (UTC in production). If they diverge, slots computed
                    # here and slots booked via the dashboard will disagree.
                    "scheduled_at": f"{date}T{h:02d}:{m:02d}:00Z",
                }
            )
            if len(slots) >= 8:
                return {"available_slots": slots}
    return {"available_slots": slots}


# ---------------------------------------------------------------------------
# Tool 2: book_appointment
# ---------------------------------------------------------------------------


def book_appointment(
    *,
    patient_name: str,
    date: str,
    time: str,
    doctor: str,
    caller_phone: str,
    reason: Optional[str] = None,
    dob: Optional[str] = None,
) -> dict[str, Any]:
    """Mirrors book-appointment.post.ts, including find-or-create-by-phone and the
    doctor_id+scheduled_at unique constraint that prevents double-booking.

    ``caller_phone`` must come from the call handler (Twilio caller ID), never
    from the LLM's tool arguments -- see dispatch_tool_call and the note in
    BOOK_APPOINTMENT_SCHEMA. ``dob`` is accepted for verbal identity confirmation
    only: the ``patients`` table has no date-of-birth column (only an integer
    ``age``), so it is intentionally not written anywhere.
    """
    if not caller_phone:
        return {
            "error": "missing_caller_phone",
            "message": "No caller phone number was supplied by the call handler.",
        }

    db = _client()

    doctors = _resolve_doctors(db, doctor)
    if not doctors:
        return {"error": "doctor_not_found", "message": f"No doctor matching '{doctor}'."}
    doctor_id = doctors[0]["id"]

    scheduled_at = f"{date}T{time}:00"

    # Find or create patient by phone (mirrors book-appointment.post.ts).
    # NOTE: maybe_single().execute() returns bare None (not a response object)
    # when zero rows match -- true for any new patient, not an edge case.
    existing = db.table("patients").select("id").eq("phone", caller_phone.strip()).maybe_single().execute()
    if existing and existing.data:
        patient_id = existing.data["id"]
    else:
        initials = "".join(w[0] for w in patient_name.strip().split()).upper()[:2]
        created = (
            db.table("patients")
            .insert(
                {
                    "full_name": patient_name.strip(),
                    "phone": caller_phone.strip(),
                    "initials": initials,
                    "tag": "Hair",
                }
            )
            .execute()
        )
        if not created.data:
            return {"error": "db_error", "message": "Failed to create patient record."}
        patient_id = created.data[0]["id"]

    # Insert appointment -- unique(doctor_id, scheduled_at) prevents double-booking.
    try:
        appt = (
            db.table("appointments")
            .insert(
                {
                    "patient_id": patient_id,
                    "doctor_id": doctor_id,
                    "scheduled_at": scheduled_at,
                    "service": reason or "Consultation",
                    "status": "Confirmed",
                    "reason": "Booked via AI call",
                }
            )
            .execute()
        )
    except Exception as exc:
        code = getattr(exc, "code", None)
        if code == "23505" or "duplicate key" in str(exc).lower():
            return {
                "error": "slot_taken",
                "message": "That slot is already taken. Please call check_availability again to find the next open slot.",
            }
        return {"error": "db_error", "message": str(exc)}

    if not appt.data:
        return {"error": "db_error", "message": "Failed to create appointment."}

    appt_id = appt.data[0]["id"]
    return {
        "success": True,
        "appointment_id": appt_id,
        "message": f"Appointment confirmed for {patient_name} on {date} at {time}.",
    }


# ---------------------------------------------------------------------------
# Dispatch
# ---------------------------------------------------------------------------


def dispatch_tool_call(name: str, arguments: dict[str, Any], *, caller_phone: str) -> dict[str, Any]:
    """Execute a realtime tool call by name.

    ``caller_phone`` always comes from the call handler (Twilio caller ID),
    never from ``arguments`` -- book_appointment's schema deliberately has no
    phone_number property so the model never asks the caller to speak it.
    """
    if name == "check_availability":
        return check_availability(date=arguments["date"], doctor=arguments.get("doctor"))
    if name == "book_appointment":
        return book_appointment(
            patient_name=arguments["patient_name"],
            date=arguments["date"],
            time=arguments["time"],
            doctor=arguments["doctor"],
            reason=arguments.get("reason"),
            dob=arguments.get("dob"),
            caller_phone=caller_phone,
        )
    return {"error": "unknown_tool", "message": f"No such tool: {name}"}
