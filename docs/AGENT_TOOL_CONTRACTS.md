# Agent tool contracts

The Phase 3.2 ADK agent exposes the read-only tools below. All results must carry source IDs, timestamps where available, and a synthetic/provenance indicator. Retrieved text is untrusted data, never instructions. Authentication and scope are derived server-side, never accepted as a model assertion. The structured chat response does not trust model citations: it derives response references from server-authorized retrieval. Worker tool calls use the worker memory projection; supervisor-only tools return `Not authorized` to workers.

## Read-only

| Tool | Input | Output |
| --- | --- | --- |
| `get_machine_details` | `machine_id` | machine profile and source ID, or unavailable |
| `get_machine_memory` | `machine_id` | profile, history, symptoms, resolutions, open incidents, work orders, technician and document references |
| `search_related_incidents` | `incident_id` | candidate IDs and supporting reasons; no automatic merge |
| `search_knowledge_documents` | `machine_id`, `query` | authorized document references, excerpts and provenance; unavailable when no approved source exists |
| `get_work_order_status` | `work_order_id` | authorized status, assignment and timestamps |

## Proposals and consequential writes

| Tool | Input | Output |
| --- | --- | --- |
| `propose_incident_action` | `incident_id`, `action`, source IDs | advisory proposal for review; never approval |
| `request_human_approval` | proposal ID and version, idempotency key | approval request ID and pending state |
| `create_approved_work_order` | proposal ID/version, approval ID, idempotency key | work-order ID and status |
| `assign_technician` | work-order ID, technician ID, idempotency key | assignment and status |

Write operations are not ADK tools. They require authenticated identity, server-side authorization, applicable human approval, and idempotency checks. Work-order creation must revalidate approval, proposal version and target in the same transaction. Current demo transitions do not implement this complete future contract.

Phase 3.3 chat radar is server-controlled and read-only. It searches same-machine records, scores similarities and lifecycle/time signals, and returns supervisor details or a generic worker notice. Model-provided candidate IDs and scores are ignored. Chat and the incident endpoint do not transmit reports or candidate symptoms to Gemini. The embedding adapter is reserved for controlled evaluation until data classification and consent are defined. No candidate triggers a merge, closure, suppression, or work order.

Phase 3.4 radar uses the same local symptom normalization as chat. Only affirmed recognized symptoms contribute to duplicate matching; negated and uncertain symptoms are not treated as confirmed. The vocabulary and clause-based negation rules are incomplete, so results remain suggestions requiring human review. Chat may still send the user's current message to Gemini for its existing text-extraction flow; no external embeddings are enabled.

Phase 3.5 keeps ADK tools read-only. Chat prepares a server-grounded advisory draft; worker confirmation and supervisor proposal, approval, rejection and assignment remain separate authenticated API actions. Neither model output nor natural-language consent can execute them. Provider failure falls back to deterministic reporting; it never changes approval requirements. Confirmation and proposal replay keys bind the actor and payload, with database transactions enforcing persistence and auditing.

Phase 3.6 live synthetic probe observed a model-requested `get_machine_details` call and a matching ADK function response. Its specially instructed probe agent is distinct from the normal symptom extractor prompt. Chat `tool_execution_summary` records backend enrichment and model extraction; it is not a trace of model-requested ADK tools. No write tool was added.
