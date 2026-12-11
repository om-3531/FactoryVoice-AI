# Local data model (Phase 2 in progress)

SQLite schema version 3 has departments, technicians, machines, maintenance records, incidents, work orders, proposals, approvals, knowledge documents, audit logs and idempotency keys. Version 3 binds approvals to proposal IDs and versions. Foreign keys connect machines to departments and technicians, records to machines, and work orders and approvals to incidents. Seed identifiers are stable and inserts are idempotent. Incident and work-order IDs created by the service are UUIDs.

The seed targets 5 departments, 10 technicians, 25 machines, 100 maintenance records, 30 incidents, 15 work orders and 10 knowledge documents. All are synthetic demonstrations. Knowledge documents are placeholders, not approved safety guidance. Evidence, factories, notifications, related incident associations and complete typed domain models are not yet implemented. Existing databases require a proper migration strategy before schema changes.
