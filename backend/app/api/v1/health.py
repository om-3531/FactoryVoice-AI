from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(tags=["system"])


class HealthResponse(BaseModel):
    status: Literal["ok"]
    service: Literal["factoryvoice-api"]
    environment: Literal["local"]


@router.get("/health", response_model=HealthResponse, summary="Return service health")
async def get_health() -> HealthResponse:
    """Return local process health only; it does not check external systems."""
    return HealthResponse(status="ok", service="factoryvoice-api", environment="local")
