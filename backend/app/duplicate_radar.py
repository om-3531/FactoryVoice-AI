"""Read-only, explainable duplicate suggestions over synthetic incidents."""
import asyncio
import math
import os
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Protocol

from app.domain import Role, User
from app.services import Service, rows
from app.symptoms import affirmed_concepts, extract_symptoms
from fastapi import HTTPException


class EmbeddingProvider(Protocol):
    async def embed(self, texts: list[str]) -> list[list[float]]: ...


class GeminiEmbeddings:
    """Optional batched Gemini embedding adapter; no credentials are stored here."""
    async def embed(self, texts: list[str]) -> list[list[float]]:
        from google import genai
        from google.genai import types
        async with genai.Client().aio as client:
            result = await client.models.embed_content(
                model=os.getenv('FACTORYVOICE_EMBEDDING_MODEL', 'gemini-embedding-001'),
                contents=texts, config=types.EmbedContentConfig(task_type='SEMANTIC_SIMILARITY'))
        return [list(item.values or []) for item in result.embeddings or []]


def cosine(a: list[float], b: list[float]) -> float:
    if not a or len(a) != len(b) or not all(math.isfinite(x) for x in a + b):
        raise ValueError('Invalid embeddings')
    norm = math.sqrt(sum(x*x for x in a) * sum(x*x for x in b))
    if not norm:
        raise ValueError('Zero embedding')
    return max(0.0, min(1.0, sum(x*y for x, y in zip(a, b)) / norm))


def concepts(text: str) -> set[str]:
    return affirmed_concepts(text)


def lexical_similarity(left: str, right: str) -> float:
    left_concepts, right_concepts = concepts(left), concepts(right)
    if (extract_symptoms(left) and not left_concepts) or (extract_symptoms(right) and not right_concepts):
        return 0.0
    if left_concepts or right_concepts:
        return len(left_concepts & right_concepts) / len(left_concepts | right_concepts)
    left_tokens = set(re.findall(r'[^\W_]+', left.casefold()))
    right_tokens = set(re.findall(r'[^\W_]+', right.casefold()))
    return len(left_tokens & right_tokens) / max(1, len(left_tokens | right_tokens))


@dataclass(frozen=True)
class RadarWeights:
    machine: float = 30
    symptoms: float = 40
    active: float = 20
    proximity: float = 10

    def __post_init__(self) -> None:
        if any(value < 0 for value in (self.machine, self.symptoms, self.active, self.proximity)) or sum((self.machine, self.symptoms, self.active, self.proximity)) != 100:
            raise ValueError('Radar weights must be nonnegative and total 100')


class DuplicateRadar:
    def __init__(self, service: Service, provider: EmbeddingProvider | None = None,
                 time_window_days: int = 30, timeout: float = 3.0, weights: RadarWeights = RadarWeights()):
        self.service, self.provider = service, provider
        self.time_window_days, self.timeout = max(1, time_window_days), timeout
        self.weights = weights

    async def search_incident(self, user: User, incident_id: str) -> list[dict]:
        if user.role != Role.SUPERVISOR:
            raise HTTPException(403, 'Supervisor required')
        with self.service.database.transaction() as db:
            source = db.execute('SELECT machine_id,symptoms FROM incidents WHERE id=?', (incident_id,)).fetchone()
        if source is None:
            raise HTTPException(404, 'Incident not found')
        return await self.search(user, source['machine_id'], source['symptoms'], incident_id)

    async def search(self, user: User, machine_id: str, report: str,
                     exclude_id: str | None = None) -> list[dict]:
        if user.role not in (Role.WORKER, Role.SUPERVISOR):
            return []
        self.service.machine(machine_id)
        with self.service.database.transaction() as db:
            candidates = rows(db, 'SELECT id,machine_id,symptoms,status,created_at FROM incidents WHERE machine_id=? AND id<>? ORDER BY created_at DESC LIMIT 100', (machine_id, exclude_id or ''))
        similarities = [lexical_similarity(report, item['symptoms']) for item in candidates]
        methods = ['deterministic'] * len(candidates)
        if self.provider and candidates:
            try:
                vectors = await asyncio.wait_for(self.provider.embed([report] + [item['symptoms'] for item in candidates]), self.timeout)
                if len(vectors) != len(candidates) + 1:
                    raise ValueError('Invalid embedding count')
                for index in range(len(candidates)):
                    semantic = cosine(vectors[0], vectors[index + 1])
                    if semantic > similarities[index]:
                        similarities[index], methods[index] = semantic, 'semantic'
            except (Exception, asyncio.TimeoutError):
                pass
        result = []
        for item, similarity, method in zip(candidates, similarities, methods):
            if similarity < 0.3:
                continue
            active = item['status'] not in ('closed', 'resolved', 'rejected', 'cancelled')
            try:
                date = datetime.fromisoformat(item['created_at'])
                if date.tzinfo is None:
                    date = date.replace(tzinfo=timezone.utc)
                days = abs((datetime.now(timezone.utc) - date).total_seconds()) / 86400
                proximity = max(0.0, 1 - days / self.time_window_days)
            except ValueError:
                proximity = 0.0
            score = round(self.weights.machine + self.weights.symptoms * similarity + (self.weights.active if active else 0) + self.weights.proximity * proximity, 1)
            reasons = ['same machine', f'{method} symptom similarity {similarity:.2f}', 'active incident' if active else 'historical incident', f'time proximity {proximity:.2f}']
            result.append({'incident_id': item['id'], 'machine_id': machine_id, 'matching_score': score,
                           'reasons': reasons, 'matching_reasons': reasons, 'matching_method': method,
                           'incident_status': item['status'], 'category': 'active_duplicate' if active else 'historical_pattern',
                           'recommended_action': 'Human review; continue reporting urgent issues.'})
        return sorted(result, key=lambda item: item['matching_score'], reverse=True)
