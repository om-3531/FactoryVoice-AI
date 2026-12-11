# Voice integration: local synthetic demonstration

## Optional local CPU recognition

`local-whisper` uses the optional [faster-whisper](https://github.com/SYSTRAN/faster-whisper) package and CTranslate2 to transcribe in memory on the CPU. The selected English, Hindi or Marathi language is a hint; recognition quality depends on model, language, audio and noise. The `base` multilingual model is about 148 MB; package dependencies require additional disk and memory. This is a model download, not a paid API request. No model is downloaded during a transcription request.

Install explicitly when authorized, then download the model once to the ignored project cache:

```powershell
.\backend\.venv312\Scripts\python.exe -m pip install -e '.[dev,voice]'
$env:FACTORYVOICE_WHISPER_CACHE = Join-Path (Get-Location) '.model-cache'
.\backend\.venv312\Scripts\python.exe -c "from faster_whisper.utils import download_model; import os; download_model('base', cache_dir=os.environ['FACTORYVOICE_WHISPER_CACHE'])"
$env:FACTORYVOICE_VOICE_PROVIDER = 'local-whisper'
$env:FACTORYVOICE_WHISPER_MODEL = 'base'
```

Start the backend as in README after setting those variables, or use ` .\scripts\start-demo.ps1 -Voice local-whisper `. Allowed model names are `tiny`, `base`, `small`, `medium` and `large-v3`; each must be downloaded explicitly. The UI displays `local-whisper:<model>` separately from Gemini and simulated mock output, and sends the editable transcript through the existing draft and confirmation flow. Initial CPU inference can be slow, and the browser waits up to three minutes. No raw audio is saved by the adapter.

On 2026-12-11 installation of faster-whisper 1.2.1 succeeded. An initial run failed with `ImportError: DLL load failed while importing format: An Application Control policy has blocked this file` during a PyAV import. PyAV includes `av/format.pyd`, but the exception did not provide a full module path or identify the blocked DLL, so neither the exact extension nor a dependent DLL can be confirmed from the traceback alone. A later `import av` outside the sandbox and `import faster_whisper` both inside and outside the sandbox succeeded without policy changes. The cause of the inconsistent results is unknown; an interactive user PowerShell has not been tested. No weights were downloaded and no local transcription was verified.

In an ordinary PowerShell window, run this read-only diagnostic from the repository root; it does not download a model or change system policy:

```powershell
# Run from the repository root
.\backend\.venv312\Scripts\python.exe -c "import av, faster_whisper; print('PyAV and faster-whisper imported successfully')"
```

A successful import verifies only that the packages loaded. If the policy error recurs, share the traceback with the device administrator for diagnosis without changing or bypassing policy. Mock and typed reporting remain available. Gemini failures now return sanitized categories for authentication/permission, missing model, invalid request, quota, network, timeout or unknown failure. The previous 502 cannot be classified retrospectively.

## Optional browser speech recognition

The worker interface offers **Start browser recognition** after the synthetic-speech checkbox is selected. A browser permission prompt may appear. The selected language supplies `en-IN`, `hi-IN` or `mr-IN` as a locale hint; support and accuracy vary by browser and service. This uses the browser's Web Speech API, which may send audio to a browser-managed external service. It is not a local-only or offline guarantee. Recognition fills the existing editable text field; it never prepares or submits an incident automatically. Press Stop or navigate away to stop recognition. Unsupported browsers and recognition errors show a message; typed input and the separate recorded-audio providers remain available.

Current [browser compatibility](https://caniuse.com/speech-recognition) is partial and varies by version. [MDN](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) explains that recognition may use a remote service. Neither actual microphone recognition nor English, Hindi or Marathi accuracy has been verified in this project.

The browser records only after the user grants microphone permission. It holds 16-bit mono PCM WAV in memory, up to 29 seconds, and stops microphone tracks and closes the audio context when recording stops or the interface unmounts. After an explicit synthetic-data confirmation, the user chooses **Transcribe recording**. The backend authenticates the demo worker, validates the WAV and calls the configured provider. It returns a transcript for review and editing; it does not pass audio or partial text to the incident workflow. The user then explicitly selects **Prepare draft**, and separately confirms any incident submission. Clarification follow-ups reuse the existing user-scoped chat session.

## Architecture and provider status

This phase uses a bounded HTTP audio-file transcription request, not bidirectional live streaming. That choice supports editing the complete transcript before agent processing and avoids a continuously open provider microphone session. The official [Gemini 3.1 Flash-Lite model documentation](https://ai.google.dev/gemini-api/docs/models/gemini-3.1-flash-lite) describes audio input and transcription via `gemini-3.1-flash-lite`. `FACTORYVOICE_VOICE_MODEL` selects the audio-file model separately from `FACTORYVOICE_GEMINI_MODEL`; the default happens to be the same model name. google-genai 2.34.0 is installed. Availability and output quality depend on provider access.

Google's [Live API](https://ai.google.dev/gemini-api/docs/live) is a separate stateful WSS protocol. Its documented input is 16-bit little-endian PCM at 16 kHz and output is 16-bit PCM at 24 kHz; input and output transcription can be enabled separately. A Live-specific audio model such as `gemini-3.1-flash-live-preview` is separate from `gemini-3.1-flash-lite`; this implementation does not use or verify Live API, stream audio, or generate spoken responses. The server alone holds the API key. No API key is sent to the browser.

The real provider supports selected language hints `en`, `hi`, and `mr`, and is instructed to retain mixed-language speech without translation. Actual English, Hindi, Marathi, mixed-language, and industrial-noise recognition accuracy has not been verified. The selected language also controls deterministic clarification templates; it is a hint, not a guarantee. Mock mode supplies a fixed canned sentence for each language and **does not recognize the recorded audio**; the UI labels it simulated.

The backend accepts only `audio/wav` (or `audio/x-wav`), mono, uncompressed 16-bit PCM, 8–48 kHz, nonempty and at most 30 seconds and 3,000,000 bytes. It rejects malformed or truncated audio. The Gemini adapter has a 20-second application timeout and disables SDK retries, closes its async client, and returns a sanitized 502/503/504 on failures. Browser recording stops automatically at 29 seconds. Audio bytes are not stored by the application. The external provider receives the full clip and may process or retain it according to its own terms; do not include confidential or production information. The synthetic-only checkbox and server setting are declarations, not automatic content classification. Gemini chat may also receive text after the user processes the transcript. Demo identities are self-asserted; do not expose this application publicly. External report embeddings remain disabled.

## Start locally on Windows

Use separate PowerShell terminals from the repository root. Copy `.env.example` for reference if desired, but these commands set process environment variables explicitly: the app does not automatically load `.env`.

```powershell
# Terminal 1: backend, synthetic mock transcription
$env:PYTHONPATH = 'backend'
$env:FACTORYVOICE_ENV = 'development'
$env:FACTORYVOICE_DEMO_IDENTITIES = 'enabled'
$env:FACTORYVOICE_DB = 'factoryvoice.db'
$env:FACTORYVOICE_VOICE_PROVIDER = 'mock'
backend/.venv312/Scripts/python -m app.seed
backend/.venv312/Scripts/python -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

To use the real provider **instead of mock**, set `FACTORYVOICE_VOICE_PROVIDER=gemini`, set `FACTORYVOICE_ALLOW_EXTERNAL_VOICE=synthetic-only`, and set `GOOGLE_API_KEY` privately in that same terminal before starting the backend. Optionally set `FACTORYVOICE_VOICE_MODEL` and `FACTORYVOICE_GEMINI_MODEL`. Never put credentials in frontend variables. The app requires the `ai` Python extra (`pip install -e ".[dev,ai]"`) for Gemini.

```powershell
# Terminal 2: frontend, from repository root
Set-Location frontend
npm install
npm run dev
```

Open the local URL printed by Vite. Leave `VITE_API_BASE_URL` empty to use the Vite `/api` proxy; an older `frontend/.env` with a direct API URL may need to be updated. Select a language, tick the synthetic-only declaration, start recording, grant microphone permission, stop, and request transcription. Review and edit the transcript, prepare the draft, and explicitly confirm only after review. The **New report** button clears local session context. Typing directly into the transcript field works without microphone or voice-provider access.

## Verification and limitations

On 2026-12-11 one explicitly approved synthetic English speech request returned a sanitized HTTP 502. No transcript was received and no retry was made. A key was present in the process environment, but its validity, model entitlement and provider connectivity were not established. The adapter deliberately hides the underlying exception, so the cause of this 502 is unknown. The earlier 504 reflects the application's 20-second timeout; it does not identify why the provider failed to respond in time. Google's [audio guide](https://ai.google.dev/gemini-api/docs/audio) lists WAV as supported and its [model list](https://ai.google.dev/gemini-api/docs/models) lists the configured model. Availability for this account is unverified. The existing `scripts/voice_smoke.py` is the bounded, one-attempt probe; request approval before running it because it can incur charges.

The Python 3.12 suite and frontend checks are documented in the implementation plan. A single live synthetic speech test on 2026-12-03 generated a short English sentence in memory and attempted one audio-file Gemini request; it timed out with 504 after the application limit. It was not retried. No live transcription or voice accuracy is claimed. The smoke helper is `scripts/voice_smoke.py`; it uses Windows speech synthesis in memory, makes a real provider request when run, and consumes quota. The browser microphone itself requires manual permission and hardware; automated tests do not verify actual recording or the OS permission prompt. Recordings and chat sessions are process-local; no resume after restart is provided.
