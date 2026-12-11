"""Typed Phase 2 domain primitives; all factory data is synthetic."""
from datetime import datetime
from enum import StrEnum
from pydantic import BaseModel, Field

class Role(StrEnum):
    WORKER = 'worker'
    SUPERVISOR = 'supervisor'
    TECHNICIAN = 'technician'

class IncidentStatus(StrEnum):
    REPORTED = 'reported'
    UNDER_REVIEW = 'under_review'
    APPROVED = 'approved'
    ASSIGNED = 'assigned'
    IN_PROGRESS = 'in_progress'
    RESOLVED = 'resolved'
    CLOSED = 'closed'
    REJECTED = 'rejected'
    CANCELLED = 'cancelled'

class IncidentCreate(BaseModel):
    machine_id: str = Field(min_length=1, max_length=80)
    symptoms: str = Field(min_length=1, max_length=2000)
    original_report: str = Field(min_length=1, max_length=5000)
    language: str = Field(min_length=2, max_length=40)
    severity: int = Field(ge=1, le=5)

class Transition(BaseModel):
    status: IncidentStatus
    technician_id: str | None = None
    resolution: str | None = Field(default=None, max_length=5000)
    proposed_action: str | None = Field(default=None, max_length=2000)
    proposal_id: str | None = None
    proposal_version: int | None = Field(default=None, ge=1)

class ProposalCreate(BaseModel):
    action: str = Field(min_length=1, max_length=2000)
    machine_id: str | None = Field(default=None, min_length=1, max_length=80)

class IncidentConfirmation(BaseModel):
    session_id: str = Field(min_length=1, max_length=64)
    draft_id: str = Field(min_length=1, max_length=64)
    severity: int = Field(ge=1, le=5)

class User(BaseModel):
    id: str
    role: Role

class Machine(BaseModel):
    id: str
    name: str
    type: str
    location: str
    department_id: str
    status: str
    technician_id: str
    synthetic: bool = True

class Incident(IncidentCreate):
    id: str
    reporter_id: str
    status: IncidentStatus
    created_at: datetime
    updated_at: datetime
