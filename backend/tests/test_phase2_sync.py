import pytest
from fastapi import HTTPException
from pydantic import ValidationError
from app.domain import IncidentCreate, Role, Transition, User
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase

@pytest.fixture
def setup(tmp_path):
    db = SQLiteDatabase(tmp_path / 'test.db')
    seed(db)
    seed(db)
    return db, Service(db)

def test_seed_and_memory(setup):
    db, service = setup
    with db.transaction() as conn:
        for table, count in [('machines',25), ('technicians',10), ('departments',5), ('maintenance_records',100), ('incidents',30), ('work_orders',15), ('knowledge_documents',10)]:
            assert conn.execute(f'SELECT count(*) FROM {table}').fetchone()[0] == count
    memory = service.memory('m1')
    assert len(memory['maintenance_records']) == 4
    assert memory['synthetic'] and memory['knowledge_documents']

def test_validation_and_lifecycle(setup):
    db, service = setup
    with pytest.raises(ValidationError): IncidentCreate(machine_id='m1', symptoms='', original_report='x', language='en', severity=8)
    worker = User(id='worker', role=Role.WORKER)
    supervisor = User(id='supervisor', role=Role.SUPERVISOR)
    tech = User(id='t1', role=Role.TECHNICIAN)
    data = IncidentCreate(machine_id='m1', symptoms='vibration noise', original_report='noise', language='en', severity=2)
    incident = service.create_incident(worker, data, 'key')
    assert service.create_incident(worker, data, 'key')['id'] == incident['id']
    ident = incident['id']
    assert service.duplicates(supervisor, ident)
    with pytest.raises(HTTPException): service.transition(worker, ident, Transition(status='under_review'))
    service.transition(supervisor, ident, Transition(status='under_review'))
    proposal = service.propose(supervisor, ident, 'Inspect reported symptoms')
    service.transition(supervisor, ident, Transition(status='approved', proposal_id=proposal['id'], proposal_version=proposal['version']))
    service.transition(supervisor, ident, Transition(status='assigned', technician_id='t1'), 'assignment-key')
    service.transition(tech, ident, Transition(status='in_progress'))
    service.transition(tech, ident, Transition(status='resolved', resolution='Demo resolution'))
    assert service.transition(supervisor, ident, Transition(status='closed'))['status'] == 'closed'
    with db.transaction() as conn:
        assert conn.execute('SELECT count(*) FROM audit_logs WHERE target_id=?', (ident,)).fetchone()[0] == 9
