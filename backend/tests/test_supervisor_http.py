from fastapi.testclient import TestClient

from app.agent import AgentEngine
from app.api.v1 import factory
from app.main import app
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase


def test_supervisor_http_workflow_and_scope(tmp_path, monkeypatch):
    db = SQLiteDatabase(tmp_path / 'isolated.db')
    seed(db)
    service = Service(db)
    monkeypatch.setattr(factory, 'database', db)
    monkeypatch.setattr(factory, 'service', service)
    monkeypatch.setattr(factory, 'agent_engine', AgentEngine(service))
    monkeypatch.setenv('FACTORYVOICE_ENV', 'development')
    monkeypatch.setenv('FACTORYVOICE_DEMO_IDENTITIES', 'enabled')
    monkeypatch.setenv('FACTORYVOICE_CHAT_PROVIDER', 'deterministic')
    worker = {'X-Demo-Identity': 'demo-worker'}
    supervisor = {'X-Demo-Identity': 'demo-supervisor'}
    tech = {'X-Demo-Identity': 't1'}
    with TestClient(app) as client:
        draft = client.post('/api/v1/agent/chat', headers=worker, json={'message': 'Machine m1 has overheating and vibration.'}).json()
        assert draft['machine_id'] == 'm1' and draft['similar_issue_notice'] and not draft['duplicate_candidates']
        confirmation = {'session_id': draft['session_id'], 'draft_id': draft['draft_id'], 'severity': 3}
        created = client.post('/api/v1/agent/confirm-incident', headers={**worker, 'Idempotency-Key': 'confirm'}, json=confirmation)
        assert created.status_code == 201
        incident_id = created.json()['incident_id']
        base = f'/api/v1/incidents/{incident_id}'
        assert client.get(base + '/supervisor-context', headers=worker).status_code == 403
        assert client.get(base + '/supervisor-context', headers=tech).status_code == 403
        assert client.post(base + '/transition', headers=worker, json={'status': 'under_review'}).status_code == 403
        assert client.post(base + '/transition', headers=tech, json={'status': 'under_review'}).status_code == 403
        assert client.get('/api/v1/machines/m1/memory', headers=supervisor).status_code == 200
        duplicates = client.get(base + '/duplicates', headers=supervisor).json()['items']
        assert duplicates and all(item['category'] == 'active_duplicate' for item in duplicates)
        assert client.post(base + '/transition', headers=supervisor, json={'status': 'under_review'}).status_code == 200
        proposal = client.post(base + '/proposals', headers={**supervisor, 'Idempotency-Key': 'proposal'}, json={'action':'Review synthetic report', 'machine_id':'m1'}).json()
        assert client.post(base + '/transition', headers=supervisor, json={'status':'approved', 'proposal_id':proposal['id'], 'proposal_version':proposal['version']}).status_code == 200
        assignment = {'status':'assigned', 'technician_id':'t1'}
        first = client.post(base + '/transition', headers={**supervisor, 'Idempotency-Key':'assignment'}, json=assignment)
        replay = client.post(base + '/transition', headers={**supervisor, 'Idempotency-Key':'assignment'}, json=assignment)
        assert first.status_code == replay.status_code == 200 and first.json() == replay.json()
        context = client.get(base + '/supervisor-context', headers=supervisor).json()
        assert len(context['work_orders']) == 1 and context['approvals'][0]['proposal_id'] == proposal['id']
        assert {'incident.created', 'proposal.created', 'incident.approved', 'incident.assigned'} <= {x['action'] for x in context['audit_events']}
        assert client.get('/api/v1/work-orders', headers=supervisor).status_code == 200
        order_id = context['work_orders'][0]['id']
        detail_path = f'/api/v1/work-orders/{order_id}/technician-context'
        detail = client.get(detail_path, headers=tech)
        assert detail.status_code == 200 and detail.json()['approved_action'] == 'Review synthetic report'
        assert 'reporter_id' not in detail.json()['incident'] and 'original_report' not in detail.json()['incident']
        assert client.get(detail_path, headers=worker).status_code == 403
        assert client.get(detail_path, headers={'X-Demo-Identity':'t2'}).status_code == 403
        assert client.get('/api/v1/machines/m1/memory', headers=tech).status_code == 403
        assert client.post(base + '/transition', headers=tech, json={'status':'approved','proposal_id':proposal['id'],'proposal_version':proposal['version']}).status_code in (403,409)
        assert client.post(base + '/transition', headers={**tech,'Idempotency-Key':'bad'}, json={'status':'assigned','technician_id':'t1'}).status_code in (403,409)
        assert client.post(base + '/transition', headers=tech, json={'status':'resolved','resolution':'early'}).status_code == 409
        assert client.post(base + '/transition', headers=tech, json={'status':'in_progress'}).status_code == 200
        assert client.post(base + '/transition', headers=worker, json={'status':'resolved','resolution':'unauthorized'}).status_code == 403
        assert client.post(base + '/transition', headers={'X-Demo-Identity':'t2'}, json={'status':'resolved','resolution':'unauthorized'}).status_code == 403
        assert client.post(base + '/transition', headers=tech, json={'status':'resolved','resolution':'  '}).status_code == 422
        before = client.get('/api/v1/machines/m1/memory', headers=supervisor).json()
        resolved = client.post(base + '/transition', headers=tech, json={'status':'resolved','resolution':'Synthetic inspection completed.'})
        assert resolved.status_code == 200 and resolved.json()['status'] == 'resolved'
        assert client.post(base + '/transition', headers=tech, json={'status':'resolved','resolution':'Synthetic inspection completed.'}).status_code == 409
        after = client.get('/api/v1/machines/m1/memory', headers=supervisor).json()
        records = [r for r in after['maintenance_records'] if r['notes'] == 'Synthetic inspection completed.']
        assert len(records) == 1 and len(after['maintenance_records']) == len(before['maintenance_records']) + 1
        assert any(r['source_id'] == records[0]['id'] for r in after['previous_resolutions'])
        final = client.get(base + '/supervisor-context', headers=supervisor).json()
        assert final['work_orders'][0]['status'] == 'resolved'
        assert {'incident.resolved','maintenance.recorded'} <= {a['action'] for a in final['audit_events']}
