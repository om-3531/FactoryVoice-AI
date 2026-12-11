# Architecture

## System shape

FactoryVoice AI will use a modular monolith deployed as one API service and one web client. This keeps transactional workflow logic cohesive while retaining explicit internal boundaries for future evolution.

```text
React web client
      │ HTTPS / authenticated API calls
      ▼
FastAPI modular monolith
  ├── API layer: request validation, authentication, authorization
  ├── Workflow layer: incidents, approvals, work orders, notifications
  ├── AI orchestration: ADK agents and tool policy (future)
  ├── Domain layer: machine, incident, approval, work-order models
  └── Integration adapters: Firebase, Firestore, Storage, Gemini Enterprise (future)
      │
      ├── Google Gemini Live API (future voice session)
      ├── Google ADK / Gemini models (future reasoning)
      ├── Gemini Enterprise (future approved-document retrieval)
      └── Firestore, Firebase Auth, Cloud Storage (future)
```

## Intended incident data flow

1. An authenticated worker submits a voice transcript and optional evidence.
2. The backend validates identity, role, payload, and machine reference.
3. Future orchestration retrieves machine history and approved safety-document excerpts through narrow adapters.
4. The backend records a proposed action with source references and an immutable audit event.
5. A permitted supervisor approves or rejects it. The backend validates the approval immediately before work-order creation.
6. An idempotent workflow service creates one work order, assigns a technician, and records notifications.
7. A technician updates resolution status; the system preserves an auditable state history.

## Trust boundaries

- Browser input, voice transcripts, images, retrieved documents, and model output are untrusted.
- The API owns authorization, approval validation, write idempotency, and audit logging.
- Integration adapters may return facts; they cannot grant permissions or execute industrial control.
- Approved safety content is evidence, not executable instructions.

## Phase 1 implementation

The health endpoint indicates local process health; it neither initializes nor checks external systems. The frontend remains a static landing page. The intended cloud integrations above remain design-only.

## Phase 2 in progress

The synchronous SQLite adapter provides local transactions and foreign keys; the seed module creates synthetic data. Services handle machine memory, incident creation, transitions and deterministic duplicate candidates. API endpoints enforce development identity and role checks. Firebase and Firestore remain unimplemented. The current database protocol is preliminary and services still use SQLite queries directly, so the persistence boundary is not yet portable to Firestore. Schema version 3 adds proposal binding; the migration mechanism needs further hardening.
