# Implementation plan

## Final sprint verification — 2026-12-11

- Speech checkpoint: browser speech recognition was added as an optional, explicitly started input with `en-IN`, `hi-IN`, and `mr-IN` hints and disclosure of potential external processing. Three targeted browser-speech helper tests, frontend type checking and production build passed. Manual microphone and multilingual verification remain pending. A prior PyAV `format` import produced an Application Control DLL-load error, but later PyAV and faster-whisper imports succeeded; no exact blocked DLL or cause was established. The model and real local transcription remain unverified.

- Release preparation: an optional CPU faster-whisper provider and sanitized Gemini error classification were added. The approved dependency installation succeeded, but Windows Application Control blocked the PyAV native DLL on import; model download and real local transcription were not completed. Do not bypass the system policy. The PowerShell demo launcher started the frontend and backend on localhost; the frontend and proxied health check succeeded, an unauthenticated protected request returned 401, and both servers stopped afterward. Browser revalidation is still pending. Final suite: 74 passed, 0 failed, one pytest cache warning; frontend check and build passed.

- Python 3.12: 65 passed, 0 failed outside the restricted sandbox using isolated test databases; a dependency deprecation and an inaccessible pytest cache produced two warnings. Frontend type check and production build passed.
- The redesigned frontend browser walkthrough remains unverified: the browser inventory was empty and the computer-use window launch failed. Desktop/mobile layout, console and the latest complete UI workflow need a manual pass. Backend HTTP tests cover the lifecycle, authorization, persisted history and audit; they do not prove the rendered UI works.
- One approved synthetic Gemini voice request returned a sanitized 502; no transcript or diagnosis was available. Earlier 504 was an application timeout, with underlying cause unknown. Typed reporting and labeled mock voice remain the demo path.
- No local default ADC file, project environment variable or gcloud executable was observed. An API key is present but its validity and cloud entitlement are unverified. Enterprise app, runtime, IAM, billing and access remain unverified; no Enterprise adapter exists. See GEMINI_ENTERPRISE_SETUP.md.
- Before public publication, review all untracked files and historical commits for credentials and data. Self-asserted development identities must never be publicly deployed.

## Phase 1 — project foundation (complete)

- Establish React/Vite and FastAPI skeletons.
- Configure Tailwind CSS and a shadcn/ui component-generation manifest; no shared shadcn components are needed yet.
- Add strict TypeScript and typed FastAPI health check.
- Document product, architecture, safety boundaries, local setup, and validations.
- Do not implement AI, Firestore, Firebase, storage, or voice streaming.

## Phase 2 — identity and core incident domain (recommended next)

Status: **in progress**, not production ready. SQLite seed, initial services and routes exist. Remaining: complete domain models, storage-independent repositories and migrations, evidence/notification models, robust lifecycle concurrency and work-order idempotency, comprehensive API authorization and contract tests, and richer synthetic history. The sample work orders are seeded historical demonstration records, not proof of real approvals.

Phase 2.1 progress: serialized SQLite write transactions, recorded proposed action, assignment replay key, preserved resolution and maintenance history. A live local HTTP smoke test and five backend tests passed outside the sandbox. Remaining: implement repository protocols in SQLite and use them in services, migrate all schemas safely and transactionally, add proposal versions and stronger approval binding, add the requested M07 motor/conveyor/clarification scenarios, expand concurrency and API tests, and harden production authentication. The current seed's machine IDs use `m1`–`m25`, and `m7` is a cooling system, not the requested M07 motor.

Phase 2.2 progress: a fresh synthetic seed provides motor `m1` and conveyor `m2` scenarios. Approval references an active, expiring proposal and assignment validates the binding in its write transaction; concurrent same-key assignment is tested. Six tests and the local HTTP smoke passed outside the sandbox. Conversational clarification, Gemini, ADK, semantic duplicate matching and model evaluations are not implemented. Existing seeded databases are not overwritten by seed changes. Production authorization and migration hardening remain required.

- Define Firestore-backed repository interfaces and incident, machine, evidence, approval, and work-order schemas.
- Integrate Firebase Authentication and verify tokens server-side.
- Implement roles, server-side authorization, incident CRUD, audit events, and idempotency-key handling.
- Establish local emulators or an explicitly labeled development data strategy; do not silently mock cloud writes.

## Phase 3 — grounded retrieval and proposed actions

Phase 3.2 complete: the ADK Gemini chat endpoint now returns a Pydantic-validated response contract, including role-filtered machine memory, record-validated sources, fixed advisory actions, and a clarification flow for unknown/ambiguous machine IDs. The model is restricted to extracting report-derived symptom phrases; it cannot control citations, machine IDs, database writes, approval status, or work-order creation. Supervisors can receive duplicate candidates only when an incident ID is explicitly supplied and the authorized backend search retrieves them. Workers do not receive resolutions, work orders, technician details, or other reporters' reports. Malformed model JSON fails safely without fabricating a result. Deterministic Python 3.12 tests passed: 17 tests on 2026-12-02. ADK 2.15.1 was inspected; tool-calling plus `output_schema` is not yet live-verified, so normal ADK tool-calling plus server JSON parsing is used.

On 2026-12-02, one credentialed live smoke request reached Gemini through ADK using `gemini-3.1-flash-lite` but received Gemini `503 UNAVAILABLE` (high demand). It was not retried, so live structured extraction and tool calling remain unverified. Remaining: durable sessions; semantic duplicate evaluation; approved-document adapter; idempotent proposal creation; the 20-case evaluation; and full three-scenario validation. No model-controlled write tools are exposed.

Phase 3.3 adds a same-machine duplicate radar with configurable heuristic weights, multilingual concept matching, lifecycle and time signals, role-filtered output, and an opt-in batched Gemini embedding adapter with timeout fallback. No embedding call is made by default. On 2026-12-03, 25 backend tests passed with Python 3.12; embedding tests used mock providers. The vocabulary, ranking thresholds, multilingual semantic quality, and provider integration need evaluation against authorized real-world data; the current dataset is synthetic. The legacy incident duplicate endpoint remains deterministic. Live embeddings have not been verified.

Phase 3.3.1: 40 hand-authored synthetic pairs were split into 10 tuning and 30 held-out cases, with no threshold changes. On the held-out set, active-duplicate accuracy was 83.3%, precision 85.0%, recall 89.5%, F1 87.2%; TP 17, FP 3, FN 2, TN 8. All three historical patterns were identified. The false positives were negated English, Hindi and Marathi symptoms; two transliterated symptoms were missed. Small, authored cases do not establish production accuracy. CSV and JSON outputs are in `data/evaluation/`. Run `$env:PYTHONPATH='backend'; backend/.venv312/Scripts/python.exe scripts/evaluate_duplicate_radar.py` to regenerate them. The incident API and chat now use the same deterministic radar; the incident API returns active candidates only. Chat and incident APIs do not send reports to embedding services until data classification and consent are resolved. One live synthetic-only embedding smoke request on 2026-12-03 returned three 3072-dimensional vectors using `gemini-embedding-001`; semantic accuracy remains unverified. Python 3.12 backend tests: 26 passed, 0 failed.

Phase 3.4 adds limited local multilingual symptom normalization, clause-based negation/uncertainty, and owner-scoped in-memory clarification state with explicit correction, reset and 30-minute idle expiration. Clarification templates work without Gemini. The original report is retained, and no external embeddings are enabled. The 30-case former held-out set is now a regression set because its failures informed development: accuracy, precision, recall and F1 are each 100% (TP 19, FP 0, FN 0, TN 11), compared with 83.3%, 85.0%, 89.5%, and 87.2% previously. A separate 12-case synthetic challenge produced 100% on these metrics (TP 5, FP 0, FN 0, TN 7; historical 1/1). Both sets are small and authored alongside the implementation; neither establishes real-world performance. Results and cases are saved in `data/evaluation/`. Remaining limitations include incomplete vocabulary, complex negation and language detection, process-local session storage, and unverified live ADK tool calling. Python 3.12 suite: 38 passed. No new live ADK request was made.

Phase 3.5 adds explicit owner-scoped worker draft confirmation, durable transactional confirmation and proposal idempotency, supervisor proposal review, rejection status binding, backend-derived workflow information and deterministic fallback on Gemini failure. ADK tools remain read-only. The synthetic service-level end-to-end workflow and concurrent assignment/confirmation are covered by tests; the Python 3.12 backend suite passed 42 tests with 0 failures. `SQLiteDatabase.initialize()` adds the new confirmation and proposal-key tables; initialize existing databases before use. Demo identity remains self-asserted and unsuitable for production. Session drafts are process-local, and real authentication, durable drafts and production safety-document sources remain unresolved. No new live ADK test was performed; prior tool calling remains unverified.

Phase 3.6: on 2026-12-03 a bounded live synthetic probe using `gemini-3.1-flash-lite`, ADK 2.15.1 and google-genai 2.34.0 observed a model-requested read-only machine-details function call, the authorized database-backed function response, and the model reflecting its result; structured response and retrieved source IDs validated. The probe used a special tool-request instruction, not the ordinary production extraction prompt. The live response exposed a `not making noise` negation error; this was fixed and tested locally, without a second live verification. Sanitized evidence is `data/evaluation/live_adk_probe.json`. A 22-case local synthetic agent suite passed the defined case checks, including three mocked demonstration scenarios; it is not a production-accuracy estimate. Python 3.12 backend suite: 45 passed, 0 failed. Initialization of a synthetic existing database was tested twice after recreating the Phase 3.5 tables without changing incident records. Demo authentication and in-memory sessions remain blockers for public exposure, and representative live semantic evaluation and normal-prompt ADK tool-selection behavior remain unverified.

- Add approved-document and machine-history adapters with provenance.
- Add Gemini/ADK orchestration behind policy-enforcing backend tools.
- Implement duplicate suggestions and explainable proposed actions.

## Phase 4 — multilingual voice demonstration

- Phase 4.1 diagnostic: a development-only deterministic chat provider and sanitized startup configuration logging support local HTTP verification without Gemini. The previous running server's database path and provider settings were not observable from its command line; the original missing notice remains unproven. Restart with an explicit absolute database path to verify the active instance.

- Phase 4 adds local microphone capture, bounded WAV transcription, explicit transcript review, typed fallback and the existing human-confirmed incident workflow. The optional Gemini audio-file adapter is disabled by default and limited to explicitly declared synthetic audio; the mock is labeled and does not transcribe. No Live API streaming or speech output is implemented. One 2026-12-03 live synthetic audio-file request timed out (504) and was not retried; real transcription and multilingual accuracy remain unverified. The Python 3.12 backend suite passed 56 tests (one existing dependency deprecation warning), frontend type-check and production build passed, and the local interface rendered. Browser microphone permission and physical audio capture were not automated. See [VOICE_INTEGRATION.md](VOICE_INTEGRATION.md).
- Durable identities, approval lifecycle hardening, optimistic concurrency, notifications and production data controls remain future work.

## Phase 5 — multilingual voice and evidence

Phase 5.1 frontend foundation: role-aware local shell, supervisor overview, worker assistant, machine registry and authorized incident list. Advanced workflows remain placeholders. Lists and overview breakdowns are limited to the first 100 ID-ordered records, and the latest incidents are sorted only within that subset. Browser verification of voice, confirmation and full role workflows remains required; provider configuration is not exposed by an API. See FRONTEND_ARCHITECTURE.md.

Phase 5.2 adds supervisor incident-scoped review, memory, duplicate investigation, proposals, approval/rejection, assignment, work-order monitoring and audit display. The new context endpoint is supervisor-only. Filters operate on the current server page; global audit and technician skills/availability are unavailable. Browser testing used a separate deterministic/mock synthetic database and completed worker confirmation through supervisor assignment; physical microphone, full mobile/keyboard coverage and technician resolution remain unverified. See FRONTEND_ARCHITECTURE.md.

Phase 5.3 adds an assignment-scoped technician projection and workspace for `assigned → in_progress → resolved`. An isolated deterministic/mock browser test completed worker report, supervisor approval/assignment, technician resolution, and subsequent supervisor memory/audit retrieval. The existing service persists the resolution transactionally; it does not train a model. Resolution retries return 409 rather than replaying; refresh after uncertain responses. Demo identities, synthetic records, limited page-scoped filters, physical microphone testing and broader accessibility verification remain limitations.

Phase 5.4 refines the industrial dark navy/slate/teal UI, adds `src/components/ui.tsx` (inline icons, non-color-only status/severity badges, structured error/loading/empty states, and evidence-driven `LifecycleTimeline`), enhances the Worker Assistant (segmented language/severity controls, real RMS audio level bands, conversation history, worker-scoped machine observations), enriches Supervisor views (`SupervisorOverview`, `IncidentWorkspace` with recurring symptom bars and simulated-knowledge labeling, `TechnicianDirectory`), and polishes the mobile Technician workspace. Frontend `npm run check` and `npm run build` passed on 2026-12-03. Live browser E2E walkthrough and desktop/mobile screenshot capture remain pending because Chrome DevTools MCP could not connect (`DevToolsActivePort` ENOENT).

- Integrate Gemini Live API after verifying the current official SDK/API support.
- Add validated evidence upload through Cloud Storage and safety-aware multimodal review.

## Phase 6 — production hardening

- Add observability, rate limiting, error monitoring, Cloud Run deployment, end-to-end tests, threat modeling, and operational runbooks.

## Known blockers and unresolved decisions

Phase 6.1: official Gemini Enterprise requirements researched; a development-only synthetic knowledge provider and supervisor endpoint are implemented, with no real Enterprise adapter, cloud calls or deployment. Missing verified project, Enterprise entitlement, billing, ADC, IAM, app, runtime and data-store setup remain blockers. See GEMINI_ENTERPRISE_SETUP.md.

1. No Google Cloud/Firebase project, credentials, or IAM model has been provided.
2. Approved safety-document source, retention policy, and document access rules are not defined.
3. Machine master-data source and technician-assignment rules are not defined.
4. Approval thresholds, escalation timing, and notification channels require product ownership.
5. The current Gemini Live, ADK, and Gemini Enterprise integration paths must be re-verified in official documentation immediately before Phase 3/5 implementation.
6. Backend test validation is blocked in the current local Python 3.14.6 environment: even `asyncio.run(asyncio.sleep(0))` does not exit. Validate with a supported Python 3.11–3.13 runtime before treating the backend suite as green.
7. Python 3.12.10 was found in a user-local installation despite not appearing in `py -0p`. A separate `backend/.venv312` was created and development dependencies installed. On 2026-11-30, `backend\.venv312\Scripts\python.exe -m pytest backend\tests` collected one test but did not finish within 10 seconds; it was interrupted (exit 1). Subsequent Python 3.12 runs passed as recorded above. The sandboxed virtual-environment setup and dependency installation encountered permission errors; both succeeded outside the sandbox.
8. On a subsequent run outside the sandbox the original health test passed (1 passed, exit 0); the independent synchronous tests also passed (2 passed, exit 0). A bare asyncio smoke test timed out inside the sandbox while a synchronous print succeeded. The sandbox-specific cause is not established.
