import asyncio

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.api.v1 import factory
from app.domain import Role, User
from app.enterprise_knowledge import CATALOG, retrieve_for_incident
from app.main import app
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase


@pytest.fixture
def service(tmp_path):
    db = SQLiteDatabase(tmp_path / 'knowledge.db')
    seed(db)
    return Service(db)


def test_authorized_mock_and_disabled(service, monkeypatch):
    user = User(id='s', role=Role.SUPERVISOR)
    monkeypatch.setenv('FACTORYVOICE_ENV', 'development')
    monkeypatch.setenv('FACTORYVOICE_KNOWLEDGE_PROVIDER', 'mock')
    result = asyncio.run(retrieve_for_incident(user, 'i1', service))
    assert result.status == 'success' and result.simulated and result.provider == 'mock'
    assert {d.document_id for d in result.documents} == {'fv-demo-m1-profile','fv-demo-reporting','fv-demo-approval','fv-demo-resolution'}
    assert all(d.synthetic and d.version == '1.0' and d.source for d in result.documents)
    monkeypatch.setenv('FACTORYVOICE_ENV', 'production')
    assert asyncio.run(retrieve_for_incident(user, 'i1', service)).status == 'unavailable'
    monkeypatch.setenv('FACTORYVOICE_KNOWLEDGE_PROVIDER', 'disabled')
    assert asyncio.run(retrieve_for_incident(user, 'i1', service)).provider == 'disabled'


def test_authorization_and_http(service, monkeypatch):
    monkeypatch.setattr(factory, 'service', service)
    monkeypatch.setenv('FACTORYVOICE_ENV', 'development')
    monkeypatch.setenv('FACTORYVOICE_DEMO_IDENTITIES', 'enabled')
    monkeypatch.setenv('FACTORYVOICE_KNOWLEDGE_PROVIDER', 'mock')
    with TestClient(app) as client:
        url = '/api/v1/incidents/i1/knowledge'
        assert client.get(url, headers={'X-Demo-Identity':'demo-worker'}).status_code == 403
        assert client.get(url, headers={'X-Demo-Identity':'t1'}).status_code == 403
        response = client.get(url, headers={'X-Demo-Identity':'demo-supervisor'})
        assert response.status_code == 200 and response.json()['simulated'] is True
        assert client.get('/api/v1/incidents/missing/knowledge', headers={'X-Demo-Identity':'demo-supervisor'}).status_code == 404


@pytest.mark.parametrize('kind', ['forged', 'wrong_machine', 'timeout', 'failure'])
def test_invalid_and_failed_provider_is_unavailable(service, kind):
    class BadProvider:
        async def search(self, machine_id):
            if kind == 'timeout':
                await asyncio.sleep(1)
            if kind == 'failure':
                raise RuntimeError('secret internal details')
            if kind == 'wrong_machine':
                return [CATALOG['fv-demo-m2-profile']]
            return [CATALOG['fv-demo-m1-profile'].model_copy(update={'title': 'Invented'})]
    result = asyncio.run(retrieve_for_incident(User(id='s', role=Role.SUPERVISOR), 'i1', service, BadProvider(), timeout=.01))
    assert result.status == 'unavailable' and result.documents == [] and 'secret' not in result.notice
    with pytest.raises(HTTPException) as exc:
        asyncio.run(retrieve_for_incident(User(id='w', role=Role.WORKER), 'i1', service, BadProvider()))
    assert exc.value.status_code == 403
