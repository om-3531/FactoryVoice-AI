import { useEffect, useId, useState } from 'react';
import { request, type Page, type TechnicianContext, type TechnicianIdentity, type WorkOrder } from '../services/api';
import {
  EmptyState,
  ErrorBanner,
  Icon,
  LifecycleTimeline,
  RemoteState,
  SeverityBadge,
  StatusBadge,
  buildTechnicianLifecycle,
  formatTimestamp,
} from './ui';

function useRemote<T>(path: string, identity: TechnicianIdentity, revision: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    setError(null);
    request<T>(path, identity)
      .then((value) => {
        if (live) setData(value);
      })
      .catch((err) => {
        if (live) setError(err);
      });
    return () => {
      live = false;
    };
  }, [path, identity, revision]);
  return { data, error };
}

function WorkCard({
  order,
  identity,
  revision,
  selected,
  open,
}: {
  order: WorkOrder;
  identity: TechnicianIdentity;
  revision: number;
  selected: boolean;
  open: () => void;
}) {
  const context = useRemote<TechnicianContext>(
    `/work-orders/${encodeURIComponent(order.id)}/technician-context`,
    identity,
    revision,
  );

  return (
    <article className={`work-card ${selected ? 'is-selected' : ''}`}>
      <div className="work-card-top">
        <div>
          <span className="eyebrow">WORK ORDER</span>
          <h3 className="mono">{order.id}</h3>
        </div>
        <StatusBadge value={order.status} />
      </div>

      <div className="work-card-meta">
        <span className="machine-tag">{order.machine_id.toUpperCase()}</span>
        <span className="mono subtle">Incident {order.incident_id}</span>
        {context.data && <SeverityBadge level={context.data.incident.severity} />}
      </div>

      {context.data ? (
        <div className="work-card-body">
          <p className="work-machine">
            <strong>{context.data.machine.name}</strong> · {context.data.machine.location}
          </p>
          <p className="work-symptoms">{context.data.incident.symptoms}</p>
          <div className="approved-action-chip">
            <span className="fact-label">Approved action</span>
            <p>{context.data.approved_action ?? 'Not available for this seeded historical record'}</p>
          </div>
        </div>
      ) : context.error ? (
        <ErrorBanner error={context.error} />
      ) : (
        <p className="hint" role="status">
          Loading assignment details…
        </p>
      )}

      <div className="work-card-foot">
        <span className="hint">Assigned {formatTimestamp(order.created_at)}</span>
        <button type="button" className={selected ? 'btn-primary' : 'btn-secondary'} onClick={open}>
          <Icon name="wrench" size={16} />
          <span>{selected ? 'Viewing order' : 'Open work order'}</span>
        </button>
      </div>
    </article>
  );
}

function WorkOrderDetail({
  id,
  identity,
  revision,
  refresh,
  close,
}: {
  id: string;
  identity: TechnicianIdentity;
  revision: number;
  refresh: () => void;
  close: () => void;
}) {
  const state = useRemote<TechnicianContext>(
    `/work-orders/${encodeURIComponent(id)}/technician-context`,
    identity,
    revision,
  );
  const [notes, setNotes] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [message, setMessage] = useState('');
  const resolutionId = useId();
  const resolutionHintId = useId();

  async function transition(status: 'in_progress' | 'resolved') {
    if (!state.data || busy || !confirmed || (status === 'resolved' && !notes.trim())) return;
    setBusy(true);
    setError(null);
    setMessage('');
    try {
      await request(`/incidents/${encodeURIComponent(state.data.incident.id)}/transition`, identity, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          status,
          ...(status === 'resolved' ? { resolution: notes.trim() } : {}),
        }),
      });
      setConfirmed(false);
      setMessage(
        status === 'resolved'
          ? 'Resolution persisted by server. Synthetic maintenance history updated.'
          : 'Work started and confirmed by server.',
      );
      refresh();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  if (!state.data) {
    return (
      <section className="panel detail-panel">
        <div className="section-head">
          <h2>Work order {id}</h2>
          <button type="button" className="btn-ghost btn-sm" onClick={close}>
            Close
          </button>
        </div>
        <RemoteState error={state.error} retry={refresh} loadingLabel="Loading assignment context…" />
      </section>
    );
  }

  const { work_order, incident, machine, approved_action } = state.data;
  const steps = buildTechnicianLifecycle({
    workOrder: work_order,
    status: incident.status,
    resolution: incident.resolution,
  });

  return (
    <section className="panel detail-panel" aria-label={`Assigned work order ${work_order.id}`}>
      <div className="detail-header">
        <div>
          <span className="eyebrow">ASSIGNED WORK · SCOPED TO {identity.toUpperCase()}</span>
          <div className="detail-title-row">
            <h2 className="mono">{work_order.id}</h2>
            <span className="machine-tag">{machine.id.toUpperCase()}</span>
            <SeverityBadge level={incident.severity} />
            <StatusBadge value={incident.status} />
          </div>
          <p className="hint">
            <strong>{machine.name}</strong> · {machine.type} · {machine.location} · Assigned {formatTimestamp(work_order.created_at)}
          </p>
        </div>
        <div className="controls">
          <button type="button" className="btn-secondary btn-sm" onClick={refresh} disabled={busy}>
            <Icon name="refresh" size={14} />
            <span>Refresh</span>
          </button>
          <button type="button" className="btn-ghost btn-sm" onClick={close}>
            <Icon name="close" size={14} />
            <span>Close</span>
          </button>
        </div>
      </div>

      <LifecycleTimeline steps={steps} title="Technician work-order progress" />

      <div className="tech-detail-grid">
        <div className="evidence-card">
          <span className="fact-label">Reported symptoms (Incident {incident.id})</span>
          <p>{incident.symptoms}</p>
          <div className="approved-action-box">
            <span className="fact-label">Supervisor-approved action</span>
            <p>{approved_action ?? 'No supervisor approval action recorded for this seeded work order.'}</p>
          </div>
          <p className="hint">
            Assignment-scoped view: supervisor maintenance history and unrelated incidents are intentionally hidden. Synthetic records are not approved repair instructions.
          </p>
        </div>

        <div className="evidence-card tech-action-card">
          {incident.resolution && (
            <div className="resolution-highlight">
              <span className="fact-label">Recorded resolution</span>
              <p>{incident.resolution}</p>
            </div>
          )}

          {incident.status === 'assigned' && (
            <div className="action-stage">
              <h3>Start work</h3>
              <p className="hint">Confirm before moving this assignment into active work.</p>
              <label className="check consent-check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  disabled={busy}
                />
                <span>I confirm I am starting this assigned work order.</span>
              </label>
              <button
                type="button"
                className="btn-primary btn-lg btn-block"
                disabled={busy || !confirmed}
                onClick={() => void transition('in_progress')}
              >
                <Icon name="wrench" size={18} />
                <span>{busy ? 'Starting work…' : 'Start work'}</span>
              </button>
            </div>
          )}

          {incident.status === 'in_progress' && (
            <div className="action-stage">
              <h3>Submit resolution</h3>
              <div className="field-group">
                <label htmlFor={resolutionId}>Resolution notes (required)</label>
                <p id={resolutionHintId} className="hint">
                  Describe the inspection and completed repair accurately. Saved resolution enters synthetic machine maintenance history.
                </p>
                <textarea
                  id={resolutionId}
                  aria-describedby={resolutionHintId}
                  rows={5}
                  maxLength={5000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Describe completed inspection, parts checked, and operational verification…"
                />
                <span className="char-counter mono">{notes.length} / 5000</span>
              </div>
              <label className="check consent-check">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  disabled={busy}
                />
                <span>I confirm these notes accurately describe the completed work.</span>
              </label>
              <button
                type="button"
                className="btn-primary btn-lg btn-block"
                disabled={busy || !confirmed || !notes.trim()}
                onClick={() => void transition('resolved')}
              >
                <Icon name="check" size={18} />
                <span>{busy ? 'Submitting resolution…' : 'Confirm resolution'}</span>
              </button>
            </div>
          )}

          {!['assigned', 'in_progress'].includes(incident.status) && (
            <div className="inline-note tone-good">
              <Icon name="check" size={16} />
              <span>No further technician action is required for status "{incident.status.replaceAll('_', ' ')}".</span>
            </div>
          )}

          {error ? (
            <div className="mt-3">
              <ErrorBanner error={error} onRetry={refresh} />
              <p className="hint mt-2">
                Your resolution notes are preserved above. Resolution is not idempotent — refresh status before retrying if the previous outcome was uncertain.
              </p>
            </div>
          ) : null}

          {message && (
            <div className="alert-banner tone-good mt-3" role="status">
              <div className="alert-icon" aria-hidden="true">
                <Icon name="check" size={18} />
              </div>
              <div className="alert-body">
                <strong>Confirmed by server</strong>
                <p>{message}</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export function TechnicianWorkspace({ identity }: { identity: TechnicianIdentity }) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const headingId = useId();

  const list = useRemote<Page<WorkOrder>>(`/work-orders?limit=25&offset=${offset}`, identity, revision);
  const refresh = () => setRevision((n) => n + 1);

  const items = list.data?.items.filter(
    (w) =>
      `${w.id} ${w.incident_id} ${w.machine_id}`.toLowerCase().includes(query.toLowerCase()) &&
      (!status || w.status === status),
  );

  return (
    <div className="technician-workspace">
      {selected && (
        <WorkOrderDetail
          key={`${identity}:${selected}`}
          id={selected}
          identity={identity}
          revision={revision}
          refresh={refresh}
          close={() => setSelected('')}
        />
      )}

      <section className="panel" aria-labelledby={headingId}>
        <div className="section-head">
          <div>
            <span className="eyebrow">ASSIGNED WORK QUEUE · {identity.toUpperCase()}</span>
            <h2 id={headingId}>My assigned work orders</h2>
            <p className="hint">
              Showing {list.data?.items.length ?? 0} assigned record(s) on this page. Filters apply to the current server page only.
            </p>
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={refresh}>
            <Icon name="refresh" size={14} />
            <span>Refresh</span>
          </button>
        </div>

        <search>
          <div className="filter-row">
            <label>
              <span>Search order, incident, or machine</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. wo1, m1"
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

        {!list.data ? (
          <RemoteState error={list.error} retry={refresh} loadingLabel="Loading assigned work orders…" />
        ) : (
          <>
            {items?.length ? (
              <div className="work-card-grid">
                {items.map((order) => (
                  <WorkCard
                    key={order.id}
                    order={order}
                    identity={identity}
                    revision={revision}
                    selected={selected === order.id}
                    open={() => setSelected(order.id)}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                icon="workOrder"
                title="No matching work orders"
                description="No assigned work orders match your current page and filter."
              />
            )}
            <div className="pagination-bar">
              <span className="hint">
                Offset {offset} · Page size 25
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
                  disabled={list.data.items.length < 25}
                  onClick={() => setOffset(offset + 25)}
                >
                  <span>Next</span>
                  <Icon name="chevronRight" size={14} />
                </button>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
