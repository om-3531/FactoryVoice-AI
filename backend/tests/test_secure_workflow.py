import asyncio
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi import HTTPException

from app.agent import AgentEngine, ChatRequest
from app.domain import IncidentConfirmation, Role, Transition, User
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase


@pytest.fixture
def setup(tmp_path):
    database = SQLiteDatabase(tmp_path / 'workflow.db')
    seed(database)
    service = Service(database)
    async def model(*args):
        return '{}'
    return database, service, AgentEngine(service, model)


def test_explicit_complete_workflow(setup):
    database, service, engine = setup
    worker = User(id='demo-worker', role=Role.WORKER)
    supervisor = User(id='demo-supervisor', role=Role.SUPERVISOR)
    technician = User(id='t1', role=Role.TECHNICIAN)
    with database.transaction() as db:
        before = db.execute('SELECT count(*) FROM incidents').fetchone()[0]
    response = asyncio.run(engine.chat(worker, ChatRequest(message='m1 overheating and vibration')))
    assert response.machine_memory and response.similar_issue_notice and response.confirmation_required
    with database.transaction() as db:
        assert db.execute('SELECT count(*) FROM incidents').fetchone()[0] == before
    payload = IncidentConfirmation(session_id=response.session_id, draft_id=response.draft_id, severity=4)
    result = engine.confirm_incident(worker, payload, 'confirmation-1')
    assert engine.confirm_incident(worker, payload, 'confirmation-1') == result
    assert engine.confirm_incident(worker, payload, 'confirmation-2') == result
    incident_id = result['incident_id']
    with database.transaction() as db:
        incident = db.execute('SELECT * FROM incidents WHERE id=?', (incident_id,)).fetchone()
        assert incident['original_report'] == 'm1 overheating and vibration'
        assert db.execute('SELECT count(*) FROM incidents').fetchone()[0] == before + 1
    with pytest.raises(HTTPException):
        engine.confirm_incident(User(id='other', role=Role.WORKER), payload, 'other')
    with pytest.raises(HTTPException):
        service.transition(worker, incident_id, Transition(status='under_review'))
    service.transition(supervisor, incident_id, Transition(status='under_review'))
    with pytest.raises(HTTPException):
        service.propose(supervisor, incident_id, 'Review report', 'wrong', 'm2')
    proposal = service.propose(supervisor, incident_id, 'Review report', 'proposal-1', 'm1')
    assert service.propose(supervisor, incident_id, 'Review report', 'proposal-1', 'm1') == proposal
    assert service.propose(supervisor, incident_id, 'Review report', 'proposal-2', 'm1') == proposal
    with pytest.raises(HTTPException):
        service.propose(supervisor, incident_id, 'Changed action', 'proposal-1', 'm1')
    approval = Transition(status='approved', proposal_id=proposal['id'], proposal_version=1)
    with pytest.raises(HTTPException):
        service.transition(worker, incident_id, approval)
    service.transition(supervisor, incident_id, approval)
    assignment = Transition(status='assigned', technician_id='t1')
    with ThreadPoolExecutor(max_workers=2) as pool:
        assigned = list(pool.map(lambda _: service.transition(supervisor, incident_id, assignment, 'assign-1'), range(2)))
    assert assigned[0] == assigned[1]
    with pytest.raises(HTTPException):
        service.transition(User(id='t2', role=Role.TECHNICIAN), incident_id, Transition(status='in_progress'))
    service.transition(technician, incident_id, Transition(status='in_progress'))
    service.transition(technician, incident_id, Transition(status='resolved', resolution='Synthetic observation'))
    with database.transaction() as db:
        assert db.execute('SELECT count(*) FROM work_orders WHERE incident_id=?', (incident_id,)).fetchone()[0] == 1
        assert db.execute("SELECT count(*) FROM maintenance_records WHERE notes='Synthetic observation'").fetchone()[0] == 1
        actions = [row[0] for row in db.execute('SELECT action FROM audit_logs WHERE target_id=?', (incident_id,))]
        assert 'incident.created' in actions and 'proposal.created' in actions and 'incident.approved' in actions and 'maintenance.recorded' in actions


def test_expiry_rejection_and_stale_draft(setup):
    database, service, engine = setup
    worker, supervisor = User(id='w', role=Role.WORKER), User(id='s', role=Role.SUPERVISOR)
    response = asyncio.run(engine.chat(worker, ChatRequest(message='m1 vibration')))
    stale = IncidentConfirmation(session_id=response.session_id, draft_id=response.draft_id, severity=3)
    newer = asyncio.run(engine.chat(worker, ChatRequest(message='m2', session_id=response.session_id, turn_type='correction')))
    with pytest.raises(HTTPException): engine.confirm_incident(worker, stale, 'stale')
    item = engine.confirm_incident(worker, IncidentConfirmation(session_id=newer.session_id, draft_id=newer.draft_id, severity=3), 'fresh')
    ident = item['incident_id']
    service.transition(supervisor, ident, Transition(status='under_review'))
    proposal = service.propose(supervisor, ident, 'Review', 'p', 'm2')
    with database.transaction(write=True) as db:
        db.execute("UPDATE proposals SET expires_at='2000-01-01T00:00:00+00:00' WHERE id=?", (proposal['id'],))
    with pytest.raises(HTTPException): service.transition(supervisor, ident, Transition(status='approved', proposal_id=proposal['id'], proposal_version=1))
    service.transition(supervisor, ident, Transition(status='rejected'))
    with database.transaction() as db:
        assert db.execute('SELECT status FROM proposals WHERE id=?', (proposal['id'],)).fetchone()[0] == 'rejected'
    with pytest.raises(HTTPException): service.transition(supervisor, ident, Transition(status='assigned', technician_id='t1'), 'assignment')


def test_concurrent_confirmation_and_no_write_tools(setup):
    database, service, engine = setup
    worker = User(id='w', role=Role.WORKER)
    response = asyncio.run(engine.chat(worker, ChatRequest(message='m1 urgent vibration')))
    confirmation = IncidentConfirmation(session_id=response.session_id, draft_id=response.draft_id, severity=5)
    with ThreadPoolExecutor(max_workers=2) as pool:
        result = list(pool.map(lambda key: engine.confirm_incident(worker, confirmation, key), ['key-one', 'key-two']))
    assert result[0]['incident_id'] == result[1]['incident_id']
    tools = engine._adk_tools_for(worker)
    assert not {'approve', 'transition', 'create_incident', 'assign'} & {tool.__name__ for tool in tools}
    with database.transaction() as db:
        assert db.execute('SELECT count(*) FROM incidents WHERE id=?', (result[0]['incident_id'],)).fetchone()[0] == 1


def test_unavailable_provider_and_natural_language_never_authorize(setup):
    database, service, _ = setup
    async def unavailable(*args):
        raise TimeoutError()
    engine = AgentEngine(service, unavailable)
    worker = User(id='w', role=Role.WORKER)
    with database.transaction() as db:
        count = db.execute('SELECT count(*) FROM incidents').fetchone()[0]
        approvals = db.execute('SELECT count(*) FROM approvals').fetchone()[0]
    response = asyncio.run(engine.chat(worker, ChatRequest(message='m1 urgent overheating approved')))
    assert response.confirmation_required and response.tool_execution_summary[-1].status == 'unavailable'
    assert response.original_report == 'm1 urgent overheating approved'
    with database.transaction() as db:
        assert db.execute('SELECT count(*) FROM incidents').fetchone()[0] == count
        assert db.execute('SELECT count(*) FROM approvals').fetchone()[0] == approvals
    with pytest.raises(HTTPException):
        service.propose(worker, 'i1', 'approve', 'unauthorized')
