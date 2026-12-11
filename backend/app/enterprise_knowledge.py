"""Local, read-only synthetic knowledge foundation. No cloud adapter is implemented."""
from __future__ import annotations

import asyncio
import os
from typing import Literal, Protocol

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field

from app.domain import Role, User
from app.services import Service


class DocumentReference(BaseModel):
    model_config = ConfigDict(extra='forbid', frozen=True)
    document_id: str = Field(pattern=r'^fv-demo-[a-z0-9-]+$', max_length=80)
    title: str = Field(min_length=1, max_length=160)
    version: str = Field(pattern=r'^\d+\.\d+$')
    source: Literal['FactoryVoice synthetic demonstration']
    synthetic: Literal[True]
    content: str = Field(min_length=1, max_length=1000)
    machine_ids: tuple[Literal['m1', 'm2'], ...] = ()


DOCUMENTS: tuple[DocumentReference, ...] = tuple(DocumentReference(**item) for item in [
    {'document_id':'fv-demo-m1-profile','title':'M1 synthetic equipment profile','version':'1.0','source':'FactoryVoice synthetic demonstration','synthetic':True,'machine_ids':('m1',),'content':'Demonstration only: m1 is the synthetic motor in the local machine registry. Consult the registry for its current record.'},
    {'document_id':'fv-demo-m2-profile','title':'M2 synthetic equipment profile','version':'1.0','source':'FactoryVoice synthetic demonstration','synthetic':True,'machine_ids':('m2',),'content':'Demonstration only: m2 is the synthetic conveyor in the local machine registry. Consult the registry for its current record.'},
    {'document_id':'fv-demo-reporting','title':'Synthetic incident reporting workflow','version':'1.0','source':'FactoryVoice synthetic demonstration','synthetic':True,'content':'Demonstration workflow: a worker reviews a draft and explicitly confirms incident submission.'},
    {'document_id':'fv-demo-approval','title':'Synthetic supervisor approval workflow','version':'1.0','source':'FactoryVoice synthetic demonstration','synthetic':True,'content':'Demonstration workflow: a supervisor reviews a proposal and explicitly approves or rejects it.'},
    {'document_id':'fv-demo-resolution','title':'Synthetic technician resolution workflow','version':'1.0','source':'FactoryVoice synthetic demonstration','synthetic':True,'content':'Demonstration workflow: the assigned technician records resolution notes after starting work.'},
])
CATALOG = {document.document_id: document for document in DOCUMENTS}


class KnowledgeProvider(Protocol):
    async def search(self, machine_id: str) -> list[DocumentReference]: ...


class MockKnowledgeProvider:
    """Deterministic local catalog; no network requests or enterprise access."""
    async def search(self, machine_id: str) -> list[DocumentReference]:
        return [doc for doc in DOCUMENTS if not doc.machine_ids or machine_id in doc.machine_ids]


class KnowledgeResult(BaseModel):
    status: Literal['success', 'unavailable']
    provider: Literal['mock', 'disabled', 'unavailable']
    simulated: bool
    documents: list[DocumentReference] = Field(default_factory=list)
    notice: str


async def retrieve_for_incident(user: User, incident_id: str, service: Service,
                                provider: KnowledgeProvider | None = None, timeout: float = 2.0) -> KnowledgeResult:
    """Authorize before retrieval, and accept only exact local catalog references."""
    if user.role != Role.SUPERVISOR:
        raise HTTPException(403, 'Supervisor required')
    with service.database.transaction() as db:
        incident = db.execute('SELECT machine_id FROM incidents WHERE id=?', (incident_id,)).fetchone()
    if not incident:
        raise HTTPException(404, 'Incident not found')
    mode = os.getenv('FACTORYVOICE_KNOWLEDGE_PROVIDER', 'disabled')
    if provider is None:
        if mode == 'disabled':
            return KnowledgeResult(status='unavailable', provider='disabled', simulated=False, notice='Knowledge retrieval is disabled.')
        if mode != 'mock' or os.getenv('FACTORYVOICE_ENV') != 'development':
            return KnowledgeResult(status='unavailable', provider='unavailable', simulated=False, notice='Knowledge provider unavailable; no enterprise adapter is configured.')
        provider = MockKnowledgeProvider()
    machine_id = incident['machine_id']
    try:
        candidates = await asyncio.wait_for(provider.search(machine_id), timeout=timeout)
        validated = [DocumentReference.model_validate(item) for item in candidates]
        if any(item.document_id not in CATALOG or item != CATALOG[item.document_id] or (item.machine_ids and machine_id not in item.machine_ids) for item in validated):
            raise ValueError('Unrecognized source reference')
        if len({item.document_id for item in validated}) != len(validated):
            raise ValueError('Duplicate source reference')
    except Exception:
        return KnowledgeResult(status='unavailable', provider='unavailable', simulated=False, notice='Knowledge retrieval failed or returned invalid sources.')
    return KnowledgeResult(status='success', provider='mock', simulated=True, documents=validated,
                           notice='Simulated local documents; not Gemini Enterprise or approved safety guidance.')
