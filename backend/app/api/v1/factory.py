import os
from pathlib import Path
from typing import Annotated
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from app.domain import IncidentCreate, IncidentConfirmation, ProposalCreate, Role, Transition, User
from app.services import Service, rows
from app.storage import SQLiteDatabase
from app.agent import AgentEngine, ChatRequest, ChatResponse
from app.duplicate_radar import DuplicateRadar
from app.voice import MAX_BYTES, configured_provider, validate_wav
from app.enterprise_knowledge import KnowledgeResult, retrieve_for_incident

router = APIRouter(tags=['synthetic factory'])
database = SQLiteDatabase(Path(os.getenv('FACTORYVOICE_DB', 'factoryvoice.db')).resolve())
service = Service(database)
agent_engine = AgentEngine(service)

def identity(x_demo_identity: Annotated[str | None, Header()] = None) -> User:
    if os.getenv('FACTORYVOICE_ENV') != 'development' or os.getenv('FACTORYVOICE_DEMO_IDENTITIES') != 'enabled':
        raise HTTPException(503, 'Authentication is not configured')
    if x_demo_identity == 'demo-worker': return User(id='demo-worker', role=Role.WORKER)
    if x_demo_identity == 'demo-supervisor': return User(id='demo-supervisor', role=Role.SUPERVISOR)
    if x_demo_identity in {f't{i}' for i in range(1, 11)}: return User(id=x_demo_identity, role=Role.TECHNICIAN)
    raise HTTPException(401, 'Unknown demo identity')

@router.post('/agent/chat', response_model=ChatResponse)
async def agent_chat(payload: ChatRequest, user: User = Depends(identity)) -> ChatResponse:
    return await agent_engine.chat(user, payload)

@router.post('/voice/transcribe')
async def transcribe_voice(request: Request, user: User = Depends(identity), language: str = Query('en', pattern='^(en|hi|mr)$'),
                           x_synthetic_demo: Annotated[str | None, Header()] = None) -> dict:
    if user.role != Role.WORKER:
        raise HTTPException(403, 'Worker role required')
    if x_synthetic_demo != 'true':
        raise HTTPException(403, 'Only explicitly confirmed synthetic demo audio is allowed')
    if request.headers.get('content-type', '').split(';')[0].strip().lower() not in ('audio/wav', 'audio/x-wav'):
        raise HTTPException(415, 'Expected audio/wav')
    audio = bytearray()
    async for chunk in request.stream():
        audio.extend(chunk)
        if len(audio) > MAX_BYTES:
            raise HTTPException(413, 'Audio exceeds size limit')
    duration = validate_wav(bytes(audio))
    result = await configured_provider().transcribe(bytes(audio), language)
    return {'transcript': result.text, 'provider': result.provider, 'simulated': result.simulated,
            'duration_seconds': round(duration, 2), 'next_action': 'review_and_edit'}

@router.post('/agent/confirm-incident', status_code=201)
async def confirm_agent_incident(payload: IncidentConfirmation, idempotency_key: Annotated[str, Header(min_length=1, max_length=128)], user: User = Depends(identity)) -> dict:
    return agent_engine.confirm_incident(user, payload, idempotency_key)

@router.get('/machines')
def machines(user: User = Depends(identity), limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)) -> dict:
    return {'items': service.list('machines', limit, offset, user), 'limit': limit, 'offset': offset, 'synthetic': True}

@router.get('/machines/{machine_id}')
def machine(machine_id: str, user: User = Depends(identity)) -> dict:
    return service.machine(machine_id)

@router.get('/machines/{machine_id}/memory')
def memory(machine_id: str, user: User = Depends(identity)) -> dict:
    if user.role != Role.SUPERVISOR: raise HTTPException(403, 'Supervisor required')
    return service.memory(machine_id)

@router.get('/incidents')
def incidents(user: User = Depends(identity), limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)) -> dict:
    return {'items': service.list('incidents', limit, offset, user), 'limit': limit, 'offset': offset}

@router.post('/incidents', status_code=201)
def create_incident(payload: IncidentCreate, idempotency_key: Annotated[str, Header(min_length=1, max_length=128)], user: User = Depends(identity)) -> dict:
    return service.create_incident(user, payload, idempotency_key)

@router.get('/incidents/{incident_id}')
def incident(incident_id: str, user: User = Depends(identity)) -> dict:
    with database.transaction() as db:
        result = rows(db, 'SELECT * FROM incidents WHERE id=?', (incident_id,))
    if not result: raise HTTPException(404, 'Incident not found')
    item = result[0]
    if user.role == Role.WORKER and item['reporter_id'] != user.id or user.role == Role.TECHNICIAN and item['technician_id'] != user.id: raise HTTPException(403, 'Forbidden')
    return item

@router.get('/incidents/{incident_id}/supervisor-context')
def supervisor_context(incident_id: str, user: User = Depends(identity)) -> dict:
    return service.supervisor_context(user, incident_id)

@router.get('/incidents/{incident_id}/knowledge', response_model=KnowledgeResult)
async def incident_knowledge(incident_id: str, user: User = Depends(identity)) -> KnowledgeResult:
    return await retrieve_for_incident(user, incident_id, service)

@router.post('/incidents/{incident_id}/transition')
def transition(incident_id: str, change: Transition, idempotency_key: Annotated[str | None, Header(max_length=128)] = None, user: User = Depends(identity)) -> dict:
    return service.transition(user, incident_id, change, idempotency_key)

@router.post('/incidents/{incident_id}/proposals', status_code=201)
def proposal(incident_id: str, payload: ProposalCreate, idempotency_key: Annotated[str, Header(min_length=1, max_length=128)], user: User = Depends(identity)) -> dict:
    return service.propose(user, incident_id, payload.action, idempotency_key, payload.machine_id)

@router.get('/incidents/{incident_id}/proposals/{proposal_id}')
def get_proposal(incident_id: str, proposal_id: str, user: User = Depends(identity)) -> dict:
    if user.role != Role.SUPERVISOR: raise HTTPException(403, 'Supervisor required')
    with database.transaction() as db:
        result = rows(db, 'SELECT * FROM proposals WHERE incident_id=? AND id=?', (incident_id, proposal_id))
    if not result: raise HTTPException(404, 'Proposal not found')
    return result[0]

@router.get('/incidents/{incident_id}/duplicates')
async def duplicates(incident_id: str, user: User = Depends(identity)) -> dict:
    items = await DuplicateRadar(service, time_window_days=int(os.getenv('FACTORYVOICE_DUPLICATE_WINDOW_DAYS', '30'))).search_incident(user, incident_id)
    return {'items': [item for item in items if item['category'] == 'active_duplicate']}

@router.get('/technicians')
def technicians(user: User = Depends(identity), limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)) -> dict:
    if user.role != Role.SUPERVISOR: raise HTTPException(403, 'Supervisor required')
    return {'items': service.list('technicians', limit, offset, user), 'limit': limit, 'offset': offset}

@router.get('/work-orders')
def work_orders(user: User = Depends(identity), limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)) -> dict:
    return {'items': service.list('work_orders', limit, offset, user), 'limit': limit, 'offset': offset}

@router.get('/work-orders/{work_order_id}/technician-context')
def technician_work_order(work_order_id: str, user: User = Depends(identity)) -> dict:
    return service.technician_work_order(user, work_order_id)

@router.get('/dashboard/summary')
def summary(user: User = Depends(identity)) -> dict:
    if user.role != Role.SUPERVISOR: raise HTTPException(403, 'Supervisor required')
    with database.transaction() as db:
        return {'synthetic': True, 'machines': db.execute('SELECT count(*) FROM machines').fetchone()[0], 'incidents': db.execute('SELECT count(*) FROM incidents').fetchone()[0], 'work_orders': db.execute('SELECT count(*) FROM work_orders').fetchone()[0]}
