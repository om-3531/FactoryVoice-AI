"""Deterministic contract tests; no test contacts Gemini or ADK."""
import asyncio

import pytest
from fastapi import HTTPException

from app.agent import AgentEngine, ChatRequest, SourceType, ToolStatus
from app.domain import Role, User
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase


@pytest.fixture
def service(tmp_path):
    database = SQLiteDatabase(tmp_path / "demo.db")
    seed(database)
    return Service(database)


async def valid_model(_user, _session_id, _report):
    return '{"reported_symptoms": ["vibration", "overheating"]}'


def test_valid_structured_response(service):
    response = asyncio.run(AgentEngine(service, valid_model).chat(
        User(id="demo-worker", role=Role.WORKER),
        ChatRequest(message="Machine m1 has vibration and overheating"),
    ))
    assert response.machine_id == "m1"
    assert response.reported_symptoms == ["vibration", "overheating"]
    assert response.machine_memory is not None
    assert response.clarification_required is False
    assert response.approval_required is True
    assert response.proposed_action is not None
    assert all(reference.source_id != "invented" for reference in response.source_references)


def test_missing_optional_model_fields_are_safe(service):
    async def no_optional_fields(*_args):
        return "{}"

    response = asyncio.run(AgentEngine(service, no_optional_fields).chat(
        User(id="demo-worker", role=Role.WORKER), ChatRequest(message="m1 has vibration")
    ))
    assert response.reported_symptoms == []
    assert response.machine_memory is not None


def test_malformed_model_output_is_ignored(service):
    async def malformed(*_args):
        return "this is not JSON"

    response = asyncio.run(AgentEngine(service, malformed).chat(
        User(id="demo-worker", role=Role.WORKER), ChatRequest(message="m1 has vibration")
    ))
    extraction = response.tool_execution_summary[-1]
    assert extraction.status == ToolStatus.INVALID_OUTPUT
    assert response.machine_id == "m1"


def test_unknown_machine_requires_clarification_without_provider(service):
    response = asyncio.run(AgentEngine(service).chat(
        User(id="demo-worker", role=Role.WORKER), ChatRequest(message="m999 is making noise")
    ))
    assert response.clarification_required is True
    assert response.machine_id is None
    assert response.source_references == []


def test_fabricated_model_reference_is_not_exposed(service):
    async def fabricated(*_args):
        return '{"machine_id":"m999", "source_references":[{"source_id":"invented"}], "reported_symptoms":["vibration"]}'

    response = asyncio.run(AgentEngine(service, fabricated).chat(
        User(id="demo-worker", role=Role.WORKER), ChatRequest(message="m1 vibration")
    ))
    actual_ids = {reference.source_id for reference in response.source_references}
    assert "invented" not in actual_ids
    assert "m1" in actual_ids


def test_ambiguous_report_requires_machine_clarification(service):
    response = asyncio.run(AgentEngine(service).chat(
        User(id="demo-worker", role=Role.WORKER), ChatRequest(message="The machine is making a strange noise")
    ))
    assert response.clarification_required is True
    assert "machine ID" in response.clarification_question


def test_worker_response_excludes_supervisor_only_fields(service):
    response = asyncio.run(AgentEngine(service, valid_model).chat(
        User(id="demo-worker", role=Role.WORKER), ChatRequest(message="m1 vibration")
    ))
    assert response.machine_memory is not None
    assert response.machine_memory.previous_resolutions == []
    assert response.machine_memory.work_order_ids == []
    assert SourceType.WORK_ORDER not in {item.source_type for item in response.source_references}
    assert response.duplicate_candidates == []
    assert response.similar_issue_notice is not None
    assert 'urgent' in response.similar_issue_notice


def test_supervisor_duplicate_candidates_are_from_authorized_search(service):
    response = asyncio.run(AgentEngine(service, valid_model).chat(
        User(id="demo-supervisor", role=Role.SUPERVISOR), ChatRequest(message="Review incident i1 for m1 vibration")
    ))
    assert response.duplicate_candidates
    assert all(candidate.incident_id != "i1" for candidate in response.duplicate_candidates)
    assert response.tool_execution_summary[-2].tool.value == "search_related_incidents"


def test_sessions_are_isolated_by_authenticated_user(service):
    engine = AgentEngine(service, valid_model)
    owner = User(id="demo-worker", role=Role.WORKER)
    response = asyncio.run(engine.chat(owner, ChatRequest(message="m1 vibration")))
    with pytest.raises(HTTPException) as error:
        asyncio.run(engine.chat(User(id="demo-supervisor", role=Role.SUPERVISOR), ChatRequest(message="m1 vibration", session_id=response.session_id)))
    assert error.value.status_code == 404


def test_agent_fails_closed_without_credentials(service, monkeypatch):
    monkeypatch.delenv("GOOGLE_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    response = asyncio.run(AgentEngine(service).chat(
        User(id="demo-worker", role=Role.WORKER), ChatRequest(message="m1 has noise")
    ))
    assert response.tool_execution_summary[-1].status == ToolStatus.UNAVAILABLE
    assert response.confirmation_required


def test_provider_timeout_and_unavailability_are_mapped(service):
    async def timeout(*_args):
        raise asyncio.TimeoutError

    response = asyncio.run(AgentEngine(service, timeout).chat(
            User(id="demo-worker", role=Role.WORKER), ChatRequest(message="m1 vibration")
        ))
    assert response.tool_execution_summary[-1].status == ToolStatus.UNAVAILABLE

    async def unavailable(*_args):
        raise RuntimeError("provider unavailable")

    response = asyncio.run(AgentEngine(service, unavailable).chat(
            User(id="demo-worker", role=Role.WORKER), ChatRequest(message="m1 vibration")
        ))
    assert response.tool_execution_summary[-1].status == ToolStatus.UNAVAILABLE
