import asyncio
import logging

from fastapi.testclient import TestClient

from app.agent import AgentEngine, ChatRequest, ToolStatus
from app.domain import Role, User
from app.main import app
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase


def test_deterministic_mode_worker_notice_and_production_guard(tmp_path, monkeypatch):
    db = SQLiteDatabase(tmp_path / 'demo.db')
    seed(db)
    engine = AgentEngine(Service(db))
    monkeypatch.setenv('FACTORYVOICE_CHAT_PROVIDER', 'deterministic')
    monkeypatch.setenv('FACTORYVOICE_ENV', 'development')
    monkeypatch.setenv('GEMINI_API_KEY', 'must-not-be-used')
    worker = User(id='demo-worker', role=Role.WORKER)
    result = asyncio.run(engine.chat(worker, ChatRequest(message='Machine m1 has overheating and vibration.')))
    assert result.similar_issue_notice and result.duplicate_candidates == []
    assert result.tool_execution_summary[-1].status == ToolStatus.SUCCESS
    monkeypatch.setenv('FACTORYVOICE_ENV', 'production')
    result = asyncio.run(engine.chat(worker, ChatRequest(message='m1 vibration')))
    assert result.tool_execution_summary[-1].status == ToolStatus.UNAVAILABLE


def test_startup_diagnostics_do_not_log_unknown_provider_values(monkeypatch, caplog):
    monkeypatch.setenv('FACTORYVOICE_ENV', 'development')
    monkeypatch.setenv('FACTORYVOICE_CHAT_PROVIDER', 'secret-value')
    monkeypatch.setenv('FACTORYVOICE_VOICE_PROVIDER', 'secret-value')
    with caplog.at_level(logging.INFO, logger='uvicorn.error'):
        with TestClient(app):
            pass
    assert 'chat=unknown | voice=unknown' in caplog.text
    assert 'secret-value' not in caplog.text
