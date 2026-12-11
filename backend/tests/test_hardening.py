import pytest
from concurrent.futures import ThreadPoolExecutor
from fastapi import HTTPException
from app.domain import IncidentCreate, Role, Transition, User
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase
from app.api.v1.factory import identity

def test_authentication_fails_closed(monkeypatch):
    monkeypatch.setenv('FACTORYVOICE_ENV', 'production')
    monkeypatch.setenv('FACTORYVOICE_DEMO_IDENTITIES', 'enabled')
    with pytest.raises(HTTPException) as error: identity('demo-supervisor')
    assert error.value.status_code == 503

def test_workflow_guards_and_history(tmp_path):
    db = SQLiteDatabase(tmp_path / 'test.db')
    seed(db)
    service = Service(db)
    worker = User(id='demo-worker', role=Role.WORKER)
    boss = User(id='demo-supervisor', role=Role.SUPERVISOR)
    tech = User(id='t1', role=Role.TECHNICIAN)
    payload = IncidentCreate(machine_id='m1', symptoms='vibration noise', original_report='hot', language='en', severity=3)
    with pytest.raises(HTTPException) as e: service.create_incident(worker, payload.model_copy(update={'machine_id':'missing'}), 'missing')
    assert e.value.status_code == 404
    item = service.create_incident(worker, payload, 'report')
    ident = item['id']
    assert service.create_incident(worker, payload, 'report')['id'] == ident
    with pytest.raises(HTTPException): service.transition(worker, ident, Transition(status='under_review'))
    with pytest.raises(HTTPException): service.transition(boss, ident, Transition(status='assigned', technician_id='t1'), 'assign')
    service.transition(boss, ident, Transition(status='under_review'))
    with pytest.raises(HTTPException): service.transition(boss, ident, Transition(status='approved'))
    proposal = service.propose(boss, ident, 'Review motor')
    service.transition(boss, ident, Transition(status='approved', proposal_id=proposal['id'], proposal_version=proposal['version']))
    assignment = Transition(status='assigned', technician_id='t1')
    assert service.transition(boss, ident, assignment, 'assign') == service.transition(boss, ident, assignment, 'assign')
    with pytest.raises(HTTPException): service.transition(User(id='t2', role=Role.TECHNICIAN), ident, Transition(status='in_progress'))
    service.transition(tech, ident, Transition(status='in_progress'))
    service.transition(tech, ident, Transition(status='resolved', resolution='Demonstration resolution'))
    closed = service.transition(boss, ident, Transition(status='closed'))
    assert closed['resolution'] == 'Demonstration resolution'
    assert any(r['notes'] == closed['resolution'] for r in service.memory('m1')['maintenance_records'])
    with db.transaction() as conn:
        assert conn.execute('SELECT count(*) FROM work_orders WHERE incident_id=?', (ident,)).fetchone()[0] == 1
        assert conn.execute('SELECT count(*) FROM audit_logs WHERE target_id=?', (ident,)).fetchone()[0] == 9

def test_stale_approval_and_concurrent_assignment(tmp_path):
    db = SQLiteDatabase(tmp_path / 'test.db')
    seed(db)
    service = Service(db)
    worker = User(id='demo-worker', role=Role.WORKER)
    boss = User(id='demo-supervisor', role=Role.SUPERVISOR)
    item = service.create_incident(worker, IncidentCreate(machine_id='m1', symptoms='overheating vibration', original_report='motor hot', language='en', severity=3), 'new')
    ident = item['id']
    service.transition(boss, ident, Transition(status='under_review'))
    old = service.propose(boss, ident, 'First action')
    proposal = service.propose(boss, ident, 'Second action')
    with pytest.raises(HTTPException): service.transition(boss, ident, Transition(status='approved', proposal_id=old['id'], proposal_version=1))
    service.transition(boss, ident, Transition(status='approved', proposal_id=proposal['id'], proposal_version=1))
    with db.transaction(write=True) as conn:
        conn.execute("UPDATE proposals SET expires_at='2000-01-01T00:00:00+00:00' WHERE id=?", (proposal['id'],))
    assignment = Transition(status='assigned', technician_id='t1')
    with pytest.raises(HTTPException): service.transition(boss, ident, assignment, 'assign')
    with db.transaction(write=True) as conn:
        conn.execute("UPDATE proposals SET expires_at='2999-01-01T00:00:00+00:00' WHERE id=?", (proposal['id'],))
    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(lambda _: service.transition(boss, ident, assignment, 'assign'), range(2)))
    assert results[0] == results[1]
    with db.transaction() as conn:
        assert conn.execute('SELECT count(*) FROM work_orders WHERE incident_id=?', (ident,)).fetchone()[0] == 1
