"""One synthetic-only voice probe; speech is generated and held in memory."""
import asyncio
import base64
import json
import os
import subprocess
import sys

from fastapi import HTTPException
from app.voice import GeminiVoiceProvider, validate_wav


def synthetic_audio() -> bytes:
    if sys.platform != 'win32':
        raise RuntimeError('Windows speech synthesis is unavailable')
    command = (
        "Add-Type -AssemblyName System.Speech; "
        "$speech = [System.Speech.Synthesis.SpeechSynthesizer]::new(); "
        "$buffer = [System.IO.MemoryStream]::new(); "
        "$speech.SetOutputToWaveStream($buffer); "
        "$speech.Speak('Machine M one has unusual vibration'); "
        "$speech.SetOutputToNull(); $speech.Dispose(); "
        "[Convert]::ToBase64String($buffer.ToArray()); $buffer.Dispose()"
    )
    result = subprocess.run(['powershell', '-NoProfile', '-NonInteractive', '-Command', command],
                            capture_output=True, text=True, check=True, timeout=20)
    return base64.b64decode(result.stdout.strip(), validate=True)


def main() -> None:
    try:
        audio = synthetic_audio()
        duration = validate_wav(audio)
        os.environ['FACTORYVOICE_ALLOW_EXTERNAL_VOICE'] = 'synthetic-only'
        result = asyncio.run(GeminiVoiceProvider().transcribe(audio, 'en'))
        print(json.dumps({'status': 'success', 'provider': result.provider, 'simulated': result.simulated,
                          'model': os.getenv('FACTORYVOICE_VOICE_MODEL', 'gemini-3.1-flash-lite'),
                          'duration_seconds': round(duration, 2),
                          'contains_vibration': 'vibration' in result.text.casefold()}))
    except HTTPException as error:
        print(json.dumps({'status': 'provider_error', 'http_status': error.status_code}))
        raise SystemExit(1)
    except Exception as error:
        print(json.dumps({'status': 'not_completed', 'error_type': type(error).__name__}))
        raise SystemExit(1)


if __name__ == '__main__':
    main()
