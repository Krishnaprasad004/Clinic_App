"""
Clinic Leave Service — MCP tools (mounted at /mcp on the same FastAPI app).

Exposes leave management (doctors + front-desk/admin staff) so Claude Code,
the clinic dashboard, or any MCP-compatible agent can apply/list/cancel leave
and check same-day availability without knowing the REST shape underneath.
"""

import os

import httpx
from mcp.server.fastmcp import FastMCP

# Embedded in the same process as main.py — always call ourselves on localhost.
LEAVE_API = os.getenv("LEAVE_API_URL", "http://localhost:8000") if __name__ == "__main__" else "http://localhost:8000"

mcp = FastMCP("clinic-leave-service")


@mcp.tool()
async def apply_leave(
    person_type: str,
    person_id: str,
    leave_date: str,
    reason: str = "",
) -> dict:
    """
    Record a day of leave for a doctor or staff member.

    person_type: "doctor" or "staff"
    person_id: the doctor's id (doctors table) or the staff member's profile id
    leave_date: ISO date, e.g. "2026-07-10"
    """
    payload = {
        "person_type": person_type,
        "person_id": person_id,
        "leave_date": leave_date,
        "reason": reason or None,
    }
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post(f"{LEAVE_API}/leave/apply", json=payload)
        r.raise_for_status()
        return r.json()


@mcp.tool()
async def list_leaves(
    person_type: str,
    person_id: str = "",
    date_from: str = "",
    date_to: str = "",
) -> dict:
    """
    List leave records for doctors or staff, optionally filtered by person
    and date range (ISO dates).
    """
    params = {"person_type": person_type}
    if person_id:
        params["person_id"] = person_id
    if date_from:
        params["date_from"] = date_from
    if date_to:
        params["date_to"] = date_to
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.get(f"{LEAVE_API}/leave", params=params)
        r.raise_for_status()
        return r.json()


@mcp.tool()
async def cancel_leave(leave_id: str, person_type: str) -> dict:
    """Cancel a previously recorded leave day by its record id."""
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.delete(f"{LEAVE_API}/leave/{leave_id}", params={"person_type": person_type})
        r.raise_for_status()
        return r.json()


@mcp.tool()
async def check_availability(person_type: str, person_id: str, on_date: str) -> dict:
    """Check whether a doctor or staff member is available (not on leave) on a given ISO date."""
    params = {"person_type": person_type, "person_id": person_id, "on_date": on_date}
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.get(f"{LEAVE_API}/leave/availability", params=params)
        r.raise_for_status()
        return r.json()
