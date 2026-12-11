import asyncio
from datetime import datetime, timezone

import pytest

from app.domain import Role, User
from app.duplicate_radar import DuplicateRadar, lexical_similarity
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase


@pytest.fixture
def service(tmp_path):
    db = SQLiteDatabase(tmp_path / 'radar.db')
    seed(db)
    return Service(db)


@pytest.mark.parametrize('left,right', [
    ('overheating vibration', 'hot shaking'),
    ('overheating vibration', 'गर्म कंपन'),
    ('overheating vibration', 'गरम कंपन'),
    ('conveyor stopped', 'conveyor बंद'),
    ('oil leakage noise', 'तेल गळ आवाज'),
])
def test_multilingual_concepts(left, right):
    assert lexical_similarity(left, right) > 0.3


def test_machine_status_and_no_mutation(service):
    with service.database.transaction(write=True) as db:
        db.execute("UPDATE incidents SET status='resolved' WHERE id='i26'")
        db.execute("UPDATE incidents SET created_at=? WHERE id='i1'", (datetime.now(timezone.utc).isoformat(),))
        before = db.execute('SELECT count(*) FROM incidents').fetchone()[0]
    radar = DuplicateRadar(service)
    found = asyncio.run(radar.search(User(id='s', role=Role.SUPERVISOR), 'm1', 'overheating vibration'))
    assert found and all(item['machine_id'] == 'm1' for item in found)
    assert any(item['category'] == 'historical_pattern' for item in found)
    assert next(item for item in found if item['incident_id'] == 'i1')['matching_score'] > next(item for item in found if item['incident_id'] == 'i26')['matching_score']
    assert not asyncio.run(radar.search(User(id='s', role=Role.SUPERVISOR), 'm2', 'unrelated xyz'))
    with service.database.transaction() as db:
        assert db.execute('SELECT count(*) FROM incidents').fetchone()[0] == before


def test_embedding_fallback_and_mock(service):
    class Timeout:
        async def embed(self, texts):
            raise asyncio.TimeoutError()
    class Mock:
        async def embed(self, texts):
            return [[1.0, 0.0] for _ in texts]
    user = User(id='s', role=Role.SUPERVISOR)
    fallback = asyncio.run(DuplicateRadar(service, Timeout()).search(user, 'm1', 'vibration'))
    assert fallback and all(item['matching_method'] == 'deterministic' for item in fallback)
    semantic = asyncio.run(DuplicateRadar(service, Mock()).search(user, 'm1', 'vibration'))
    assert any(item['matching_method'] == 'semantic' for item in semantic)


def test_technician_has_no_radar_access(service):
    assert not asyncio.run(DuplicateRadar(service).search(User(id='t1', role=Role.TECHNICIAN), 'm1', 'vibration'))


def test_incident_endpoint_and_chat_share_radar(service, monkeypatch):
    from fastapi import HTTPException
    from app.agent import AgentEngine, ChatRequest
    from app.api.v1 import factory

    monkeypatch.setattr(factory, 'service', service)
    monkeypatch.delenv('FACTORYVOICE_EMBEDDINGS', raising=False)
    supervisor = User(id='s', role=Role.SUPERVISOR)
    async def model(*_args):
        return '{}'
    endpoint = asyncio.run(factory.duplicates('i1', supervisor))['items']
    response = asyncio.run(AgentEngine(service, model).chat(supervisor, ChatRequest(message='Review i1 m1')))
    chat_active = [item.model_dump() for item in response.duplicate_candidates if item.category == 'active_duplicate']
    assert {item['incident_id'] for item in endpoint} == {item['incident_id'] for item in chat_active}
    assert endpoint and endpoint[0]['matching_method'] == 'deterministic'
    with pytest.raises(HTTPException) as error:
        asyncio.run(factory.duplicates('i1', User(id='w', role=Role.WORKER)))
    assert error.value.status_code == 403
