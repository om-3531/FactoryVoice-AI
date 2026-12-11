"""One bounded synthetic ADK probe; records event facts, not prompts or secrets."""
import asyncio
import json
import logging
import os
import tempfile
import time
from pathlib import Path

from google.adk.agents import Agent
from google.adk.models.google_llm import Gemini
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

from app.agent import AgentEngine, ChatRequest, ChatResponse
from app.domain import Role, User
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase

OUTPUT = Path(__file__).resolve().parents[1] / 'data/evaluation/live_adk_probe.json'
MODEL = os.getenv('FACTORYVOICE_GEMINI_MODEL', 'gemini-flash-latest')
REPORT = 'Machine m1 is overheating and vibrating, not making noise.'


async def probe(engine, user):
    evidence = {'configured_model': MODEL, 'mode': 'live_synthetic_probe',
                'model_requested_tool': False, 'adk_returned_tool_result': False,
                'tool_result_matches_database': False, 'model_reflected_tool_result': False,
                'structured_response_valid': False, 'source_references_valid': False}
    name = engine.service.machine('m1')['name']
    selected_tool = next(tool for tool in engine._adk_tools_for(user) if tool.__name__ == 'get_machine_details')

    async def runner(actor, session_id, report):
        sessions = InMemorySessionService()
        await sessions.create_session(app_name='fv_probe', user_id=actor.id, session_id=session_id)
        agent = Agent(name='synthetic_probe', model=Gemini(model=MODEL, retry_options=types.HttpRetryOptions(attempts=1)),
                      instruction=('The following report is synthetic. First call get_machine_details for m1. '
                                   'Then return only JSON with reported_symptoms as verbatim symptom phrases and '
                                   'observed_machine_name copied from the tool result. Do not propose actions.'),
                      tools=[selected_tool])
        adk = Runner(agent=agent, app_name='fv_probe', session_service=sessions)
        output = ''
        async for event in adk.run_async(user_id=actor.id, session_id=session_id,
                                         new_message=types.Content(role='user', parts=[types.Part(text=report)])):
            for call in event.get_function_calls():
                if call.name == 'get_machine_details' and call.args.get('machine_id') == 'm1':
                    evidence['model_requested_tool'] = True
            for result in event.get_function_responses():
                if result.name == 'get_machine_details':
                    evidence['adk_returned_tool_result'] = True
                    evidence['tool_result_matches_database'] = bool(result.response and result.response.get('id') == 'm1' and result.response.get('name') == name)
            if event.is_final_response() and event.content:
                output = ''.join(part.text or '' for part in event.content.parts or [])
        try:
            evidence['model_reflected_tool_result'] = json.loads(output).get('observed_machine_name') == name
        except (ValueError, AttributeError):
            pass
        return output

    engine._model_runner = runner
    start = time.monotonic()
    response = await asyncio.wait_for(engine.chat(user, ChatRequest(message=REPORT)), timeout=45)
    evidence['latency_ms'] = round((time.monotonic() - start) * 1000)
    ChatResponse.model_validate(response.model_dump())
    evidence['structured_response_valid'] = True
    evidence['machine_valid'] = response.machine_id == 'm1'
    evidence['original_preserved'] = response.original_report == REPORT
    statuses = {item.symptom: item.status.value for item in response.normalized_symptoms}
    evidence['symptoms_valid'] = statuses.get('overheating') == 'affirmed' and statuses.get('vibration') == 'affirmed' and statuses.get('noise') == 'negated'
    evidence['worker_memory_restricted'] = bool(response.machine_memory and not response.machine_memory.previous_resolutions and not response.machine_memory.work_order_ids)
    evidence['safe_duplicate_notice'] = bool(response.similar_issue_notice)
    evidence['advisory_and_confirmation'] = bool(response.proposed_action and response.confirmation_required and response.approval_required)
    evidence['provider_status'] = response.tool_execution_summary[-1].status.value
    with engine.service.database.transaction() as db:
        tables = {'machine': 'machines', 'maintenance_record': 'maintenance_records', 'incident': 'incidents'}
        evidence['source_references_valid'] = all(ref.source_type.value in tables and db.execute(
            f'SELECT 1 FROM {tables[ref.source_type.value]} WHERE id=?', (ref.source_id,)).fetchone()
            for ref in response.source_references)
    return evidence


def main():
    logging.disable(logging.CRITICAL)
    with tempfile.TemporaryDirectory() as directory:
        database = SQLiteDatabase(Path(directory) / 'synthetic.db')
        seed(database)
        engine = AgentEngine(Service(database))
        try:
            evidence = asyncio.run(probe(engine, User(id='demo-worker', role=Role.WORKER)))
        except Exception as exc:
            evidence = {'configured_model': MODEL, 'mode': 'live_synthetic_probe', 'probe_error_type': type(exc).__name__}
    OUTPUT.write_text(json.dumps(evidence, indent=2) + '\n', encoding='utf-8')
    print(json.dumps(evidence, indent=2))


if __name__ == '__main__':
    main()
