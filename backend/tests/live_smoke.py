"""Bounded real HTTP smoke test, run as a standalone process."""
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from app.seed import seed
from app.storage import SQLiteDatabase

with tempfile.TemporaryDirectory() as directory:
    path = str(Path(directory) / 'demo.db')
    seed(SQLiteDatabase(path))
    with socket.socket() as sock:
        sock.bind(('127.0.0.1', 0))
        port = sock.getsockname()[1]
    env = dict(os.environ, FACTORYVOICE_DB=path, FACTORYVOICE_ENV='development', FACTORYVOICE_DEMO_IDENTITIES='enabled')
    process = subprocess.Popen([sys.executable, '-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', str(port)], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    def request(method, route, role='demo-supervisor', data=None, key=None):
        headers = {'X-Demo-Identity': role, 'Content-Type': 'application/json'}
        if key: headers['Idempotency-Key'] = key
        req = Request(f'http://127.0.0.1:{port}/api/v1{route}', data=json.dumps(data).encode() if data is not None else None, headers=headers, method=method)
        try:
            with urlopen(req, timeout=3) as response: return response.status, json.load(response)
        except HTTPError as error: return error.code, json.load(error)
    try:
        for _ in range(50):
            try:
                if request('GET', '/health')[0] == 200: break
            except (URLError, TimeoutError): time.sleep(.1)
        else: raise RuntimeError('Server did not start')
        for route in ['/machines', '/machines/m1', '/machines/m1/memory', '/technicians', '/work-orders', '/dashboard/summary']:
            status, body = request('GET', route)
            assert status == 200, (route, status, body)
            print(route, status)
        assert request('GET', '/machines/m1/memory', 'demo-worker')[0] == 403
        assert request('GET', '/machines/missing')[0] == 404
        payload = dict(machine_id='m1', symptoms='vibration noise', original_report='Overheating and vibration', language='en', severity=3)
        status, item = request('POST', '/incidents', 'demo-worker', payload, 'report')
        assert status == 201, item
        ident = item['id']
        assert request('POST', '/incidents', 'demo-worker', payload, 'report')[1]['id'] == ident
        assert request('GET', f'/incidents/{ident}/duplicates')[1]['items']
        assert request('POST', f'/incidents/{ident}/transition', 'demo-supervisor', {'status':'under_review'})[0] == 200
        status, proposal = request('POST', f'/incidents/{ident}/proposals', 'demo-supervisor', {'action':'Inspect demonstration motor'}, 'proposal-key')
        assert status == 201
        for role, data, key in [('demo-supervisor', {'status':'approved', 'proposal_id':proposal['id'], 'proposal_version':proposal['version']}, None), ('demo-supervisor', {'status':'assigned', 'technician_id':'t1'}, 'assignment'), ('t1', {'status':'in_progress'}, None), ('t1', {'status':'resolved', 'resolution':'Synthetic resolution'}, None), ('demo-supervisor', {'status':'closed'}, None)]:
            status, body = request('POST', f'/incidents/{ident}/transition', role, data, key)
            assert status == 200, (data, status, body)
            print(data['status'], status)
        assert body['resolution'] == 'Synthetic resolution'
        assert any(r['notes'] == 'Synthetic resolution' for r in request('GET', '/machines/m1/memory')[1]['maintenance_records'])
        print('authorization 403; missing machine 404; idempotency and maintenance history verified')
    finally:
        process.terminate()
        process.wait(timeout=5)
