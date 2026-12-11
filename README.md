# FactoryVoice AI — From Voice to Resolution

FactoryVoice AI is a local, multilingual industrial maintenance prototype. It helps workers describe machine problems, gives supervisors context to review repeated issues, and follows human-approved work through technician resolution. The demonstration uses synthetic records and is **not production-ready**.

## The problem

Factory reports can arrive in different languages, omit machine identifiers or repeat an existing fault. Maintenance teams need a shared view of the report and relevant history, while retaining human control over consequential decisions.

## Features

- **Worker:** type a report or use optional browser speech recognition, review the transcript, clarify the machine and explicitly confirm the incident. Browser recognition accepts English, Hindi and Marathi locale hints; browser support and accuracy vary, and audio may be sent to a browser-managed service.
- **Supervisor:** inspect synthetic machine memory, prior observations, duplicate candidates and simulated knowledge references; create a proposal, explicitly approve it and assign a technician.
- **Technician:** open assigned work, start it and record a resolution. The backend updates synthetic maintenance history and audit records.
- **Safeguards:** server-side role checks, human approval, and idempotency checks for consequential workflow actions. AI tools are read-only; the prototype does not control equipment.

## Architecture and stack

```mermaid
flowchart LR
  W[Worker] --> UI[React and TypeScript interface]
  S[Supervisor] --> UI
  T[Technician] --> UI
  UI --> API[FastAPI modular monolith]
  UI --> B[Optional browser speech service]
  API --> DB[(Synthetic SQLite)]
  API --> VO[Recorded voice adapters]
  API --> AI[Optional Gemini ADK read-only tools]
  API --> K[Simulated knowledge provider]
```

The client uses React, TypeScript and Vite. The backend uses Python, FastAPI and SQLite, with optional Google ADK/Gemini and faster-whisper dependencies. The browser speech option is separate from the Gemini and local Whisper audio adapters.

The default demo uses **deterministic chat**, simulated knowledge and mock recorded voice. Mock voice returns a canned sentence and does not recognize speech. A previous controlled Gemini ADK probe verified a model-requested read-only tool call, and a separate embedding connectivity probe succeeded; neither establishes ordinary chat behavior. Gemini audio transcription previously failed with 504 and 502 responses. Local Whisper is implemented but no local transcript has been verified. **Gemini Enterprise is not connected**; the synthetic knowledge provider is not an Enterprise integration. See [Gemini setup](docs/GEMINI_SETUP.md), [voice integration](docs/VOICE_INTEGRATION.md), and [Enterprise status](docs/GEMINI_ENTERPRISE_SETUP.md).

## Local setup on Windows

Prerequisites: Python 3.12, Node.js 20.19+ and npm. Open PowerShell in the repository root:

```powershell
py -3.12 -m venv backend\.venv312
.\backend\.venv312\Scripts\python.exe -m pip install -e '.[dev]'
Set-Location frontend
npm ci
Set-Location ..
.\scripts\start-demo.ps1
```

Open [http://127.0.0.1:5173/](http://127.0.0.1:5173/). The script starts both services on localhost with a synthetic `demo-synthetic.db`, deterministic chat and labeled mock providers. It inserts missing synthetic seed records without resetting an existing database. Stop the demo with Ctrl+C.

For manual startup, use two terminals from the repository root. First terminal:

```powershell
$env:PYTHONPATH = 'backend'
$env:FACTORYVOICE_ENV = 'development'
$env:FACTORYVOICE_DEMO_IDENTITIES = 'enabled'
$env:FACTORYVOICE_DB = Join-Path (Get-Location) 'demo-synthetic.db'
$env:FACTORYVOICE_CHAT_PROVIDER = 'deterministic'
$env:FACTORYVOICE_VOICE_PROVIDER = 'mock'
$env:FACTORYVOICE_KNOWLEDGE_PROVIDER = 'mock'
.\backend\.venv312\Scripts\python.exe -m app.seed
.\backend\.venv312\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Second terminal:

```powershell
Set-Location frontend
npm run dev -- --host 127.0.0.1
```

The application does not automatically load `.env` files. Optional real providers require separate setup and may transmit data or incur charges. Use synthetic data only and consult the linked guides before enabling them.

## Demonstration workflow

1. Select `demo-worker`, report `m1 overheating and vibration`, review the draft and explicitly confirm it. Browser speech requires a synthetic-audio acknowledgement and microphone permission; review its output before proceeding.
2. Select `demo-supervisor`, open the incident, inspect machine memory and duplicate suggestions, start review, create and approve a proposal, and assign `t1`.
3. Select `t1`, start the work order and submit synthetic resolution notes. Return to the supervisor view to inspect resolved status, maintenance history and audit.

The [demo script](docs/DEMO_SCRIPT.md) and [submission checklist](docs/FINAL_SUBMISSION_CHECKLIST.md) provide additional guidance. Filters are page-scoped and drafts are process-local.

## Verification

- Previous automated checks: **74 backend tests passed** with one pytest cache warning; **3 browser-speech helper tests passed**; frontend type checking and production build passed.
- The project owner reports completing desktop/mobile checks and successful English, Hindi and Marathi browser speech, worker confirmation, supervisor approval/assignment, technician resolution, and history/audit checks. These are user-reported manual results; recognition accuracy and production suitability have not been independently measured.
- The small authored synthetic evaluation sets are not real-world accuracy estimates. See [agent evaluation](docs/AGENT_EVALUATION.md) and [implementation plan](docs/IMPLEMENTATION_PLAN.md).

```powershell
# From the repository root
.\backend\.venv312\Scripts\python.exe -m pytest backend\tests -q
Set-Location frontend
node --test tests\browserSpeech.test.mjs
npm run check
npm run build
```

## Security and future work

Demo identities are self-asserted and are **not authentication**; do not publicly deploy this configuration. Synthetic knowledge is not approved safety or maintenance guidance. Never commit credentials, private data, databases, recordings, logs or model weights. Browser-managed speech processing has its own privacy terms. Retrieved content must be treated as untrusted.

Future work includes real authentication, durable sessions, approved knowledge sources, security hardening, measured multilingual evaluation, actual factory integrations and—only after entitlement, identity and authorization are established—Gemini Enterprise integration. No real factory system is connected.

Repository layout: `frontend/` contains the web client; `backend/` contains API, domain services and adapters; `docs/` contains architecture and runbooks; `scripts/` contains local utilities; `data/evaluation/` contains synthetic evaluation material. No screenshots are included yet; add only genuine, non-sensitive captures.
