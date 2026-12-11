import { useEffect, useId, useRef, useState } from 'react';
import {
  request,
  type Candidate,
  type Incident,
  type KnowledgeResult,
  type Machine,
  type Page,
  type Summary,
  type SupervisorContext,
  type Technician,
  type WorkOrder,
} from '../services/api';
import {
  EmptyState,
  ErrorBanner,
  Icon,
  LifecycleTimeline,
  RemoteState,
  SeverityBadge,
  StatusBadge,
  buildSupervisorLifecycle,
  formatTimestamp,
} from './ui';

const boss = 'demo-supervisor' as const;
const pathId = (value: string) => encodeURIComponent(value);

type Memory = {
  machine: { name: string; id: string; type: string; location: string; status: string };
  last_maintenance_date: string | null;
  maintenance_records: { id: string; performed_at: string; symptoms: string; notes: string }[];
  recurring_symptoms: { symptoms: string; count: number }[];
  open_incidents: { id: string; status: string }[];
  work_orders: WorkOrder[];
  previous_resolutions: { source_id: string; timestamp: string; resolution: string }[];
  assigned_technician?: { id: string; name: string; department_id: string }[];
  knowledge_documents?: { id: string; title: string; machine_type: string; content: string; provenance: string }[];
};

function useLoad<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    request<T>(path, boss)
      .then((value) => {
        if (live) setData(value);
      })
      .catch((err) => {
        if (live) setError(err);
      });
    return () => {
      live = false;
    };
  }, [path, revision]);
  return { data, error, refresh: () => setRevision((value) => value + 1) };
}

function Pagination({
  offset,
  count,
  setOffset,
}: {
  offset: number;
  count: number;
  setOffset: (value: number) => void;
}) {
  return (
    <div className="pagination-bar">
      <span className="hint">
        Showing {count === 0 ? 0 : offset + 1}–{offset + count} · filters apply to current server page
      </span>
      <div className="controls">
        <button
          type="button"
          className="btn-secondary btn-sm"
          disabled={offset === 0}
          onClick={() => setOffset(Math.max(0, offset - 25))}
        >
          <Icon name="chevronLeft" size={14} />
          <span>Previous</span>
        </button>
        <button
          type="button"
          className="btn-secondary btn-sm"
          disabled={count < 25}
          onClick={() => setOffset(offset + 25)}
        >
          <span>Next</span>
          <Icon name="chevronRight" size={14} />
        </button>
      </div>
    </div>
  );
}

export function SupervisorOverview({ onOpenIncident }: { onOpenIncident: (incidentId: string) => void }) {
  const summary = useLoad<Summary>('/dashboard/summary');
  const incidents = useLoad<Page<Incident>>('/incidents?limit=100');
  const machines = useLoad<Page<Machine>>('/machines?limit=100');
  const tableTitleId = useId();

  const items = incidents.data?.items ?? [];
  const recent = items
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 6);

  const openCount = items.filter((i) => !['resolved', 'closed', 'rejected', 'cancelled'].includes(i.status)).length;
  const resolvedCount = items.filter((i) => ['resolved', 'closed'].includes(i.status)).length;
  const highSeverityCount = items.filter((i) => i.severity >= 4).length;

  const machineItems = machines.data?.items ?? [];
  const machineDist = Object.entries(
    machineItems.reduce<Record<string, number>>((acc, m) => ({ ...acc, [m.status]: (acc[m.status] ?? 0) + 1 }), {}),
  );

  const statusDist = Object.entries(
    items.reduce<Record<string, number>>((acc, i) => ({ ...acc, [i.status]: (acc[i.status] ?? 0) + 1 }), {}),
  ).sort((a, b) => b[1] - a[1]);

  return (
    <div className="supervisor-overview">
      <section className="hero-banner">
        <div>
          <span className="eyebrow">SUPERVISOR COMMAND CENTER · SYNTHETIC DEMO</span>
          <h2>Operational visibility with human-in-the-loop control</h2>
          <p>
            Review worker-confirmed incidents, inspect machine memory and duplicate radar scores, and issue explicit approvals before technician dispatch.
          </p>
        </div>
        <span className="badge badge-teal">Synthetic SQLite Records</span>
      </section>

      {!summary.data ? (
        <RemoteState error={summary.error} retry={summary.refresh} loadingLabel="Loading operations summary…" />
      ) : (
        <div className="kpi-grid">
          <article className="kpi-card">
            <div className="kpi-head">
              <span>Registered machines</span>
              <span className="kpi-icon" aria-hidden="true">
                <Icon name="machine" size={18} />
              </span>
            </div>
            <strong>{summary.data.machines}</strong>
            <p>Total database records</p>
          </article>
          <article className="kpi-card">
            <div className="kpi-head">
              <span>Total incidents</span>
              <span className="kpi-icon tone-warn" aria-hidden="true">
                <Icon name="incident" size={18} />
              </span>
            </div>
            <strong>{summary.data.incidents}</strong>
            <p>{incidents.data ? `${openCount} active · ${resolvedCount} resolved (first 100)` : 'Across all lifecycle states'}</p>
          </article>
          <article className="kpi-card">
            <div className="kpi-head">
              <span>Work orders</span>
              <span className="kpi-icon tone-info" aria-hidden="true">
                <Icon name="workOrder" size={18} />
              </span>
            </div>
            <strong>{summary.data.work_orders}</strong>
            <p>Supervisor-approved dispatches</p>
          </article>
          <article className="kpi-card">
            <div className="kpi-head">
              <span>High-severity (S4–S5)</span>
              <span className="kpi-icon tone-danger" aria-hidden="true">
                <Icon name="alert" size={18} />
              </span>
            </div>
            <strong>{incidents.data ? highSeverityCount : '—'}</strong>
            <p>In first 100 ID-ordered incidents</p>
          </article>
        </div>
      )}

      <div className="overview-columns">
        <section className="panel" aria-labelledby={tableTitleId}>
          <div className="section-head">
            <div>
              <span className="eyebrow">RECENT ACTIVITY</span>
              <h2 id={tableTitleId}>Latest incidents</h2>
            </div>
            <button type="button" className="btn-secondary btn-sm" onClick={incidents.refresh}>
              <Icon name="refresh" size={14} />
              <span>Refresh</span>
            </button>
          </div>
          <p className="hint">Sorted from the first 100 ID-ordered records. Select an incident to open full review.</p>

          {!incidents.data ? (
            <RemoteState error={incidents.error} retry={incidents.refresh} />
          ) : !recent.length ? (
            <EmptyState icon="incident" title="No incidents found" description="Worker-confirmed incidents will appear here." />
          ) : (
            <div className="table-wrap" tabIndex={0} role="region" aria-labelledby={tableTitleId}>
              <table>
                <caption className="visually-hidden">Latest incidents from first 100 records</caption>
                <thead>
                  <tr>
                    <th scope="col">Incident</th>
                    <th scope="col">Machine</th>
                    <th scope="col">Symptoms</th>
                    <th scope="col">Severity</th>
                    <th scope="col">Status</th>
                    <th scope="col">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.map((item) => (
                    <tr key={item.id}>
                      <td className="mono cell-id" data-label="Incident">
                        {item.id}
                      </td>
                      <td data-label="Machine">
                        <span className="machine-tag">{item.machine_id.toUpperCase()}</span>
                      </td>
                      <td data-label="Symptoms">{item.symptoms}</td>
                      <td data-label="Severity">
                        <SeverityBadge level={item.severity} />
                      </td>
                      <td data-label="Status">
                        <StatusBadge value={item.status} />
                      </td>
                      <td data-label="Action">
                        <button type="button" className="btn-secondary btn-sm" onClick={() => onOpenIncident(item.id)}>
                          Review
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <div className="overview-side">
          <section className="panel">
            <span className="eyebrow">EQUIPMENT STATUS</span>
            <h2>Machine distribution</h2>
            {!machines.data ? (
              <RemoteState error={machines.error} retry={machines.refresh} />
            ) : (
              <>
                <p className="hint">Observed across {machineItems.length} machines (limit 100)</p>
                <div className="bar-list">
                  {machineDist.map(([status, count]) => {
                    const pct = machineItems.length ? Math.round((count / machineItems.length) * 100) : 0;
                    return (
                      <div className="bar-item" key={status}>
                        <div className="bar-item-head">
                          <StatusBadge value={status} />
                          <strong className="mono">{count}</strong>
                        </div>
                        <div className="bar-track" aria-hidden="true">
                          <div className="bar-fill tone-good" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          <section className="panel">
            <span className="eyebrow">WORKFLOW STAGES</span>
            <h2>Incident status mix</h2>
            {!incidents.data ? (
              <RemoteState error={incidents.error} retry={incidents.refresh} />
            ) : (
              <>
                <p className="hint">Observed across {items.length} loaded incidents</p>
                <div className="bar-list">
                  {statusDist.map(([st, count]) => {
                    const pct = items.length ? Math.round((count / items.length) * 100) : 0;
                    return (
                      <div className="bar-item" key={st}>
                        <div className="bar-item-head">
                          <StatusBadge value={st} />
                          <strong className="mono">{count}</strong>
                        </div>
                        <div className="bar-track" aria-hidden="true">
                          <div className="bar-fill" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </section>

          <section className="panel">
            <span className="eyebrow">TRIAGE LEVELS</span>
            <h2>Severity breakdown</h2>
            {!incidents.data ? (
              <RemoteState error={incidents.error} retry={incidents.refresh} />
            ) : (
              <div className="bar-list">
                {[5, 4, 3, 2, 1].map((lvl) => {
                  const count = items.filter((i) => i.severity === lvl).length;
                  const pct = items.length ? Math.round((count / items.length) * 100) : 0;
                  return (
                    <div className="bar-item" key={lvl}>
                      <div className="bar-item-head">
                        <SeverityBadge level={lvl} />
                        <strong className="mono">{count}</strong>
                      </div>
                      <div className="bar-track" aria-hidden="true">
                        <div className={`bar-fill ${lvl >= 4 ? 'tone-warn' : ''}`} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      <div className="callout-banner">
        <Icon name="shield" size={20} />
        <div>
          <strong>Human judgment stays in control</strong>
          <p>
            AI chat and duplicate radar provide advisory evidence only. Proposals, approvals, technician assignments, and resolutions require explicit human confirmation and server validation.
          </p>
        </div>
      </div>
    </div>
  );
}

export function SupervisorIncidents({
  initialId,
  focusArea = 'all',
  onKnowledgeObserved,
}: {
  initialId?: string;
  focusArea?: 'all' | 'duplicates' | 'approvals' | 'audit';
  onKnowledgeObserved?: (statusLabel: string) => void;
}) {
  const [offset, setOffset] = useState(0);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(focusArea === 'approvals' ? 'under_review' : '');
  const [severity, setSeverity] = useState('');
  const [machine, setMachine] = useState('');
  const [selected, setSelected] = useState(initialId ?? '');

  const detailSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialId) setSelected(initialId);
  }, [initialId]);

  useEffect(() => {
    if (selected) {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      detailSectionRef.current?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
  }, [selected]);

  useEffect(() => {
    if (focusArea === 'approvals' && !status) {
      setStatus('under_review');
    } else if (focusArea !== 'approvals' && status === 'under_review') {
      setStatus('');
    }
  }, [focusArea]);

  const list = useLoad<Page<Incident>>(`/incidents?limit=25&offset=${offset}`);
  const queueHeadingId = useId();
  const filtered = list.data?.items.filter(
    (i) =>
      `${i.id} ${i.symptoms}`.toLowerCase().includes(query.toLowerCase()) &&
      (!status || i.status === status) &&
      (!severity || String(i.severity) === severity) &&
      i.machine_id.toLowerCase().includes(machine.toLowerCase()),
  );

  const focusHint: Record<typeof focusArea, string> = {
    all: 'Server pages of 25, ordered by ID. Select Review to inspect machine memory, duplicates, proposals, approvals, and audit events.',
    duplicates: 'Open any incident below to inspect its deterministic Duplicate Radar candidates and matching scores.',
    approvals: 'Filtered to under_review by default; switch Status to All or approved to inspect proposals, approvals, or dispatch.',
    audit: 'Open any incident below to inspect its persisted closed-loop lifecycle and incident-scoped audit timeline.',
  };

  return (
    <div className="supervisor-stack">
      <section className="panel" aria-labelledby={queueHeadingId}>
        <div className="section-head">
          <div>
            <span className="eyebrow">INCIDENT QUEUE</span>
            <h2 id={queueHeadingId}>Authorized incident queue</h2>
            <p className="hint">{focusHint[focusArea]}</p>
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={list.refresh}>
            <Icon name="refresh" size={14} />
            <span>Refresh</span>
          </button>
        </div>

        <search>
          <div className="filter-row">
            <label>
              <span>Search ID or symptoms</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. i1 or overheating"
              />
            </label>
            <label>
              <span>Machine ID</span>
              <input value={machine} onChange={(e) => setMachine(e.target.value)} placeholder="e.g. m1" />
            </label>
            <label>
              <span>Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">All statuses</option>
                {['reported', 'under_review', 'approved', 'assigned', 'in_progress', 'resolved', 'closed', 'rejected', 'cancelled'].map(
                  (v) => (
                    <option key={v} value={v}>
                      {v.replaceAll('_', ' ')}
                    </option>
                  ),
                )}
              </select>
            </label>
            <label>
              <span>Severity</span>
              <select value={severity} onChange={(e) => setSeverity(e.target.value)}>
                <option value="">All severities</option>
                {[1, 2, 3, 4, 5].map((v) => (
                  <option key={v} value={v}>
                    S{v}
                  </option>
                ))}
              </select>
            </label>
            {(query || machine || status || severity) && (
              <div className="filter-clear">
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => {
                    setQuery('');
                    setMachine('');
                    setStatus('');
                    setSeverity('');
                  }}
                >
                  Clear filters
                </button>
              </div>
            )}
          </div>
        </search>

        {!list.data ? (
          <RemoteState error={list.error} retry={list.refresh} loadingLabel="Loading incident queue…" />
        ) : (
          <>
            {!filtered?.length ? (
              <EmptyState
                icon="incident"
                title="No matching incidents on this page"
                description="Try clearing filters or paging with Next/Previous."
              />
            ) : (
              <div className="table-wrap" tabIndex={0} role="region" aria-labelledby={queueHeadingId}>
                <table>
                  <caption className="visually-hidden">Supervisor incident queue</caption>
                  <thead>
                    <tr>
                      <th scope="col">Incident</th>
                      <th scope="col">Machine</th>
                      <th scope="col">Symptoms</th>
                      <th scope="col">Severity</th>
                      <th scope="col">Status</th>
                      <th scope="col">Created</th>
                      <th scope="col">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((i) => (
                      <tr key={i.id} className={selected === i.id ? 'row-selected' : ''}>
                        <td className="mono cell-id" data-label="Incident">
                          {i.id}
                        </td>
                        <td data-label="Machine">
                          <span className="machine-tag">{i.machine_id.toUpperCase()}</span>
                        </td>
                        <td data-label="Symptoms">{i.symptoms}</td>
                        <td data-label="Severity">
                          <SeverityBadge level={i.severity} />
                        </td>
                        <td data-label="Status">
                          <StatusBadge value={i.status} />
                        </td>
                        <td className="mono" data-label="Created">
                          {i.created_at.slice(0, 10)}
                        </td>
                        <td data-label="Action">
                          <button
                            type="button"
                            className={selected === i.id ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                            onClick={() => setSelected(i.id)}
                          >
                            {selected === i.id ? 'Inspecting' : 'Review'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <Pagination offset={offset} count={list.data.items.length} setOffset={setOffset} />
          </>
        )}
      </section>

      {selected && (
        <div ref={detailSectionRef}>
          <IncidentWorkspace
            key={selected}
            id={selected}
            focusArea={focusArea}
            open={setSelected}
            close={() => setSelected('')}
            onChange={list.refresh}
            onKnowledgeObserved={onKnowledgeObserved}
          />
        </div>
      )}
    </div>
  );
}

function IncidentWorkspace({
  id,
  focusArea,
  open,
  close,
  onChange,
  onKnowledgeObserved,
}: {
  id: string;
  focusArea: 'all' | 'duplicates' | 'approvals' | 'audit';
  open: (id: string) => void;
  close: () => void;
  onChange: () => void;
  onKnowledgeObserved?: (statusLabel: string) => void;
}) {
  const context = useLoad<SupervisorContext>(`/incidents/${pathId(id)}/supervisor-context`);
  const duplicates = useLoad<{ items: Candidate[] }>(`/incidents/${pathId(id)}/duplicates`);
  const knowledge = useLoad<KnowledgeResult>(`/incidents/${pathId(id)}/knowledge`);
  const techs = useLoad<Page<Technician>>('/technicians?limit=100');

  const [action, setAction] = useState('');
  const [technician, setTechnician] = useState('');
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failure, setFailure] = useState<unknown>(null);
  const keys = useRef<Record<string, string>>({});

  useEffect(() => {
    if (!knowledge.data) return;
    if (knowledge.data.status === 'success') {
      onKnowledgeObserved?.(
        knowledge.data.simulated ? `Mock (${knowledge.data.provider}, simulated)` : knowledge.data.provider,
      );
    } else {
      onKnowledgeObserved?.(`Unavailable (${knowledge.data.provider})`);
    }
  }, [knowledge.data, onKnowledgeObserved]);

  const item = context.data?.incident;
  const proposal = context.data?.proposals.find((p) => p.status === 'active');
  const approval = context.data?.approvals.find(
    (a) => a.proposal_id === proposal?.id && a.proposal_version === proposal?.version,
  );
  const current = !!proposal && Date.parse(proposal.expires_at) > Date.now();

  async function submit(kind: string, payload: object, endpoint: string, idempotent: boolean) {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    setMessage('');
    const fingerprint = kind + JSON.stringify(payload);
    if (idempotent) keys.current[fingerprint] ??= crypto.randomUUID();
    try {
      const response = await request<Record<string, unknown>>(endpoint, boss, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(idempotent ? { 'Idempotency-Key': keys.current[fingerprint] } : {}),
        },
        body: JSON.stringify(payload),
      });
      setMessage(
        kind === 'Proposal'
          ? `Proposal saved: ${String(response.id)} (${String(response.status)})`
          : `${kind} confirmed by server. Records refreshed.`,
      );
      setReview(false);
      context.refresh();
      duplicates.refresh();
      onChange();
    } catch (err) {
      setFailure(err);
    } finally {
      setBusy(false);
    }
  }

  if (!context.data || !item) {
    return (
      <section className="panel detail-panel">
        <div className="section-head">
          <h2>Loading incident {id}</h2>
          <button type="button" className="btn-secondary btn-sm" onClick={close}>
            Close
          </button>
        </div>
        <RemoteState error={context.error} retry={context.refresh} loadingLabel="Fetching supervisor context…" />
      </section>
    );
  }

  const base = `/incidents/${pathId(id)}`;
  const lifecycleSteps = buildSupervisorLifecycle({
    status: item.status,
    createdAt: item.created_at,
    resolution: item.resolution,
    proposals: context.data.proposals,
    approvals: context.data.approvals,
    workOrders: context.data.work_orders,
    auditEvents: context.data.audit_events,
  });

  return (
    <section className="panel detail-panel" aria-label={`Supervisor review for incident ${id}`}>
      <div className="detail-header">
        <div>
          <span className="eyebrow">SUPERVISOR REVIEW · SYNTHETIC RECORD</span>
          <div className="detail-title-row">
            <h2 className="mono">{id}</h2>
            <span className="machine-tag">{item.machine_id.toUpperCase()}</span>
            <SeverityBadge level={item.severity} />
            <StatusBadge value={item.status} />
          </div>
          <p className="hint">
            Created {formatTimestamp(item.created_at)} · Updated {formatTimestamp(item.updated_at)}
          </p>
        </div>
        <div className="controls">
          <button type="button" className="btn-secondary btn-sm" onClick={context.refresh} disabled={busy}>
            <Icon name="refresh" size={14} />
            <span>Refresh</span>
          </button>
          <button type="button" className="btn-ghost btn-sm" onClick={close}>
            <Icon name="close" size={14} />
            <span>Close</span>
          </button>
        </div>
      </div>

      <LifecycleTimeline steps={lifecycleSteps} />

      <div className="incident-summary-grid">
        <div className="evidence-card">
          <span className="fact-label">Original report (verbatim)</span>
          <blockquote className="verbatim-quote">{item.original_report}</blockquote>
          <span className="fact-label">Normalized / recorded symptoms</span>
          <p>{item.symptoms}</p>
        </div>
        {item.resolution && (
          <div className="evidence-card resolution-highlight">
            <span className="fact-label">Persisted resolution notes</span>
            <p>{item.resolution}</p>
          </div>
        )}
      </div>

      <div className="workspace-split">
        {/* Left column: Evidence (Duplicates, Machine Memory, Enterprise Knowledge) */}
        <div className="workspace-evidence">
          <section className={`sub-panel ${focusArea === 'duplicates' ? 'highlight-focus' : ''}`}>
            <div className="sub-panel-head">
              <div>
                <span className="eyebrow">DUPLICATE RADAR</span>
                <h3>Active duplicate candidates</h3>
              </div>
              <button type="button" className="btn-ghost btn-sm" onClick={duplicates.refresh}>
                <Icon name="refresh" size={13} />
                <span>Recheck</span>
              </button>
            </div>
            <p className="hint">
              Scores are deterministic heuristics (0–100), not probabilities. Suggestions never merge or suppress reports.
            </p>
            {!duplicates.data ? (
              <RemoteState error={duplicates.error} retry={duplicates.refresh} />
            ) : duplicates.data.items.length ? (
              <div className="card-stack">
                {duplicates.data.items.map((c) => (
                  <article className="evidence-card duplicate-card" key={c.incident_id}>
                    <div className="card-top">
                      <div>
                        <strong className="mono">{c.incident_id}</strong>
                        <span className="machine-tag">{c.machine_id.toUpperCase()}</span>
                      </div>
                      <span className="score-pill">Score {Math.round(c.matching_score)} / 100</span>
                    </div>
                    <div className="score-bar-track" aria-hidden="true">
                      <div className="score-bar-fill" style={{ width: `${Math.min(100, Math.round(c.matching_score))}%` }} />
                    </div>
                    <div className="meta-chips">
                      <span className="chip">{c.category.replaceAll('_', ' ')}</span>
                      <StatusBadge value={c.incident_status} />
                      <span className="chip mono">{c.matching_method}</span>
                    </div>
                    <p className="reason-text">{c.matching_reasons.join(' · ')}</p>
                    <p className="hint">{c.recommended_action}</p>
                    <button type="button" className="btn-secondary btn-sm" onClick={() => open(c.incident_id)}>
                      Open candidate {c.incident_id}
                    </button>
                  </article>
                ))}
              </div>
            ) : (
              <p className="hint">No active duplicate candidates returned for this incident.</p>
            )}
          </section>

          <MachineIntelligence id={item.machine_id} onOpenIncident={open} />

          <section className="sub-panel">
            <div className="sub-panel-head">
              <div>
                <span className="eyebrow">ENTERPRISE KNOWLEDGE</span>
                <h3>Supporting documents</h3>
              </div>
              <span className={`badge ${knowledge.data?.simulated ? 'badge-warn' : ''}`}>
                {knowledge.data?.simulated ? 'Simulated local catalog' : knowledge.data?.provider ?? 'Checking…'}
              </span>
            </div>
            {!knowledge.data ? (
              <RemoteState error={knowledge.error} retry={knowledge.refresh} />
            ) : (
              <>
                <div className={`inline-note ${knowledge.data.status === 'unavailable' ? 'tone-warn' : 'tone-info'}`}>
                  <Icon name="doc" size={15} />
                  <span>{knowledge.data.notice}</span>
                </div>
                {knowledge.data.documents.length > 0 && (
                  <div className="card-stack">
                    {knowledge.data.documents.map((doc) => (
                      <article className="evidence-card" key={doc.document_id}>
                        <div className="card-top">
                          <strong>{doc.title}</strong>
                          <span className="chip mono">
                            {doc.document_id} · v{doc.version}
                          </span>
                        </div>
                        <p className="hint">Source: {doc.source} · Simulated: Yes</p>
                        <p>{doc.content}</p>
                      </article>
                    ))}
                  </div>
                )}
                <div className="controls">
                  <button type="button" className="btn-secondary btn-sm" onClick={knowledge.refresh}>
                    <Icon name="refresh" size={13} />
                    <span>Refresh documents</span>
                  </button>
                </div>
              </>
            )}
          </section>
        </div>

        {/* Right column: Human Decisions (Review, Proposals, Approval/Rejection, Assignment, Work Orders, Audit) */}
        <div className="workspace-decisions">
          <section className={`sub-panel decision-panel ${focusArea === 'approvals' ? 'highlight-focus' : ''}`}>
            <span className="eyebrow">HUMAN DECISION GATE</span>
            <h3>Review, proposal &amp; approval</h3>
            <p className="hint">
              A supervisor must inspect the evidence and explicitly confirm every action. AI cannot approve or dispatch work orders.
            </p>

            {item.status === 'reported' && (
              <div className="controls">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={busy}
                  onClick={() => void submit('Start review', { status: 'under_review' }, `${base}/transition`, false)}
                >
                  Start review
                </button>
              </div>
            )}

            {context.data.proposals.length > 0 && (
              <div className="card-stack">
                {context.data.proposals.map((p) => {
                  const expired = p.status === 'active' && Date.parse(p.expires_at) <= Date.now();
                  return (
                    <article className="evidence-card" key={`${p.id}-${p.version}`}>
                      <div className="card-top">
                        <strong className="mono">
                          Proposal {p.id.slice(0, 8)}… · v{p.version}
                        </strong>
                        <StatusBadge value={expired ? 'expired' : p.status} />
                      </div>
                      <p>{p.action}</p>
                      <p className="hint">
                        Created {formatTimestamp(p.created_at)} · Expires {formatTimestamp(p.expires_at)}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}

            {item.status === 'under_review' && (
              <div className="field-group">
                <label htmlFor="proposal-action">Proposed maintenance action</label>
                <textarea
                  id="proposal-action"
                  value={action}
                  onChange={(e) => setAction(e.target.value)}
                  rows={3}
                  placeholder="Enter concrete, supervisor-reviewed maintenance action…"
                />
                <div className="controls">
                  <button
                    type="button"
                    className="btn-secondary"
                    disabled={busy || !action.trim()}
                    onClick={() =>
                      void submit('Proposal', { action: action.trim(), machine_id: item.machine_id }, `${base}/proposals`, true)
                    }
                  >
                    {busy ? 'Saving…' : 'Create proposal'}
                  </button>
                </div>
              </div>
            )}

            <div className="sub-section">
              <h4>Approval records</h4>
              {context.data.approvals.length ? (
                <div className="card-stack">
                  {context.data.approvals.map((a) => (
                    <div className="evidence-card" key={a.id}>
                      <div className="card-top">
                        <strong className="mono">{a.id}</strong>
                        <span className="badge badge-good">Recorded</span>
                      </div>
                      <p className="hint">
                        Supervisor: <strong>{a.supervisor_id}</strong> · Proposal {a.proposal_id?.slice(0, 8) ?? '—'} v
                        {a.proposal_version ?? '—'} · {formatTimestamp(a.created_at)}
                      </p>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="hint">No persisted approval record yet.</p>
              )}
            </div>

            {(item.status === 'under_review' || (item.status === 'approved' && proposal && current && approval)) && (
              <label className="check consent-check">
                <input type="checkbox" checked={review} onChange={(e) => setReview(e.target.checked)} />
                <span>I have reviewed this incident and available evidence and confirm the selected action.</span>
              </label>
            )}

            {item.status === 'under_review' && (
              <div className="controls">
                {proposal && current && (
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={busy || !review}
                    onClick={() =>
                      void submit(
                        'Approval',
                        { status: 'approved', proposal_id: proposal.id, proposal_version: proposal.version },
                        `${base}/transition`,
                        false,
                      )
                    }
                  >
                    <Icon name="check" size={16} />
                    <span>Approve proposal</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn-danger"
                  disabled={busy || !review}
                  onClick={() => void submit('Rejection', { status: 'rejected' }, `${base}/transition`, false)}
                >
                  Reject incident
                </button>
              </div>
            )}

            {item.status === 'under_review' && (!proposal || !current) && (
              <p className="hint">Create an active, unexpired proposal before approving this incident.</p>
            )}

            {item.status === 'approved' && (
              <div className="field-group">
                <label htmlFor="technician-select">Assign technician</label>
                {!techs.data ? (
                  <RemoteState error={techs.error} retry={techs.refresh} />
                ) : (
                  <select id="technician-select" value={technician} onChange={(e) => setTechnician(e.target.value)}>
                    <option value="">Select a technician…</option>
                    {techs.data.items.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.id}) · {t.department_id}
                      </option>
                    ))}
                  </select>
                )}
                <p className="hint">
                  Skills, availability, and current workload are not exposed by the registry. Backend re-validates approval &amp; proposal on submit.
                </p>
                <div className="controls">
                  <button
                    type="button"
                    className="btn-primary"
                    disabled={busy || !review || !technician || !current || !approval}
                    onClick={() =>
                      void submit('Assignment', { status: 'assigned', technician_id: technician }, `${base}/transition`, true)
                    }
                  >
                    <Icon name="wrench" size={16} />
                    <span>Confirm assignment</span>
                  </button>
                </div>
              </div>
            )}

            <ErrorBanner error={failure} className="mt-3" />
            {message && (
              <div className="alert-banner tone-good mt-3" role="status">
                <div className="alert-icon" aria-hidden="true">
                  <Icon name="check" size={18} />
                </div>
                <div className="alert-body">
                  <strong>Confirmed by backend</strong>
                  <p>{message}</p>
                </div>
              </div>
            )}
          </section>

          <section className="sub-panel">
            <span className="eyebrow">WORK ORDERS</span>
            <h3>Associated work orders</h3>
            {context.data.work_orders.length ? (
              <div className="card-stack">
                {context.data.work_orders.map((w) => (
                  <article className="evidence-card" key={w.id}>
                    <div className="card-top">
                      <strong className="mono">{w.id}</strong>
                      <StatusBadge value={w.status} />
                    </div>
                    <p className="hint">
                      Technician: <strong>{w.technician_id ?? 'Unassigned'}</strong> · Created {formatTimestamp(w.created_at)}
                    </p>
                  </article>
                ))}
              </div>
            ) : (
              <p className="hint">No associated work order yet.</p>
            )}
          </section>

          <section className={`sub-panel ${focusArea === 'audit' ? 'highlight-focus' : ''}`}>
            <span className="eyebrow">AUDIT TRAIL</span>
            <h3>Incident audit timeline</h3>
            <p className="hint">Incident-scoped persisted events only (no global audit endpoint).</p>
            {context.data.audit_events.length ? (
              <ol className="audit-timeline">
                {context.data.audit_events.map((a) => (
                  <li className="audit-item" key={a.id}>
                    <span className="audit-dot" aria-hidden="true" />
                    <div className="audit-content">
                      <div className="audit-top">
                        <strong className="mono">{a.action}</strong>
                        <span className="hint">{formatTimestamp(a.created_at)}</span>
                      </div>
                      <span className="hint">Actor: {a.actor_id}</span>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="hint">No recorded audit events for this incident.</p>
            )}
          </section>
        </div>
      </div>
    </section>
  );
}

export function MachineIntelligence({ id, onOpenIncident }: { id: string; onOpenIncident?: (incidentId: string) => void }) {
  const result = useLoad<Memory>(`/machines/${pathId(id)}/memory`);
  if (!result.data) {
    return (
      <section className="sub-panel">
        <span className="eyebrow">MACHINE MEMORY</span>
        <h3>Machine intelligence · {id.toUpperCase()}</h3>
        <RemoteState error={result.error} retry={result.refresh} loadingLabel="Loading machine memory…" />
      </section>
    );
  }
  const m = result.data;
  const maxFreq = Math.max(1, ...m.recurring_symptoms.map((s) => s.count));

  return (
    <section className="sub-panel">
      <div className="sub-panel-head">
        <div>
          <span className="eyebrow">MACHINE MEMORY · SYNTHETIC</span>
          <h3>{m.machine.name}</h3>
        </div>
        <StatusBadge value={m.machine.status} />
      </div>
      <p className="hint">
        {m.machine.id.toUpperCase()} · {m.machine.type} · {m.machine.location} · Last maintenance:{' '}
        <strong>{m.last_maintenance_date ? formatTimestamp(m.last_maintenance_date) : 'None recorded'}</strong>
      </p>
      <p className="hint">Synthetic history only; not approved repair guidance.</p>

      <div className="sub-section">
        <h4>Recurring symptom frequency</h4>
        {m.recurring_symptoms.length ? (
          <div className="bar-list">
            {m.recurring_symptoms.map((sym) => (
              <div className="bar-item" key={sym.symptoms}>
                <div className="bar-item-head">
                  <span>{sym.symptoms}</span>
                  <strong className="mono">{sym.count}×</strong>
                </div>
                <div className="bar-track" aria-hidden="true">
                  <div className="bar-fill tone-warn" style={{ width: `${Math.round((sym.count / maxFreq) * 100)}%` }} />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="hint">No recurring symptoms recorded.</p>
        )}
      </div>

      <div className="sub-section">
        <h4>Maintenance records ({m.maintenance_records.length})</h4>
        {m.maintenance_records.length ? (
          <div className="card-stack">
            {m.maintenance_records.slice(0, 6).map((rec) => (
              <div className="evidence-card" key={rec.id}>
                <div className="card-top">
                  <strong className="mono">{rec.id}</strong>
                  <span className="hint">{formatTimestamp(rec.performed_at)}</span>
                </div>
                <p>
                  <strong>Symptoms:</strong> {rec.symptoms}
                </p>
                <p className="hint">{rec.notes}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="hint">No maintenance records recorded.</p>
        )}
      </div>

      <div className="sub-section">
        <h4>Previous resolutions ({m.previous_resolutions.length})</h4>
        {m.previous_resolutions.length ? (
          <div className="card-stack">
            {m.previous_resolutions.slice(0, 5).map((res) => (
              <div className="evidence-card" key={res.source_id}>
                <div className="card-top">
                  <strong className="mono">{res.source_id}</strong>
                  <span className="hint">{formatTimestamp(res.timestamp)}</span>
                </div>
                <p>{res.resolution}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="hint">No previous resolutions recorded.</p>
        )}
      </div>

      <div className="sub-section">
        <p className="hint">
          <strong>Default assigned technician:</strong>{' '}
          {m.assigned_technician?.length
            ? m.assigned_technician.map((t) => `${t.name} (${t.id})`).join(', ')
            : 'None recorded'}
        </p>
        <div className="mt-2">
          <span className="hint">
            <strong>Related open incidents:</strong>{' '}
            {!m.open_incidents.length && 'None'}
          </span>
          {m.open_incidents.length > 0 && (
            <div className="meta-chips">
              {m.open_incidents.map((x) =>
                onOpenIncident ? (
                  <button
                    key={x.id}
                    type="button"
                    className="chip-btn mono"
                    onClick={() => onOpenIncident(x.id)}
                  >
                    {x.id} ({x.status.replaceAll('_', ' ')})
                  </button>
                ) : (
                  <span key={x.id} className="chip mono">
                    {x.id} ({x.status.replaceAll('_', ' ')})
                  </span>
                ),
              )}
            </div>
          )}
        </div>
        <p className="hint mt-2">
          <strong>Work orders:</strong> {m.work_orders.map((x) => `${x.id} (${x.status})`).join(', ') || 'None'}
        </p>
        {m.knowledge_documents && m.knowledge_documents.length > 0 && (
          <div className="mt-2">
            <h4>Illustrative machine-type notes (synthetic)</h4>
            <div className="card-stack">
              {m.knowledge_documents.map((doc) => (
                <div className="evidence-card" key={doc.id}>
                  <div className="card-top">
                    <strong>{doc.title}</strong>
                    <span className="chip mono">{doc.id} · {doc.provenance}</span>
                  </div>
                  <p className="hint">{doc.content}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

export function WorkOrders({ onOpenIncident }: { onOpenIncident?: (incidentId: string) => void }) {
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const data = useLoad<Page<WorkOrder>>(`/work-orders?limit=25&offset=${offset}`);
  const tableTitleId = useId();

  const filtered = data.data?.items.filter(
    (w) =>
      (!status || w.status === status) &&
      `${w.id} ${w.incident_id} ${w.machine_id} ${w.technician_id ?? ''}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <section className="panel" aria-labelledby={tableTitleId}>
      <div className="section-head">
        <div>
          <span className="eyebrow">DISPATCH MONITORING</span>
          <h2 id={tableTitleId}>Work orders</h2>
          <p className="hint">Read-only dispatch monitor · filters apply to current server page of 25.</p>
        </div>
        <button type="button" className="btn-secondary btn-sm" onClick={data.refresh}>
          <Icon name="refresh" size={14} />
          <span>Refresh</span>
        </button>
      </div>

      <search>
        <div className="filter-row">
          <label>
            <span>Search order, incident, or technician</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. wo1, m1, t1"
            />
          </label>
          <label>
            <span>Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">All statuses</option>
              {['assigned', 'in_progress', 'resolved', 'closed', 'cancelled'].map((s) => (
                <option key={s} value={s}>
                  {s.replaceAll('_', ' ')}
                </option>
              ))}
            </select>
          </label>
        </div>
      </search>

      {!data.data ? (
        <RemoteState error={data.error} retry={data.refresh} loadingLabel="Loading work orders…" />
      ) : (
        <>
          {!filtered?.length ? (
            <EmptyState icon="workOrder" title="No matching work orders" description="Adjust filters or page to inspect other orders." />
          ) : (
            <div className="table-wrap" tabIndex={0} role="region" aria-labelledby={tableTitleId}>
              <table>
                <caption className="visually-hidden">Work orders table</caption>
                <thead>
                  <tr>
                    <th scope="col">Work order</th>
                    <th scope="col">Incident</th>
                    <th scope="col">Machine</th>
                    <th scope="col">Technician</th>
                    <th scope="col">Status</th>
                    <th scope="col">Created</th>
                    {onOpenIncident && <th scope="col">Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((w) => (
                    <tr key={w.id}>
                      <td className="mono cell-id" data-label="Work order">
                        {w.id}
                      </td>
                      <td className="mono cell-id" data-label="Incident">
                        {w.incident_id}
                      </td>
                      <td data-label="Machine">
                        <span className="machine-tag">{w.machine_id.toUpperCase()}</span>
                      </td>
                      <td data-label="Technician">{w.technician_id ?? 'Unassigned'}</td>
                      <td data-label="Status">
                        <StatusBadge value={w.status} />
                      </td>
                      <td className="mono" data-label="Created">
                        {formatTimestamp(w.created_at)}
                      </td>
                      {onOpenIncident && (
                        <td data-label="Action">
                          <button type="button" className="btn-secondary btn-sm" onClick={() => onOpenIncident(w.incident_id)}>
                            Open incident
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination offset={offset} count={data.data.items.length} setOffset={setOffset} />
        </>
      )}
    </section>
  );
}

export function TechnicianDirectory({ onOpenIncident }: { onOpenIncident: (incidentId: string) => void }) {
  const techs = useLoad<Page<Technician>>('/technicians?limit=100');
  const approved = useLoad<Page<Incident>>('/incidents?limit=100');
  const readyToAssign = approved.data?.items.filter((i) => i.status === 'approved') ?? [];
  const headingId = useId();

  return (
    <div className="supervisor-stack">
      <section className="panel" aria-labelledby={headingId}>
        <div className="section-head">
          <div>
            <span className="eyebrow">SYNTHETIC ROSTER</span>
            <h2 id={headingId}>Technician registry</h2>
            <p className="hint">
              Available technician IDs (<span className="mono">t1</span>–<span className="mono">t10</span>). Skills, availability, and live workload are not modeled in this demo.
            </p>
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={techs.refresh}>
            <Icon name="refresh" size={14} />
            <span>Refresh</span>
          </button>
        </div>

        {!techs.data ? (
          <RemoteState error={techs.error} retry={techs.refresh} />
        ) : (
          <div className="tech-grid">
            {techs.data.items.map((t) => (
              <article className="evidence-card tech-card" key={t.id}>
                <div className="card-top">
                  <strong>{t.name}</strong>
                  <span className="machine-tag mono">{t.id}</span>
                </div>
                <p className="hint">Department: {t.department_id}</p>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="panel">
        <span className="eyebrow">READY FOR DISPATCH</span>
        <h2>Approved incidents awaiting technician assignment</h2>
        {!approved.data ? (
          <RemoteState error={approved.error} retry={approved.refresh} />
        ) : readyToAssign.length ? (
          <div className="card-stack">
            {readyToAssign.map((inc) => (
              <article className="evidence-card" key={inc.id}>
                <div className="card-top">
                  <div>
                    <strong className="mono">{inc.id}</strong>
                    <span className="machine-tag">{inc.machine_id.toUpperCase()}</span>
                  </div>
                  <SeverityBadge level={inc.severity} />
                </div>
                <p>{inc.symptoms}</p>
                <button type="button" className="btn-primary btn-sm" onClick={() => onOpenIncident(inc.id)}>
                  Assign technician
                </button>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState
            icon="approval"
            title="No approved incidents waiting"
            description="Approve a proposal on an incident under review to dispatch a technician."
          />
        )}
      </section>
    </div>
  );
}
