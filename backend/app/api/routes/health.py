from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import text

from app.api.deps import DbSession

router = APIRouter(tags=["health"])


class Health(BaseModel):
    status: Literal["ok"]
    database: Literal["ok"]


@router.get("/health")
def health(session: DbSession) -> Health:
    """Liveness check that also proves the database is reachable."""
    session.execute(text("SELECT 1"))
    return Health(status="ok", database="ok")
