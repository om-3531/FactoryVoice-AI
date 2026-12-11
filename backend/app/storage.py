"""SQLite adapter. No cloud storage or factory integration is configured."""
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator, Protocol

class Database(Protocol):
    def connect(self) -> sqlite3.Connection: ...

class SQLiteDatabase:
    def __init__(self, path: str | Path):
        self.path = str(path)

    def connect(self) -> sqlite3.Connection:
        db = sqlite3.connect(self.path, timeout=10)
        db.row_factory = sqlite3.Row
        db.execute('PRAGMA foreign_keys=ON')
        return db

    @contextmanager
    def transaction(self, write: bool = False) -> Iterator[sqlite3.Connection]:
        db = self.connect()
        try:
            if write:
                db.execute('BEGIN IMMEDIATE')
            with db:
                yield db
        finally:
            db.close()

    def initialize(self) -> None:
        with self.transaction() as db:
            db.executescript(SCHEMA)
            version = db.execute('PRAGMA user_version').fetchone()[0]
            if version > 3:
                raise RuntimeError('Database schema is newer than this application')
            if version < 2:
                db.execute("ALTER TABLE approvals ADD COLUMN proposed_action TEXT NOT NULL DEFAULT 'Legacy demonstration approval'")
                db.execute('PRAGMA user_version=2')
                version = 2
            if version < 3:
                db.execute('ALTER TABLE approvals ADD COLUMN proposal_id TEXT')
                db.execute('ALTER TABLE approvals ADD COLUMN proposal_version INTEGER')
                db.execute('PRAGMA user_version=3')

SCHEMA = '''
CREATE TABLE IF NOT EXISTS departments(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS technicians(id TEXT PRIMARY KEY, name TEXT NOT NULL, department_id TEXT NOT NULL REFERENCES departments(id));
CREATE TABLE IF NOT EXISTS machines(id TEXT PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL, location TEXT NOT NULL, department_id TEXT NOT NULL REFERENCES departments(id), status TEXT NOT NULL, technician_id TEXT NOT NULL REFERENCES technicians(id), synthetic INTEGER NOT NULL DEFAULT 1 CHECK(synthetic=1));
CREATE TABLE IF NOT EXISTS maintenance_records(id TEXT PRIMARY KEY, machine_id TEXT NOT NULL REFERENCES machines(id), technician_id TEXT NOT NULL REFERENCES technicians(id), performed_at TEXT NOT NULL, symptoms TEXT NOT NULL, notes TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS incidents(id TEXT PRIMARY KEY, machine_id TEXT NOT NULL REFERENCES machines(id), reporter_id TEXT NOT NULL, symptoms TEXT NOT NULL, original_report TEXT NOT NULL, language TEXT NOT NULL, severity INTEGER NOT NULL CHECK(severity BETWEEN 1 AND 5), status TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, technician_id TEXT REFERENCES technicians(id), resolution TEXT);
CREATE TABLE IF NOT EXISTS work_orders(id TEXT PRIMARY KEY, incident_id TEXT NOT NULL UNIQUE REFERENCES incidents(id), machine_id TEXT NOT NULL REFERENCES machines(id), technician_id TEXT REFERENCES technicians(id), status TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS approvals(id TEXT PRIMARY KEY, incident_id TEXT NOT NULL UNIQUE REFERENCES incidents(id), supervisor_id TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS knowledge_documents(id TEXT PRIMARY KEY, title TEXT NOT NULL, machine_type TEXT NOT NULL, content TEXT NOT NULL, provenance TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_logs(id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, action TEXT NOT NULL, target_id TEXT NOT NULL, created_at TEXT NOT NULL, details TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS idempotency_keys(key TEXT PRIMARY KEY, actor_id TEXT NOT NULL, fingerprint TEXT NOT NULL, incident_id TEXT NOT NULL REFERENCES incidents(id));
CREATE TABLE IF NOT EXISTS transition_keys(key TEXT PRIMARY KEY, actor_id TEXT NOT NULL, fingerprint TEXT NOT NULL, incident_id TEXT NOT NULL REFERENCES incidents(id), response TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS proposals(id TEXT NOT NULL, version INTEGER NOT NULL, incident_id TEXT NOT NULL REFERENCES incidents(id), machine_id TEXT NOT NULL REFERENCES machines(id), action TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('active','superseded','rejected')), PRIMARY KEY(id,version));
CREATE TABLE IF NOT EXISTS report_confirmations(draft_id TEXT PRIMARY KEY, actor_id TEXT NOT NULL, fingerprint TEXT NOT NULL, incident_id TEXT NOT NULL REFERENCES incidents(id));
CREATE TABLE IF NOT EXISTS proposal_keys(key TEXT PRIMARY KEY, actor_id TEXT NOT NULL, fingerprint TEXT NOT NULL, proposal_id TEXT NOT NULL, proposal_version INTEGER NOT NULL, FOREIGN KEY(proposal_id,proposal_version) REFERENCES proposals(id,version));
'''
