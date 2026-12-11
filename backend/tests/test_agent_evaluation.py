import asyncio

from app.agent import AgentEngine
from app.domain import Role, User
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase


def test_initialize_existing_database_preserves_synthetic_records(tmp_path):
    database = SQLiteDatabase(tmp_path / 'existing.db')
    seed(database)
    with database.transaction(write=True) as db:
        before = [tuple(row) for row in db.execute('SELECT id, original_report FROM incidents ORDER BY id')]
        db.execute('DROP TABLE report_confirmations')
        db.execute('DROP TABLE proposal_keys')
    database.initialize()
    database.initialize()
    with database.transaction() as db:
        assert [tuple(row) for row in db.execute('SELECT id, original_report FROM incidents ORDER BY id')] == before
        names = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
        assert {'report_confirmations', 'proposal_keys'} <= names


def test_worker_adk_tools_do_not_expose_supervisor_memory(tmp_path):
    database = SQLiteDatabase(tmp_path / 'demo.db')
    seed(database)
    engine = AgentEngine(Service(database))
    tools = {tool.__name__: tool for tool in engine._adk_tools_for(User(id='demo-worker', role=Role.WORKER))}
    memory = tools['get_machine_memory']('m1')
    assert 'maintenance_records' not in memory and 'work_orders' not in memory
    assert tools['get_available_technicians']() == {'error': 'Not authorized'}
    assert asyncio.run(tools['search_related_incidents']('i1')) == {'error': 'Not found or not authorized'}
