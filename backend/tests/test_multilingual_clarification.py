import asyncio
import time

import pytest
from fastapi import HTTPException

from app.agent import AgentEngine, ChatRequest
from app.domain import Role, User
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase
from app.symptoms import extract_symptoms


@pytest.fixture
def engine(tmp_path):
    database = SQLiteDatabase(tmp_path / 'clarification.db')
    seed(database)
    async def model(*args):
        return '{}'
    return AgentEngine(Service(database), model)


@pytest.mark.parametrize('text,expected', [
    ('Motor is not overheating but has vibration', {'overheating': 'negated', 'vibration': 'affirmed'}),
    ('m1 overheating and vibrating, not making noise.', {'overheating': 'affirmed', 'vibration': 'affirmed', 'noise': 'negated'}),
    ('मशीन गर्म नहीं है।', {'overheating': 'negated'}),
    ('कंपन नहीं हो रहा है।', {'vibration': 'negated'}),
    ('आवाज नाही', {'noise': 'negated'}),
    ('मोटर गरम नाही', {'overheating': 'negated'}),
    ('m1 me kampan aur awaz aa rahi hai', {'vibration': 'affirmed', 'noise': 'affirmed'}),
    ('maybe oil leak', {'oil_leakage': 'uncertain'}),
    ('conveyor बंद है', {'stoppage': 'affirmed'}),
])
def test_extraction(text, expected):
    assert {item.symptom: item.status.value for item in extract_symptoms(text)} == expected


def test_marathi_followup_preserves_original(engine):
    worker = User(id='worker', role=Role.WORKER)
    original = 'मशीनमधून खूप आवाज येत आहे.'
    first = asyncio.run(engine.chat(worker, ChatRequest(message=original)))
    assert first.clarification_required and 'मशीन' in first.clarification_question
    second = asyncio.run(engine.chat(worker, ChatRequest(message='m1 मोटर', session_id=first.session_id)))
    assert second.original_report == original and second.machine_id == 'm1'
    assert any(item.symptom == 'noise' and item.status == 'affirmed' for item in second.normalized_symptoms)


def test_correction_new_report_and_reset(engine):
    worker = User(id='worker', role=Role.WORKER)
    first = asyncio.run(engine.chat(worker, ChatRequest(message='m1 vibration')))
    corrected = asyncio.run(engine.chat(worker, ChatRequest(message='m2', session_id=first.session_id, turn_type='correction')))
    assert corrected.machine_id == 'm2' and corrected.original_report == 'm1 vibration'
    changed = asyncio.run(engine.chat(worker, ChatRequest(message='no vibration but noise', session_id=first.session_id, turn_type='correction')))
    assert {s.symptom: s.status.value for s in changed.normalized_symptoms} == {'vibration': 'negated', 'noise': 'affirmed'}
    fresh = asyncio.run(engine.chat(worker, ChatRequest(message='m1 overheating', session_id=first.session_id)))
    assert {s.symptom for s in fresh.normalized_symptoms} == {'overheating'}
    reset = asyncio.run(engine.chat(worker, ChatRequest(message='urgent noise', session_id=first.session_id, reset=True)))
    assert reset.original_report == 'urgent noise' and reset.clarification_required


def test_ambiguous_unknown_expiration_and_isolation(engine):
    worker = User(id='worker', role=Role.WORKER)
    first = asyncio.run(engine.chat(worker, ChatRequest(message='m1 and m2 noise')))
    assert first.clarification_required and first.machine_id is None
    unknown = asyncio.run(engine.chat(worker, ChatRequest(message='m999', session_id=first.session_id)))
    assert unknown.clarification_required and unknown.machine_memory is None
    with pytest.raises(HTTPException) as other:
        asyncio.run(engine.chat(User(id='other', role=Role.WORKER), ChatRequest(message='m1', session_id=first.session_id)))
    assert other.value.status_code == 404
    engine._report_states[first.session_id].updated = time.monotonic() - 1801
    with pytest.raises(HTTPException) as expired:
        asyncio.run(engine.chat(worker, ChatRequest(message='m1', session_id=first.session_id)))
    assert expired.value.status_code == 404


def test_clarification_without_provider(engine, monkeypatch):
    engine._model_runner = None
    monkeypatch.delenv('GOOGLE_API_KEY', raising=False)
    monkeypatch.delenv('GEMINI_API_KEY', raising=False)
    response = asyncio.run(engine.chat(User(id='worker', role=Role.WORKER), ChatRequest(message='urgent noise', language='hi')))
    assert response.clarification_required and 'मशीन' in response.clarification_question
    assert response.original_report == 'urgent noise'
