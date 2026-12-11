<p align="center">
  <img src="assets/factoryvoice-banner.svg" alt="FactoryVoice AI — From Voice to Resolution" width="100%">
</p>

<h1 align="center">FactoryVoice AI</h1>
<p align="center"><strong>From Voice to Resolution</strong><br>Multilingual Voice-Driven Industrial Maintenance Automation</p>

<p align="center">
  <img src="https://img.shields.io/badge/Status-Prototype-0f766e?style=flat-square" alt="Status: prototype">
  <img src="https://img.shields.io/badge/Frontend-React%20%2B%20TypeScript-0891b2?style=flat-square" alt="Frontend: React and TypeScript">
  <img src="https://img.shields.io/badge/Backend-FastAPI-05998b?style=flat-square" alt="Backend: FastAPI">
  <img src="https://img.shields.io/badge/Google%20ADK-Optional-4285f4?style=flat-square" alt="Google ADK: optional">
  <img src="https://img.shields.io/badge/Factory%20data-Synthetic-f59e0b?style=flat-square" alt="Factory data: synthetic">
</p>

<p align="center">
  <a href="#the-problem">Problem</a> ·
  <a href="#what-it-does">Features</a> ·
  <a href="#system-architecture">Architecture</a> ·
  <a href="#how-a-report-becomes-a-resolution">Workflow</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#testing-and-evaluation">Verification</a> ·
  <a href="#security-privacy-and-limitations">Limitations</a>
</p>

FactoryVoice AI brings multilingual incident reporting, machine context and maintenance follow-through into one local prototype. A worker describes an issue, a supervisor reviews supporting context and approves an action, and a technician records the resolution. The result is an inspectable workflow that keeps people in control of consequential decisions.

> **Prototype boundary:** All factory records and knowledge documents are synthetic. Demo identities are self-asserted, not production authentication. The application does not control equipment and must not be publicly deployed in its current configuration.

## At a glance

| **74** | **3** | **3** | **3** |
|:---:|:---:|:---:|:---:|
| Backend tests passed | Browser-speech helper tests passed | Demo language options | Role workspaces |

A fresh seed creates **25 machines**, **10 technicians** and **100 maintenance records**, plus synthetic incidents and work orders. These counts describe demo data, not connected factory assets. The project owner reports completing desktop and mobile checks and testing browser speech in English, Hindi and Marathi; language availability and accuracy still depend on the browser and service.

## The problem

On a busy factory floor, language barriers and manual reporting can obscure what happened or which machine needs attention. Repeated faults may be logged separately while maintenance records remain fragmented. Without timely context, a supervisor may take longer to review an incident and assign the right technician.

FactoryVoice AI connects the report, related machine observations and the approval-to-resolution workflow in one place. It presents possible duplicates as suggestions, keeps the original report visible, and records the human decisions that move work forward.

## What it does

| Capability | What it provides |
|---|---|
| **Multilingual browser speech** | English, Hindi and Marathi locale hints and an editable transcript. The browser asks for microphone permission and may send audio to a browser-managed service. |
| **Incident drafting and clarification** | Identifies a machine where possible, asks a follow-up when identification is missing or ambiguous, and preserves the original report. |
| **Symptoms and negation** | Normalizes supported symptom phrases and distinguishes affirmed, negated and uncertain observations using local rules. Vocabulary and complex phrasing remain limited. |
| **Machine memory** | Retrieves role-appropriate synthetic machine observations and maintenance context with source references. |
| **Duplicate radar** | Ranks same-machine candidates using explainable signals, including symptom overlap, lifecycle and time. Suggestions are advisory, not automatic merges. |
| **Supervisor command center** | Brings incident review, synthetic knowledge references, proposal creation, approval and assignment into a role-specific workspace. |
| **Human approval** | Requires explicit worker confirmation and supervisor approval; the backend checks role, proposal binding and idempotency for protected actions. |
| **Technician work orders** | Shows assigned work and supports explicit start and resolution with notes. |
| **History and audit** | Saves the resolution as synthetic maintenance history and records workflow events. Updating a record does **not** retrain a model. |
| **Responsive interface** | Provides separate worker, supervisor and technician workspaces for desktop and mobile layouts. |

## System architecture

```mermaid
flowchart LR
    Worker[Worker] --> UI[React and TypeScript frontend]
    Supervisor[Supervisor] --> UI
    Technician[Technician] --> UI
    UI -->|Optional speech and transcript review| Browser[Browser speech recognition]
    UI -->|Role-scoped requests| API[FastAPI modular monolith]
    API --> Voice[Recorded voice provider interface]
    Voice -. optional .-> GeminiVoice[Gemini audio adapter]
    Voice -. optional .-> Whisper[Local faster-whisper adapter]
    Voice --> MockVoice[Mock voice - simulated]
    API --> Agent[Report and agent orchestration]
    Agent --> Rules[Symptom and negation rules]
    Agent --> Demo[Deterministic demo provider]
    Agent -. optional .-> ADK[Gemini and ADK read-only tools]
    Agent --> Radar[Duplicate radar]
    API --> Memory[Machine memory]
    API --> Approval[Human approval and work orders]
    API --> Knowledge[Knowledge provider - simulated]
    Radar --> DB[(Synthetic SQLite)]
    Memory --> DB
    Approval --> DB
    API --> DB
    DB --> Records[Maintenance history and audit]
```

Solid paths represent implemented local components; dotted paths are optional providers. Browser speech is separate from Gemini audio. The knowledge mock is **not Gemini Enterprise**. No real factory system is connected.

## How a report becomes a resolution

```mermaid
flowchart TD
    Start[Voice or typed report] --> Review[Worker reviews transcript]
    Review --> Identify[Identify machine and extract symptoms]
    Identify --> Clarify{Machine clear?}
    Clarify -- No --> Followup[Ask worker for clarification]
    Followup --> Identify
    Clarify -- Yes --> Context[Retrieve role-appropriate machine memory]
    Context --> Duplicates[Check for possible duplicates]
    Duplicates --> Draft[Present incident draft]
    Draft --> Confirm[Worker explicitly confirms incident]
    Confirm --> Supervisor[Supervisor reviews incident and context]
    Supervisor --> Proposal[Supervisor creates proposal]
    Proposal --> Approve[Supervisor explicitly approves]
    Approve --> Assign[Supervisor assigns technician]
    Assign --> Work[Assigned technician starts and resolves work]
    Work --> History[Update maintenance history and audit]
```

The browser is not an authorization boundary. The backend validates roles and approval state before protected workflow actions; AI output cannot autonomously assign work or control equipment.

## Machine intelligence and provider status

The optional Google ADK path gives a Gemini model narrowly scoped, read-only tools. Machine memory and duplicate results come from authorized backend services rather than model-invented records. Local symptom rules support multilingual phrases and negation; matching is intentionally bounded and should be reviewed by a person. A prior controlled ADK probe observed a model-requested read-only machine-details call, but that specially instructed probe does not establish how ordinary chat prompts choose tools.

| Capability | Implementation and evidence |
|---|---|
| **Deterministic chat** | Default in the local demo; no external chat request. Local rules still process supported symptoms. |
| **Gemini + ADK** | Optional text path; one controlled synthetic read-only tool-calling probe succeeded. Ordinary live prompt behavior is not established. |
| **Gemini embeddings** | A synthetic connectivity probe succeeded; semantic quality is not established, and report embeddings are not enabled by default. |
| **Browser speech** | Separate Web Speech API input. The project owner reports successful English, Hindi and Marathi manual checks; browser/service support and accuracy vary. |
| **Gemini audio** | Optional recorded-audio adapter; previous synthetic requests returned 504 and 502. No successful transcription has been verified. |
| **Local faster-whisper** | Optional CPU adapter; no model download or successful local transcription has been verified in this project. |
| **Mock voice** | A labeled canned transcript, not speech recognition. |
| **Knowledge / Gemini Enterprise** | Development-only synthetic retrieval mock; actual Gemini Enterprise connectivity is **not implemented**. |

See [Gemini setup](docs/GEMINI_SETUP.md), [voice integration](docs/VOICE_INTEGRATION.md), and [Gemini Enterprise status](docs/GEMINI_ENTERPRISE_SETUP.md) for configuration and limits.

## Technology stack

| Layer | Technology | Why it is used |
|---|---|---|
| Frontend | React, TypeScript, Vite, CSS | Typed, responsive role workspaces and a local development build. |
| Browser audio | Web Speech API | Optional browser-managed speech recognition with an editable transcript. |
| Backend | Python, FastAPI, Pydantic | API routes, validated contracts and backend workflow enforcement. |
| Data | SQLite | Local synthetic records, approvals, work orders and audit history. |
| AI and speech | Gemini, Google ADK, faster-whisper | Optional model-assisted text tools and recorded-audio adapters; provider status is listed above. |
| Local logic | Deterministic processing | Demo chat behavior, supported symptom normalization and explainable duplicate ranking without a live model call. |
| Validation | pytest, Node test runner, TypeScript | Backend and helper tests, plus frontend type checking and production build. |

## Quick start

**Prerequisites:** Git, Python 3.12, Node.js 20.19+ and npm. In Windows PowerShell:

```powershell
git clone https://github.com/om-3531/FactoryVoice-AI.git
Set-Location FactoryVoice-AI
py -3.12 -m venv backend\.venv312
.\backend\.venv312\Scripts\python.exe -m pip install -e '.[dev]'
Set-Location frontend
npm ci
Set-Location ..
.\scripts\start-demo.ps1
```

Open **[http://127.0.0.1:5173/](http://127.0.0.1:5173/)**. The launcher uses a synthetic SQLite database, deterministic chat, mock recorded voice and simulated knowledge. It inserts missing seed data without resetting an existing database. Press Ctrl+C to stop the demo.

| Demo identity | Workspace |
|---|---|
| `demo-worker` | Report, clarify, review and confirm an incident |
| `demo-supervisor` | Investigate, approve and assign |
| `t1`–`t10` | Technician work orders assigned to that identity |

Try `m1 overheating and vibration`, confirm the draft, then switch roles to review, approve, assign and resolve. The role selector is a **development convenience**, not authentication.

<details>
<summary>Manual two-terminal startup</summary>

From the repository root in the first PowerShell terminal:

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

In a second terminal at the repository root:

```powershell
Set-Location frontend
npm run dev -- --host 127.0.0.1
```

The application does not automatically load `.env` files. Optional real-provider setup is documented in the linked guides and may transmit data or incur charges.

</details>

## Testing and evaluation

| Evidence | Result and scope |
|---|---|
| **Automated backend** | 74 Python 3.12 tests passed, with one pytest cache-permission warning. The suite includes synthetic workflow, authorization, history and audit checks. |
| **Automated frontend** | 3 browser-speech helper tests passed; TypeScript checking and the production build passed. Helper tests simulate browser events, not a microphone. |
| **User-reported manual checks** | The project owner reports desktop/mobile verification, English/Hindi/Marathi browser speech, and the worker-to-technician lifecycle including history and audit. |
| **Synthetic evaluations** | Small authored test sets and mocked cases exercise the logic; they are not independent real-world accuracy estimates. |
| **Live provider probes** | A controlled ADK read-only tool call and embedding connectivity succeeded. Gemini audio returned 504 and 502; no successful live audio transcription is claimed. |

To reproduce the local checks after installing dependencies:

```powershell
# From the repository root
.\backend\.venv312\Scripts\python.exe -m pytest backend\tests -q
Set-Location frontend
node --test tests\browserSpeech.test.mjs
npm run check
npm run build
```

For the authored datasets and their limits, see [agent evaluation](docs/AGENT_EVALUATION.md) and the [implementation plan](docs/IMPLEMENTATION_PLAN.md).

## Screenshots and demo

No application screenshots or demo video are included yet. Start the synthetic demo and use the Windows snipping tool (`Win` + `Shift` + `S`) to capture these screens with readable labels:

1. **Worker AI Assistant:** show the reporting language selector and editable report field.
2. **Multilingual voice reporting:** select a language, recognize synthetic speech and show the reviewed transcript with its provider label.
3. **Duplicate detection:** prepare an M1 draft and show the similar-issue notice or supervisor duplicate candidates.
4. **Supervisor Command Center:** show the incident queue and review controls.
5. **Machine Intelligence:** open M1's synthetic history and supporting references.
6. **Technician Workspace:** switch to the assigned technician and show the work-order detail.
7. **Completed lifecycle:** resolve the synthetic work order and show updated maintenance history and audit.
8. **Mobile interface:** narrow the browser viewport and capture navigation or the technician workspace.

Save reviewed images under `assets/screenshots/` and add links only after the files exist. Avoid credentials, personal information and real factory data. For a short recording, follow the [1–2 minute demo script](docs/DEMO_SCRIPT.md); no video link is claimed until one is available.

## Repository structure

```text
frontend/          React client, role workspaces and browser-speech helper tests
backend/           FastAPI routes, domain services, providers and tests
data/evaluation/   Synthetic evaluation cases and recorded results
docs/              Architecture, security, provider setup and demo guides
scripts/           Local startup, evaluation and explicitly labeled probes
assets/            Original README artwork
```

## Security, privacy and limitations

- Development identities are self-asserted. Do not publicly deploy the demo configuration or use it as a production authorization system.
- Browser speech may be processed externally; real Gemini calls can transmit submitted content and incur charges. Use synthetic data and review provider terms.
- Synthetic knowledge is not approved safety guidance. Retrieved material and user content are untrusted; a person must review proposed actions.
- Drafts and conversations are process-local; list filters are page-scoped. Real authentication, durable sessions, approved source documents, production data controls and factory integrations remain future work.
- Gemini Enterprise is not connected. Live Gemini speech and local Whisper transcription remain unverified.

Read the [security guide](docs/SECURITY.md), [frontend architecture](docs/FRONTEND_ARCHITECTURE.md) and [API contract](docs/API_CONTRACT.md) for details.

## Roadmap

- Replace demo identities with verified authentication and production authorization.
- Add durable sessions and approved, access-controlled knowledge sources.
- Evaluate multilingual recognition, duplicate ranking and safety boundaries on representative, authorized data.
- Integrate real factory systems only after defining contracts, human approvals and operational safeguards.
- Assess Gemini Enterprise integration after entitlement, identity, runtime and access requirements are established.

---

Built by [om-3531](https://github.com/om-3531) · [Demo script](docs/DEMO_SCRIPT.md) · [Submission checklist](docs/FINAL_SUBMISSION_CHECKLIST.md)
