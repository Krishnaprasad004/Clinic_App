from datetime import date
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..db import get_client

router = APIRouter(prefix="/leave", tags=["leave"])

PersonType = Literal["doctor", "staff"]

_TABLE = {"doctor": "doctor_leave", "staff": "staff_leave"}
_ID_COL = {"doctor": "doctor_id", "staff": "profile_id"}


def _table(person_type: PersonType) -> str:
    return _TABLE[person_type]


def _id_col(person_type: PersonType) -> str:
    return _ID_COL[person_type]


class ApplyLeaveRequest(BaseModel):
    person_type: PersonType
    person_id: UUID
    leave_date: date
    reason: str | None = None


@router.post("/apply")
def apply_leave(body: ApplyLeaveRequest):
    row = {
        _id_col(body.person_type): str(body.person_id),
        "leave_date": body.leave_date.isoformat(),
        "reason": body.reason,
    }
    resp = (
        get_client()
        .table(_table(body.person_type))
        .upsert(row, on_conflict=f"{_id_col(body.person_type)},leave_date")
        .execute()
    )
    if not resp.data:
        raise HTTPException(status_code=500, detail="Failed to record leave")
    return resp.data[0]


@router.get("")
def list_leaves(
    person_type: PersonType,
    person_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
):
    query = get_client().table(_table(person_type)).select("*")
    if person_id is not None:
        query = query.eq(_id_col(person_type), str(person_id))
    if date_from is not None:
        query = query.gte("leave_date", date_from.isoformat())
    if date_to is not None:
        query = query.lte("leave_date", date_to.isoformat())
    resp = query.order("leave_date").execute()
    return {"leaves": resp.data}


@router.delete("/{leave_id}")
def cancel_leave(leave_id: UUID, person_type: PersonType):
    resp = (
        get_client()
        .table(_table(person_type))
        .delete()
        .eq("id", str(leave_id))
        .execute()
    )
    if not resp.data:
        raise HTTPException(status_code=404, detail="Leave record not found")
    return {"ok": True, "id": str(leave_id)}


@router.get("/availability")
def check_availability(person_type: PersonType, person_id: UUID, on_date: date):
    resp = (
        get_client()
        .table(_table(person_type))
        .select("id")
        .eq(_id_col(person_type), str(person_id))
        .eq("leave_date", on_date.isoformat())
        .execute()
    )
    on_leave = bool(resp.data)
    return {
        "person_type": person_type,
        "person_id": str(person_id),
        "date": on_date.isoformat(),
        "available": not on_leave,
    }
