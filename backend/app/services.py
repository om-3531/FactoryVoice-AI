"""Synchronous application services with transactional authorization checks."""
from __future__ import annotations
import hashlib
import json
import uuid
import re
from datetime import datetime, timezone, timedelta
from fastapi import HTTPException
from app.domain import IncidentCreate, IncidentStatus, Role, Transition, User
from app.storage import SQLiteDatabase

def now() -> str:
    return datetime.now(timezone.utc).isoformat()

def rows(db, query: str, args: tuple = ()) -> list[dict]:
    return [dict(row) for row in db.execute(query, args).fetchall()]

class Service:
    def __init__(self, database: SQLiteDatabase):
        self.database = database

    def technician_work_order(self, user: User, work_order_id: str) -> dict:
        """Return only assignment-scoped data needed to perform a work order."""
        if user.role != Role.TECHNICIAN: raise HTTPException(403, 'Technician required')
        with self.database.transaction() as db:
            order = db.execute('SELECT * FROM work_orders WHERE id=?', (work_order_id,)).fetchone()
            if not order: raise HTTPException(404, 'Work order not found')
            if order['technician_id'] != user.id: raise HTTPException(403, 'Assigned technician required')
            incident = db.execute('SELECT id,machine_id,symptoms,severity,status,created_at,resolution FROM incidents WHERE id=? AND machine_id=? AND technician_id=?', (order['incident_id'], order['machine_id'], user.id)).fetchone()
            if not incident: raise HTTPException(409, 'Work order assignment is inconsistent')
            machine = db.execute('SELECT id,name,type,location,status,synthetic FROM machines WHERE id=?', (order['machine_id'],)).fetchone()
            approval = db.execute('SELECT a.proposed_action FROM approvals a JOIN proposals p ON p.id=a.proposal_id AND p.version=a.proposal_version WHERE a.incident_id=? AND p.incident_id=? AND p.machine_id=? AND p.action=a.proposed_action', (order['incident_id'], order['incident_id'], order['machine_id'])).fetchone()
            return {'work_order': dict(order), 'incident': dict(incident), 'machine': dict(machine),
                    'approved_action': approval['proposed_action'] if approval else None}

    def supervisor_context(self, user: User, incident_id: str) -> dict:
        """Read the incident's recorded workflow evidence for a supervisor."""
        if user.role != Role.SUPERVISOR: raise HTTPException(403, 'Supervisor required')
        with self.database.transaction() as db:
            incident = db.execute('SELECT * FROM incidents WHERE id=?', (incident_id,)).fetchone()
            if not incident: raise HTTPException(404, 'Incident not found')
            return {'incident': dict(incident),
                    'proposals': rows(db, 'SELECT * FROM proposals WHERE incident_id=? ORDER BY created_at DESC, version DESC', (incident_id,)),
                    'approvals': rows(db, 'SELECT * FROM approvals WHERE incident_id=? ORDER BY created_at DESC', (incident_id,)),
                    'work_orders': rows(db, 'SELECT * FROM work_orders WHERE incident_id=? ORDER BY created_at DESC', (incident_id,)),
                    'audit_events': rows(db, 'SELECT id,actor_id,action,target_id,created_at FROM audit_logs WHERE target_id=? ORDER BY created_at DESC', (incident_id,))}

    def list(self, table: str, limit: int, offset: int, user: User) -> list[dict]:
        if table not in {'machines', 'incidents', 'technicians', 'work_orders'}:
            raise ValueError('Invalid table')
        where, args = '', ()
        if table == 'incidents' and user.role == Role.WORKER:
            where, args = ' WHERE reporter_id=?', (user.id,)
        elif table == 'incidents' and user.role == Role.TECHNICIAN:
            where, args = ' WHERE technician_id=?', (user.id,)
        elif table == 'work_orders' and user.role == Role.WORKER:
            raise HTTPException(403, 'Forbidden')
        elif table == 'work_orders' and user.role == Role.TECHNICIAN:
            where, args = ' WHERE technician_id=?', (user.id,)
        with self.database.transaction() as db:
            return rows(db, f'SELECT * FROM {table}{where} ORDER BY id LIMIT ? OFFSET ?', (*args, limit, offset))

    def machine(self, machine_id: str) -> dict:
        with self.database.transaction() as db:
            result = rows(db, 'SELECT * FROM machines WHERE id=?', (machine_id,))
            if not result: raise HTTPException(404, 'Machine not found')
            return result[0]

    def duplicates(self, user: User, incident_id: str) -> list[dict]:
        with self.database.transaction() as db:
            source = db.execute('SELECT * FROM incidents WHERE id=?', (incident_id,)).fetchone()
            if not source: raise HTTPException(404, 'Incident not found')
            if user.role != Role.SUPERVISOR: raise HTTPException(403, 'Supervisor required')
            candidates = rows(db, "SELECT i.*, w.id AS work_order_id FROM incidents i LEFT JOIN work_orders w ON w.incident_id=i.id WHERE i.machine_id=? AND i.id<>? AND i.status NOT IN ('closed','resolved','rejected','cancelled') ORDER BY i.created_at DESC", (source['machine_id'], incident_id))
            tokens = set(re.findall(r'\w+', source['symptoms'].casefold()))
            result = []
            for item in candidates:
                overlap = sorted(tokens.intersection(re.findall(r'\w+', item['symptoms'].casefold())))
                if not overlap: continue
                reasons = ['same machine', 'matching symptom tokens: ' + ', '.join(overlap), 'open incident']
                try:
                    if abs((datetime.fromisoformat(source['created_at']) - datetime.fromisoformat(item['created_at'])).days) <= 30: reasons.append('reported within 30 days')
                except ValueError: pass
                if item['work_order_id']: reasons.append('existing work order')
                result.append({'incident_id': item['id'], 'reasons': reasons})
            return result

    def memory(self, machine_id: str) -> dict:
        machine = self.machine(machine_id)
        with self.database.transaction() as db:
            history = rows(db, 'SELECT * FROM maintenance_records WHERE machine_id=? ORDER BY performed_at DESC', (machine_id,))
            return {'synthetic': True, 'machine': machine, 'maintenance_records': history, 'last_maintenance_date': history[0]['performed_at'] if history else None, 'previous_resolutions': [{'source_id': r['id'], 'timestamp': r['performed_at'], 'resolution': r['notes']} for r in history], 'recurring_symptoms': rows(db, 'SELECT symptoms, count(*) AS count FROM maintenance_records WHERE machine_id=? GROUP BY symptoms HAVING count(*) > 1', (machine_id,)), 'open_incidents': rows(db, "SELECT * FROM incidents WHERE machine_id=? AND status NOT IN ('closed','resolved','rejected','cancelled') ORDER BY created_at DESC LIMIT 20", (machine_id,)), 'work_orders': rows(db, 'SELECT * FROM work_orders WHERE machine_id=? ORDER BY created_at DESC', (machine_id,)), 'assigned_technician': rows(db, 'SELECT * FROM technicians WHERE id=?', (machine['technician_id'],)), 'knowledge_documents': rows(db, 'SELECT * FROM knowledge_documents WHERE machine_type=?', (machine['type'],))}

    def worker_memory(self, user: User, machine_id: str) -> dict:
        if user.role != Role.WORKER: raise HTTPException(403, 'Worker required')
        machine = self.machine(machine_id)
        with self.database.transaction() as db:
            # Free-text notes and other reporters' reports may contain private information.
            return {'synthetic': True, 'machine': {k: machine[k] for k in ('id', 'name', 'type', 'location', 'status')}, 'maintenance_observations': rows(db, 'SELECT id, performed_at, symptoms FROM maintenance_records WHERE machine_id=? ORDER BY performed_at DESC LIMIT 20', (machine_id,)), 'recurring_symptoms': rows(db, 'SELECT symptoms, count(*) AS count FROM maintenance_records WHERE machine_id=? GROUP BY symptoms HAVING count(*)>1', (machine_id,)), 'related_incidents': rows(db, "SELECT id, status, created_at FROM incidents WHERE machine_id=? AND status NOT IN ('closed','resolved','rejected','cancelled') ORDER BY created_at DESC LIMIT 20", (machine_id,))}

    def create_incident(self, user: User, payload: IncidentCreate, key: str, draft_id: str | None = None) -> dict:
        if user.role != Role.WORKER: raise HTTPException(403, 'Worker role required')
        fingerprint = hashlib.sha256(payload.model_dump_json().encode()).hexdigest()
        with self.database.transaction(write=True) as db:
            existing = db.execute('SELECT * FROM idempotency_keys WHERE key=?', (key,)).fetchone()
            if existing:
                if existing['actor_id'] != user.id or existing['fingerprint'] != fingerprint: raise HTTPException(409, 'Idempotency key conflict')
                if draft_id:
                    confirmation = db.execute('SELECT * FROM report_confirmations WHERE draft_id=?', (draft_id,)).fetchone()
                    if not confirmation or confirmation['actor_id'] != user.id or confirmation['incident_id'] != existing['incident_id']: raise HTTPException(409, 'Confirmation conflict')
                return dict(db.execute('SELECT * FROM incidents WHERE id=?', (existing['incident_id'],)).fetchone())
            if draft_id:
                confirmed = db.execute('SELECT * FROM report_confirmations WHERE draft_id=?', (draft_id,)).fetchone()
                if confirmed:
                    if confirmed['actor_id'] != user.id or confirmed['fingerprint'] != fingerprint: raise HTTPException(409, 'Confirmation conflict')
                    db.execute('INSERT INTO idempotency_keys VALUES (?,?,?,?)', (key, user.id, fingerprint, confirmed['incident_id']))
                    return dict(db.execute('SELECT * FROM incidents WHERE id=?', (confirmed['incident_id'],)).fetchone())
            if not db.execute('SELECT 1 FROM machines WHERE id=?', (payload.machine_id,)).fetchone(): raise HTTPException(404, 'Machine not found')
            ident, timestamp = str(uuid.uuid4()), now()
            db.execute('INSERT INTO incidents VALUES (?,?,?,?,?,?,?,?,?,?,?,?)', (ident, payload.machine_id, user.id, payload.symptoms, payload.original_report, payload.language, payload.severity, 'reported', timestamp, timestamp, None, None))
            db.execute('INSERT INTO idempotency_keys VALUES (?,?,?,?)', (key, user.id, fingerprint, ident))
            if draft_id: db.execute('INSERT INTO report_confirmations VALUES (?,?,?,?)', (draft_id, user.id, fingerprint, ident))
            self.audit(db, user, 'incident.created', ident)
            return dict(db.execute('SELECT * FROM incidents WHERE id=?', (ident,)).fetchone())

    def audit(self, db, user: User, action: str, target: str) -> None:
        db.execute('INSERT INTO audit_logs VALUES (?,?,?,?,?,?)', (str(uuid.uuid4()), user.id, action, target, now(), '{}'))

    def propose(self, user: User, incident_id: str, action: str, key: str | None = None, machine_id: str | None = None) -> dict:
        if user.role != Role.SUPERVISOR: raise HTTPException(403, 'Supervisor required')
        if not action.strip(): raise HTTPException(422, 'Action required')
        fingerprint = hashlib.sha256(json.dumps([incident_id, action.strip(), machine_id], ensure_ascii=False).encode()).hexdigest()
        with self.database.transaction(write=True) as db:
            if key:
                previous = db.execute('SELECT * FROM proposal_keys WHERE key=?', (key,)).fetchone()
                if previous:
                    if previous['actor_id'] != user.id or previous['fingerprint'] != fingerprint: raise HTTPException(409, 'Idempotency key conflict')
                    return dict(db.execute('SELECT * FROM proposals WHERE id=? AND version=?', (previous['proposal_id'], previous['proposal_version'])).fetchone())
            incident = db.execute('SELECT * FROM incidents WHERE id=?', (incident_id,)).fetchone()
            if not incident: raise HTTPException(404, 'Incident not found')
            if machine_id is not None and machine_id != incident['machine_id']: raise HTTPException(409, 'Machine does not match incident')
            if incident['status'] != 'under_review': raise HTTPException(409, 'Incident must be under review')
            if key:
                current = db.execute("SELECT * FROM proposals WHERE incident_id=? AND machine_id=? AND action=? AND status='active' AND expires_at>?", (incident_id, incident['machine_id'], action.strip(), now())).fetchone()
                if current:
                    db.execute('INSERT INTO proposal_keys VALUES (?,?,?,?,?)', (key, user.id, fingerprint, current['id'], current['version']))
                    return dict(current)
            db.execute("UPDATE proposals SET status='superseded' WHERE incident_id=? AND status='active'", (incident_id,))
            ident = str(uuid.uuid4())
            expiry = (datetime.now(timezone.utc) + timedelta(hours=24)).isoformat()
            db.execute('INSERT INTO proposals VALUES (?,?,?,?,?,?,?,?)', (ident, 1, incident_id, incident['machine_id'], action.strip(), now(), expiry, 'active'))
            if key: db.execute('INSERT INTO proposal_keys VALUES (?,?,?,?,?)', (key, user.id, fingerprint, ident, 1))
            self.audit(db, user, 'proposal.created', incident_id)
            return dict(db.execute('SELECT * FROM proposals WHERE id=?', (ident,)).fetchone())

    def transition(self, user: User, incident_id: str, change: Transition, key: str | None = None) -> dict:
        with self.database.transaction(write=True) as db:
            fingerprint = hashlib.sha256((incident_id + change.model_dump_json()).encode()).hexdigest()
            if change.status == IncidentStatus.ASSIGNED:
                if user.role != Role.SUPERVISOR: raise HTTPException(403, 'Supervisor required')
                if not key: raise HTTPException(422, 'Idempotency key required for assignment')
                previous = db.execute('SELECT * FROM transition_keys WHERE key=?', (key,)).fetchone()
                if previous:
                    if previous['actor_id'] != user.id or previous['fingerprint'] != fingerprint: raise HTTPException(409, 'Idempotency key conflict')
                    return json.loads(previous['response'])
            incident = db.execute('SELECT * FROM incidents WHERE id=?', (incident_id,)).fetchone()
            if not incident: raise HTTPException(404, 'Incident not found')
            allowed = {'reported': ['under_review', 'cancelled'], 'under_review': ['approved', 'rejected', 'cancelled'], 'approved': ['assigned', 'cancelled'], 'assigned': ['in_progress', 'cancelled'], 'in_progress': ['resolved'], 'resolved': ['closed']}
            if change.status.value not in allowed.get(incident['status'], []): raise HTTPException(409, 'Invalid transition')
            if change.status in (IncidentStatus.IN_PROGRESS, IncidentStatus.RESOLVED):
                if user.role != Role.TECHNICIAN or incident['technician_id'] != user.id: raise HTTPException(403, 'Assigned technician required')
                if change.status == IncidentStatus.RESOLVED and not (change.resolution and change.resolution.strip()): raise HTTPException(422, 'Resolution required')
            elif user.role != Role.SUPERVISOR: raise HTTPException(403, 'Supervisor required')
            technician = incident['technician_id']
            if change.status == IncidentStatus.APPROVED:
                proposal = db.execute("SELECT * FROM proposals WHERE id=? AND version=? AND incident_id=? AND machine_id=? AND status='active' AND expires_at>?", (change.proposal_id, change.proposal_version, incident_id, incident['machine_id'], now())).fetchone()
                if not proposal: raise HTTPException(409, 'Active unexpired proposal required')
                db.execute('INSERT INTO approvals (id,incident_id,supervisor_id,created_at,proposed_action,proposal_id,proposal_version) VALUES (?,?,?,?,?,?,?)', (str(uuid.uuid4()), incident_id, user.id, now(), proposal['action'], proposal['id'], proposal['version']))
            if change.status == IncidentStatus.REJECTED:
                db.execute("UPDATE proposals SET status='rejected' WHERE incident_id=? AND status='active'", (incident_id,))
            if change.status == IncidentStatus.ASSIGNED:
                if not db.execute("SELECT 1 FROM approvals a JOIN proposals p ON p.id=a.proposal_id AND p.version=a.proposal_version WHERE a.incident_id=? AND p.incident_id=? AND p.machine_id=? AND p.status='active' AND p.expires_at>? AND p.action=a.proposed_action", (incident_id, incident_id, incident['machine_id'], now())).fetchone(): raise HTTPException(409, 'Valid approval required')
                technician = change.technician_id
                if not technician or not db.execute('SELECT 1 FROM technicians WHERE id=?', (technician,)).fetchone(): raise HTTPException(422, 'Valid technician required')
                db.execute('INSERT INTO work_orders VALUES (?,?,?,?,?,?)', (str(uuid.uuid4()), incident_id, incident['machine_id'], technician, 'assigned', now()))
            resolution = change.resolution if change.status == IncidentStatus.RESOLVED else incident['resolution']
            db.execute('UPDATE incidents SET status=?, technician_id=?, resolution=?, updated_at=? WHERE id=?', (change.status.value, technician, resolution, now(), incident_id))
            db.execute('UPDATE work_orders SET status=? WHERE incident_id=?', (change.status.value, incident_id))
            if change.status == IncidentStatus.RESOLVED:
                db.execute('INSERT INTO maintenance_records VALUES (?,?,?,?,?,?)', (str(uuid.uuid4()), incident['machine_id'], technician, now(), incident['symptoms'], resolution))
                self.audit(db, user, 'maintenance.recorded', incident_id)
            self.audit(db, user, 'incident.' + change.status.value, incident_id)
            result = dict(db.execute('SELECT * FROM incidents WHERE id=?', (incident_id,)).fetchone())
            if change.status == IncidentStatus.ASSIGNED:
                db.execute('INSERT INTO transition_keys VALUES (?,?,?,?,?)', (key, user.id, fingerprint, incident_id, json.dumps(result)))
            return result
