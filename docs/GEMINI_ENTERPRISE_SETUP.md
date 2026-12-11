# Gemini Enterprise discovery and local foundation

Checked against Google documentation on 2026-12-03. No Enterprise service was provisioned or called. The local mock is not Gemini Enterprise.

## Product boundaries and chosen path

Gemini API / AI Studio use an API key for model access; Vertex AI and Gemini Enterprise Agent Platform are Google Cloud services using Cloud identity and IAM; Gemini Enterprise is an enterprise application with licenses, data stores and registered agents; Gemini Live API is a separate real-time model interface. Existing `GOOGLE_API_KEY` is not evidence of Enterprise access. The existing ADK agent is local, request-scoped and coupled to local SQLite and demo identity; it is not yet a deployable, authenticated Enterprise agent.

For a genuine later demo, adapt the existing read-only agent and tools to Agent Runtime, retain an authenticated backend authorization boundary and register that deployed agent with a Gemini Enterprise app. Registration is not deployment. Google documents console, REST and Agents CLI registration for ADK agents hosted on Agent Runtime. This requires identity mapping, safe service access, durable data and a deployment packaging design; do not expose the local self-asserted identities. Existing local retrieval of maintenance records stays in the authorized backend. For synthetic equipment documents, evaluate an access-controlled Cloud Storage-backed data store and explicit document ACLs. Do not send real factory data until classification, approval, consent and identity enforcement are resolved. Retrieved documents are untrusted content, never tool instructions. No duplicate agent or external adapter is implemented here.

## Official sources

- [Gemini Enterprise administrator setup](https://docs.cloud.google.com/gemini/enterprise/docs/before-you-begin) and [quickstart](https://docs.cloud.google.com/gemini/enterprise/docs/quickstart-gemini-enterprise): project, billing, API, app and data store setup.
- [Edition comparison](https://docs.cloud.google.com/gemini/enterprise/docs/editions): Business, Standard, Plus, Pay-as-you-go and Frontline, plus specialized EDU and eligible emerging-market editions. Features and eligibility vary.
- [Billing](https://docs.cloud.google.com/gemini/enterprise/docs/manage-costs-overview) and [quotas and usage rates](https://docs.cloud.google.com/gemini/enterprise/docs/quotas-and-pay-as-you-go-usage): license fees, usage, indexing and quotas. Runtime, model calls and other Google Cloud resources can incur separate costs. Review current account-specific pricing and limits before any setup; no cost guarantee is implied.
- [Register ADK agents](https://docs.cloud.google.com/gemini/enterprise/docs/register-and-manage-an-adk-agent): Enterprise Admin, Discovery Engine API, an Enterprise app and an Agent Runtime-hosted ADK agent are prerequisites. The documented Standard and Plus registration quotas are pooled at one and ten creations per license per day respectively; Frontline contributes zero. Verify selected edition and current quota in the console.
- [Agent Runtime setup](https://docs.cloud.google.com/gemini-enterprise-agent-platform/build/runtime/setup): project, API setup and Agent Platform User role; runtime identity needs least-privilege access to its dependencies.
- [IAM roles](https://docs.cloud.google.com/gemini/enterprise/docs/access-control), [data-store permissions](https://docs.cloud.google.com/gemini/enterprise/docs/iam-policy-for-apps-and-data-stores) and [custom-source ACLs](https://docs.cloud.google.com/gemini/enterprise/docs/identity): source permissions and end-user identity must be designed explicitly.
- [Connectors](https://docs.cloud.google.com/gemini/enterprise/docs/connectors/introduction-to-connectors-and-data-stores): connectors and first-party data stores can ingest or federate supported sources; ACL behavior depends on the source and configuration.
- [Build with Gemini event](https://hack2skill.com/event/buildwithgemini/): the organizer says shortlisted teams receive $100 Google Cloud credits. The public page does not establish automatic Enterprise licenses, billing eligibility, quota, or a special registration method. Confirm with the organizer and Google before relying on credits for any charge.

## Access, identity and costs

The documented Cloud-console path requires an appropriate project linked to active Cloud Billing, an eligible subscription or Pay-as-you-go arrangement and licensed users where applicable. Business is a separate simplified offering; confirm Agent Runtime registration support and eligibility for the intended edition rather than assume it. Google lists Standard, Plus, Pay-as-you-go and Frontline among editions; Frontline does not provide custom agent creation quota under the registration guide. Regional availability and terms vary. Self-serve Pay-as-you-go can require prepaid credits. Subscription fees may not be payable with usage credits. A free trial is not universally sufficient: [license FAQ](https://docs.cloud.google.com/gemini/enterprise/docs/licenses-faqs) distinguishes invoiced versus self-serve AI developer tool trial access. Confirm which specific functionality is needed before selecting an edition.

For the documented Cloud Storage quickstart, enable Discovery Engine, Cloud Storage and IAM APIs; Agent Runtime also uses `aiplatform.googleapis.com` and its setup documentation lists additional logging, monitoring, telemetry, tracing and resource-manager APIs. API enablement needs `serviceusage.services.enable`. Registration requires `roles/discoveryengine.agentspaceAdmin`; a deployer normally needs `roles/aiplatform.user` or equivalent, and runtime service identity permissions must be scoped to its resources. End users need appropriate app/data-store access and license entitlements. Cross-project setups need the [documented service-agent access](https://docs.cloud.google.com/gemini/enterprise/docs/configure-cross-project-adk-agents). Do not grant service-agent roles to ordinary users. On-behalf-of-user resources may require OAuth authorization; never save downloaded client secrets or service-account files in this repository.

## Local setup and safe diagnostics

The following PowerShell commands use the existing environment and synthetic database; no cloud call is needed:

```powershell
# Run from the repository root
$env:FACTORYVOICE_ENV = 'development'
$env:FACTORYVOICE_DEMO_IDENTITIES = 'enabled'
$env:FACTORYVOICE_DB = Join-Path (Get-Location) 'factoryvoice.db'
$env:FACTORYVOICE_CHAT_PROVIDER = 'deterministic'
$env:FACTORYVOICE_VOICE_PROVIDER = 'mock'
$env:FACTORYVOICE_KNOWLEDGE_PROVIDER = 'mock'
& .\backend\.venv312\Scripts\python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Start the frontend from a second terminal at the repository root with `Set-Location frontend` then `npm run dev`. As supervisor, open an incident and review Supporting documents. Default knowledge mode is `disabled`; `mock` is available only in development and never sends data externally. Unknown modes report unavailable. The local catalog has five versioned synthetic documents; matching is machine ID plus shared workflow documents, not semantic search. The API validates exact catalog references and applies a timeout. Do not use the mock as evidence of Enterprise connectivity or approved safety policy.

After installing the official [Google Cloud CLI](https://cloud.google.com/sdk/docs/install) and receiving permission, `gcloud version` and `gcloud config get-value project` inspect the installation and selected project. `gcloud auth application-default login` is an interactive credential creation action, not a read-only test; perform it only for an authorized account and keep its generated credentials outside the repository. Cloud setup is not required for the local demo.

## Future console steps — approval and charges required

1. Confirm hackathon entitlements, project owner, billing account, eligible edition, region, quotas and cost ceiling. Review the prices and whether the credits cover each service.
2. In Google Cloud Console, select an authorized project and verify billing. With the owner's explicit approval, enable the APIs in the current Google quickstart and Runtime setup. Obtain least-privilege admin, deployer and end-user roles; establish a real identity provider and test source ACLs before ingestion.
3. Create the Enterprise app and an access-controlled synthetic document store according to the official guide. Identity/access-control choices may be irreversible for an existing store; review them before creation. Upload only approved synthetic materials.
4. Package and deploy the existing agent to Agent Runtime after replacing local demo identity and SQLite assumptions with a secure, authorized design. Register that runtime agent with the app through **Agents → Add agent → Custom agent via Agent Runtime**. Verify the app, user, tool authorization and source permissions end to end before describing the integration as real.

Current blockers: no `gcloud` found in PATH, no local default ADC file or project environment variable observed in the diagnostic process, no Discovery Engine or Agent Platform Python client installed, and no verified Enterprise app, license, billing, IAM, data-store or runtime access. Environment checks do not prove account-level absence; inherited variables and other configurations may differ. ADK 2.15.1 and google-genai 2.34.0 are installed. No cloud readiness, paid calls or deployment were tested.
