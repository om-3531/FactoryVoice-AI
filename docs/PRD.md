# Product requirements document

## Product vision

FactoryVoice AI turns multilingual factory incident conversations into accountable, traceable maintenance workflows. It is being built for the Build with Google Gemini Hackathon's Voice-Driven Agentic Workflow Automation problem statement.

## Users

| User | Primary need |
| --- | --- |
| Factory worker | Quickly report a machine issue in Hindi, Marathi, English, or a mixed conversation. |
| Supervisor | Review evidence and approve consequential maintenance actions. |
| Technician | Receive a clear, safety-grounded work order and update its resolution. |

## Product requirements

1. Capture multilingual voice reports and preserve the original transcript and language context.
2. Retrieve only known machine history and approved safety documents.
3. Detect likely duplicate incidents without silently merging records.
4. Propose, explain, and route maintenance actions for human approval.
5. Create idempotent work orders after validated approval; assign technicians and notify supervisors.
6. Support evidence images and a closed-loop resolution status.
7. Expose a human-readable audit trail for agent/tool activity.
8. Enforce role-based permissions for workers, supervisors, and technicians.

## Non-functional requirements

- The system must never autonomously operate industrial equipment.
- Server-side authorization and approval validation are mandatory.
- Missing or unverified source data must be shown as unavailable, never fabricated.
- The product must distinguish real integrations from local/demo implementations.
- The application should be observable, testable, accessible, and deployable as a modular monolith.

## Phase 1 acceptance criteria

- A React TypeScript web app renders locally.
- A FastAPI API exposes a tested health endpoint.
- Architecture, security, setup, and future milestones are documented.
- No AI, cloud database, authentication, or streaming integration is represented as operational.
