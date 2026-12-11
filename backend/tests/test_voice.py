import io
import asyncio
import wave

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.agent import AgentEngine
from app.api.v1 import factory
from app.main import app
from app.seed import seed
from app.services import Service
from app.storage import SQLiteDatabase
from app.voice import GeminiVoiceProvider, LocalWhisperVoiceProvider, MockVoiceProvider, gemini_error, validate_wav


def audio(seconds=0.1, channels=1, width=2, rate=16000):
    output = io.BytesIO()
    with wave.open(output, 'wb') as stream:
        stream.setnchannels(channels)
        stream.setsampwidth(width)
        stream.setframerate(rate)
        stream.writeframes(b'\0' * int(seconds * rate * channels * width))
    return output.getvalue()


@pytest.fixture
def client(tmp_path, monkeypatch):
    database = SQLiteDatabase(tmp_path / 'voice.db')
    seed(database)
    async def model(*_args): return '{}'
    monkeypatch.setattr(factory, 'agent_engine', AgentEngine(Service(database), model))
    monkeypatch.setenv('FACTORYVOICE_ENV', 'development')
    monkeypatch.setenv('FACTORYVOICE_DEMO_IDENTITIES', 'enabled')
    monkeypatch.setenv('FACTORYVOICE_VOICE_PROVIDER', 'mock')
    with TestClient(app) as test_client:
        yield test_client, database


HEADERS = {'X-Demo-Identity': 'demo-worker', 'X-Synthetic-Demo': 'true', 'Content-Type': 'audio/wav'}
CHAT_HEADERS = {'X-Demo-Identity': 'demo-worker'}


def test_wav_validation():
    assert validate_wav(audio()) == pytest.approx(.1)
    for invalid in (b'not wav', audio(channels=2), audio(width=1), audio(seconds=31)):
        with pytest.raises(HTTPException) as error: validate_wav(invalid)
        assert error.value.status_code == 422
    with pytest.raises(HTTPException) as error: validate_wav(b'x' * 3_000_001)
    assert error.value.status_code == 413


@pytest.mark.parametrize('language,fragment', [('en', 'm1'), ('hi', 'm2'), ('mr', 'आवाज')])
def test_mock_transcription_is_labeled(client, language, fragment):
    http, _ = client
    response = http.post(f'/api/v1/voice/transcribe?language={language}', headers=HEADERS, content=audio())
    assert response.status_code == 200
    assert response.json()['simulated'] is True and fragment in response.json()['transcript']


def test_voice_security_and_format(client, monkeypatch):
    http, _ = client
    assert http.post('/api/v1/voice/transcribe', headers={**HEADERS, 'X-Demo-Identity': 't1'}, content=audio()).status_code == 403
    assert http.post('/api/v1/voice/transcribe', headers={**HEADERS, 'X-Synthetic-Demo': 'false'}, content=audio()).status_code == 403
    assert http.post('/api/v1/voice/transcribe', headers={**HEADERS, 'Content-Type': 'audio/webm'}, content=audio()).status_code == 415
    assert http.post('/api/v1/voice/transcribe', headers=HEADERS, content=b'x' * 3_000_001).status_code == 413
    monkeypatch.setenv('FACTORYVOICE_VOICE_PROVIDER', 'disabled')
    assert http.post('/api/v1/voice/transcribe', headers=HEADERS, content=audio()).status_code == 503


def test_voice_transcript_review_and_session_isolation(client):
    http, database = client
    transcript = http.post('/api/v1/voice/transcribe?language=mr', headers=HEADERS, content=audio()).json()['transcript']
    with database.transaction() as db: before = db.execute('SELECT count(*) FROM incidents').fetchone()[0]
    draft = http.post('/api/v1/agent/chat', headers=CHAT_HEADERS, json={'message': transcript, 'language': 'mr'}).json()
    assert draft['clarification_required']
    followup = http.post('/api/v1/agent/chat', headers=CHAT_HEADERS, json={'message': 'm1 मोटर', 'session_id': draft['session_id'], 'language': 'mr'}).json()
    assert followup['machine_id'] == 'm1' and followup['original_report'] == transcript
    assert followup['confirmation_required']
    assert http.post('/api/v1/agent/chat', headers={'X-Demo-Identity': 'demo-supervisor'}, json={'message': 'm1', 'session_id': draft['session_id']}).status_code == 404
    with database.transaction() as db: assert db.execute('SELECT count(*) FROM incidents').fetchone()[0] == before
    typed = http.post('/api/v1/agent/chat', headers=CHAT_HEADERS, json={'message': 'm2 noise'})
    assert typed.status_code == 200 and typed.json()['machine_id'] == 'm2'


def test_provider_failure_and_cleanup(client, monkeypatch):
    http, _ = client
    class Failing:
        async def transcribe(self, audio, language):
            raise HTTPException(504, 'Voice provider timed out')
    monkeypatch.setattr(factory, 'configured_provider', lambda: Failing())
    assert http.post('/api/v1/voice/transcribe', headers=HEADERS, content=audio()).status_code == 504


@pytest.mark.parametrize('provider', [MockVoiceProvider(), GeminiVoiceProvider()])
def test_provider_receives_no_audio_before_validation(client, monkeypatch, provider):
    http, _ = client
    monkeypatch.setattr(factory, 'configured_provider', lambda: provider)
    assert http.post('/api/v1/voice/transcribe', headers=HEADERS, content=b'bad').status_code == 422


def test_gemini_client_closes_on_provider_failure(monkeypatch):
    from google import genai
    monkeypatch.setenv('FACTORYVOICE_ALLOW_EXTERNAL_VOICE', 'synthetic-only')
    monkeypatch.setenv('GOOGLE_API_KEY', 'test-only-not-a-real-key')
    class FakeClient:
        closed = False
        def __init__(self, **kwargs): self.aio = self; self.models = self
        async def __aenter__(self): return self
        async def __aexit__(self, *args): self.closed = True
        async def generate_content(self, **kwargs): raise RuntimeError('simulated failure')
    fake = FakeClient()
    monkeypatch.setattr(genai, 'Client', lambda **kwargs: fake)
    with pytest.raises(HTTPException) as error:
        asyncio.run(GeminiVoiceProvider().transcribe(audio(), 'en'))
    assert error.value.status_code == 502 and fake.closed


def test_gemini_timeout_closes_client(monkeypatch):
    from google import genai
    from app import voice
    monkeypatch.setenv('FACTORYVOICE_ALLOW_EXTERNAL_VOICE', 'synthetic-only')
    monkeypatch.setenv('GOOGLE_API_KEY', 'test-only-not-a-real-key')
    class FakeClient:
        closed = False
        def __init__(self): self.aio = self; self.models = self
        async def __aenter__(self): return self
        async def __aexit__(self, *args): self.closed = True
        async def generate_content(self, **kwargs): return None
    async def timeout(coro, timeout):
        coro.close()
        raise asyncio.TimeoutError()
    fake = FakeClient()
    monkeypatch.setattr(genai, 'Client', lambda **kwargs: fake)
    monkeypatch.setattr(voice.asyncio, 'wait_for', timeout)
    with pytest.raises(HTTPException) as error:
        asyncio.run(GeminiVoiceProvider().transcribe(audio(), 'en'))
    assert error.value.status_code == 504 and fake.closed


@pytest.mark.parametrize('code,status,fragment', [
    (401, 502, 'authentication'), (403, 502, 'permission'), (404, 502, 'model'),
    (400, 502, 'invalid'), (429, 503, 'quota'), (504, 504, 'timed out'),
    (500, 502, 'cause unavailable'),
])
def test_gemini_errors_are_classified_without_leaking_details(code, status, fragment):
    class ProviderError(Exception):
        pass
    error = ProviderError('secret-provider-detail')
    error.code = code
    result = gemini_error(error)
    assert result.status_code == status and fragment in result.detail
    assert 'secret-provider-detail' not in result.detail


def test_local_whisper_uses_in_memory_audio_and_returns_reviewable_result(client, monkeypatch):
    from app import voice
    class Segment:
        text = ' Machine M1 has vibration. '
    class FakeModel:
        def transcribe(self, source, **kwargs):
            assert isinstance(source, io.BytesIO) and source.read(4) == b'RIFF'
            assert kwargs['language'] == 'en'
            return iter([Segment()]), None
    monkeypatch.setenv('FACTORYVOICE_VOICE_PROVIDER', 'local-whisper')
    monkeypatch.setattr(voice, '_whisper_model', lambda *_args: FakeModel())
    http, _ = client
    response = http.post('/api/v1/voice/transcribe?language=en', headers=HEADERS, content=audio())
    assert response.status_code == 200
    assert response.json()['transcript'] == 'Machine M1 has vibration.'
    assert response.json()['provider'] == 'local-whisper:base'
    assert response.json()['simulated'] is False and response.json()['next_action'] == 'review_and_edit'


def test_local_whisper_missing_model_fails_safely(monkeypatch):
    from app import voice
    def missing(*_args): raise RuntimeError('sensitive-path')
    monkeypatch.setattr(voice, '_whisper_model', missing)
    with pytest.raises(HTTPException) as error:
        asyncio.run(LocalWhisperVoiceProvider().transcribe(audio(), 'en'))
    assert error.value.status_code == 503 and 'sensitive-path' not in error.value.detail
