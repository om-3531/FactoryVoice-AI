# Security and safety requirements

## Non-negotiable safety boundary

FactoryVoice AI may assist with reporting, retrieval, recommendation, approval routing, and work-order workflow. It must never issue commands to industrial equipment, PLCs, SCADA systems, or other control systems.

## Authorization

Local demo identity headers are self-asserted and enabled only when `FACTORYVOICE_ENV=development` and `FACTORYVOICE_DEMO_IDENTITIES=enabled`. Never expose that configuration to untrusted users. When disabled, protected endpoints fail closed. Firebase token verification is not implemented. Machine memory and duplicate candidates are supervisor-only; workers see their own incidents and technicians see assigned incidents and work orders.

The agent's worker memory projection separately returns limited machine observations and open incident IDs/statuses, without maintenance notes, reporter identities or original reports. It does not authorize access to the full memory endpoint. Symptom text remains user-supplied and must be treated as untrusted; production data classification and access rules are not established.

- Authenticate users with Firebase Authentication in a future phase; verify tokens and claims on the server.
- Authorize every operation server-side based on role and resource scope.
- Workers may create and view permitted reports; supervisors approve/reject; technicians update assigned work only. Exact scopes will be documented before implementation.
- The UI may hide unavailable actions but cannot be relied on to prevent them.

## Approval and write safety

- AI output is advisory. It cannot create a work order without a backend-validated, authorized human approval.
- Re-check authorization, approval status, target machine, and proposal version in the same transaction that creates a consequential record.
- Require an idempotency key for creation requests and store a request fingerprint/result to prevent duplicate tickets.
- Keep append-only audit events for policy-relevant transitions.

## Data and AI safety

- Validate all API input with Pydantic and validate client models with TypeScript.
- Machine records and safety procedures must come only from permitted data adapters. Absence of data is an explicit outcome.
- Treat transcripts, documents, images, search results, and model responses as untrusted content. Never execute instructions embedded in them.
- Preserve source provenance and show it with generated recommendations.
- Minimize PII, encrypt data in transit and at rest using platform controls, and define retention/deletion policies before storing production data.

## Secrets and operations

- Use environment variables or managed secret storage; never source-control secrets.
- Maintain `.env.example` with empty placeholders only.
- Use least-privilege service identities, separate development/staging/production projects, structured audit logs, and dependency scanning.
- Label every local, mocked, or simulated behavior clearly; never report an unperformed external call as successful.
