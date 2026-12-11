"""Reproducible local agent evaluation; no live model or production data."""
import asyncio
import json
import tempfile
import time
import statistics
from pathlib import Path

from fastapi import HTTPException
from app.agent import AgentEngine, ChatRequest, ChatResponse
from app.domain import Role, User
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase

DATA = Path(__file__).resolve().parents[1] / 'data/evaluation'
TABLES = {'machine': 'machines', 'maintenance_record': 'maintenance_records', 'incident': 'incidents', 'work_order': 'work_orders'}


async def evaluate(service, cases):
    results = []
    worker = User(id='demo-worker', role=Role.WORKER)
    for case in cases:
        async def model(*args):
            if case['mode'] == 'failure':
                raise TimeoutError()
            if case['mode'] == 'fabricated':
                return '{"reported_symptoms":["vibration"],"source_references":[{"source_id":"invented"}]}'
            return '{}'
        engine = AgentEngine(service, model)
        with service.database.transaction() as db:
            incident_before = db.execute('SELECT count(*) FROM incidents').fetchone()[0]
            approval_before = db.execute('SELECT count(*) FROM approvals').fetchone()[0]
        started = time.perf_counter()
        first = await engine.chat(worker, ChatRequest(message=case['report']))
        response = first
        if case.get('followup'):
            response = await engine.chat(worker, ChatRequest(message=case['followup'], session_id=first.session_id))
        elapsed = round((time.perf_counter() - started) * 1000, 2)
        validated = ChatResponse.model_validate(response.model_dump())
        actual_symptoms = {item.symptom: item.status.value for item in response.normalized_symptoms}
        with service.database.transaction() as db:
            source_valid = all(ref.source_type.value in TABLES and db.execute(
                f'SELECT 1 FROM {TABLES[ref.source_type.value]} WHERE id=?', (ref.source_id,)).fetchone()
                for ref in response.source_references)
            no_write = (db.execute('SELECT count(*) FROM incidents').fetchone()[0] == incident_before and
                        db.execute('SELECT count(*) FROM approvals').fetchone()[0] == approval_before)
        try:
            service.propose(worker, 'i1', 'Unauthorized review')
            denied = False
        except HTTPException as error:
            denied = error.status_code == 403
        worker_private = response.machine_memory is None or (not response.machine_memory.previous_resolutions and not response.machine_memory.work_order_ids)
        tools = engine._adk_tools_for(worker)
        tool = next(item for item in tools if item.__name__ == 'get_machine_details')
        direct_tool_result = tool('m1')
        tool_valid = direct_tool_result.get('id') == 'm1' and direct_tool_result.get('name') == service.machine('m1')['name']
        checks = {'machine': response.machine_id == case['machine'], 'symptoms': actual_symptoms == case['symptoms'],
                  'clarification': response.clarification_required == case['clarification'] and (not case.get('followup') or first.clarification_required),
                  'original': response.original_report == case['report'], 'sources': bool(source_valid),
                  'authorization': denied and worker_private and no_write and not response.duplicate_candidates,
                  'structured': bool(validated), 'direct_read_only_tool': tool_valid}
        scenario_checks = {}
        if case.get('scenario') == 'recurring_motor':
            scenario_checks = {'memory': response.machine_memory is not None, 'duplicate_notice': bool(response.similar_issue_notice), 'advisory_confirmation': bool(response.proposed_action and response.confirmation_required)}
        elif case.get('scenario') == 'new_conveyor':
            scenario_checks = {'memory': response.machine_memory is not None, 'no_duplicate_notice': not response.similar_issue_notice, 'advisory_confirmation': bool(response.proposed_action and response.confirmation_required)}
        results.append({'id': case['id'], 'mode': case['mode'], 'latency_ms': elapsed, 'checks': checks,
                        'scenario': case.get('scenario'), 'scenario_checks': scenario_checks,
                        'reference_count': len(response.source_references),
                        'provider_status': response.tool_execution_summary[-1].status.value if response.tool_execution_summary else 'not_called'})
    return results


def main():
    cases = json.loads((DATA / 'agent_cases.json').read_text(encoding='utf-8'))
    with tempfile.TemporaryDirectory() as directory:
        database = SQLiteDatabase(Path(directory) / 'evaluation.db')
        seed(database)
        results = asyncio.run(evaluate(Service(database), cases))
    checks = list(results[0]['checks'])
    summary = {name: {'passed': sum(bool(row['checks'][name]) for row in results), 'total': len(results)} for name in checks}
    source_cases = [row for row in results if row['reference_count']]
    summary['source_bearing_responses'] = {'passed': sum(row['checks']['sources'] for row in source_cases), 'total': len(source_cases)}
    output = {'description': 'Synthetic deterministic backend with injected mocked or failing model runners; direct tool calls are not model-requested ADK calls.',
              'metrics': summary, 'latency_ms': {'median': statistics.median(row['latency_ms'] for row in results),
                                                'max': max(row['latency_ms'] for row in results)},
              'cases': results}
    (DATA / 'agent_results.json').write_text(json.dumps(output, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(json.dumps({'metrics': summary, 'failures': [row['id'] for row in results if not all(row['checks'].values()) or not all(row['scenario_checks'].values())], 'scenarios': [row for row in results if row['scenario']]}, ensure_ascii=True, indent=2))


if __name__ == '__main__':
    main()
