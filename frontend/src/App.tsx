import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Assistant, type ObservedProviderInfo } from './components/Assistant';
import {
  MachineIntelligence,
  SupervisorIncidents,
  SupervisorOverview,
  TechnicianDirectory,
  WorkOrders,
} from './components/Supervisor';
import { TechnicianWorkspace } from './components/Technician';
import {
  EmptyState,
  Icon,
  RemoteState,
  SeverityBadge,
  StatusBadge,
  formatTimestamp,
  type IconName,
} from './components/ui';
import {
  checkHealth,
  request,
  type Identity,
  type Incident,
  type Machine,
  type Page,
  type TechnicianIdentity,
} from './services/api';

type Section =
  | 'Overview'
  | 'AI Assistant'
  | 'Incidents'
  | 'Machines'
  | 'Duplicate Radar'
  | 'Approvals'
  | 'Work Orders'
  | 'Technicians'
  | 'Audit History';

const navigation: Record<'demo-worker' | 'demo-supervisor' | 'technician', Section[]> = {
  'demo-worker': ['AI Assistant', 'Incidents', 'Machines'],
  'demo-supervisor': [
    'Overview',
    'Incidents',
    'Machines',
    'Duplicate Radar',
    'Approvals',
    'Work Orders',
    'Technicians',
    'Audit History',
  ],
  technician: ['Work Orders', 'Incidents', 'Machines'],
};

const navFor = (identity: Identity) =>
  navigation[identity === 'demo-worker' || identity === 'demo-supervisor' ? identity : 'technician'];

const sectionIcons: Record<Section, IconName> = {
  Overview: 'overview',
  'AI Assistant': 'assistant',
  Incidents: 'incident',
  Machines: 'machine',
  'Duplicate Radar': 'radar',
  Approvals: 'approval',
  'Work Orders': 'workOrder',
  Technicians: 'technician',
  'Audit History': 'audit',
};

const sectionDescriptions: Record<Section, string> = {
  Overview: 'Live summary from the synthetic SQLite demonstration database.',
  'AI Assistant': 'Capture a synthetic report in English, हिन्दी, or मराठी, review the draft, and confirm explicitly.',
  Incidents: 'Authorized incident records scoped to your active demo identity.',
  Machines: 'Synthetic plant equipment registry and supervisor maintenance intelligence.',
  'Duplicate Radar': 'Inspect deterministic heuristic duplicate candidates for reported equipment issues.',
  Approvals: 'Review proposals and issue explicit human approval or rejection decisions.',
  'Work Orders': 'Monitor dispatched work orders and technician execution status.',
  Technicians: 'Browse the synthetic technician roster and assign approved incidents.',
  'Audit History': 'Inspect persisted incident-scoped audit events and closed-loop evidence.',
};

function roleDisplay(identity: Identity): { role: string; short: string; initials: string } {
  if (identity === 'demo-worker') return { role: 'Worker', short: 'demo-worker', initials: 'WK' };
  if (identity === 'demo-supervisor') return { role: 'Supervisor', short: 'demo-supervisor', initials: 'SV' };
  return { role: 'Technician', short: identity, initials: identity.toUpperCase() };
}

function useRemote<T>(path: string, identity: Identity) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    setData(null);
    setError(null);
    request<T>(path, identity)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (active) setError(err);
      });
    return () => {
      active = false;
    };
  }, [path, identity, version]);
  return { data, error, retry: () => setVersion((value) => value + 1) };
}

function Machines({ identity }: { identity: Identity }) {
  const records = useRemote<Page<Machine>>('/machines?limit=100', identity);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Machine | null>(null);
  const headingId = useId();
  const filtered = records.data?.items.filter((item) =>
    `${item.id} ${item.name} ${item.type} ${item.location} ${item.status}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="supervisor-stack">
      <section className="panel" aria-labelledby={headingId}>
        <div className="section-head">
          <div>
            <span className="eyebrow">EQUIPMENT REGISTRY</span>
            <h2 id={headingId}>Plant machines</h2>
            <p className="hint">Showing up to 100 synthetic machines ordered by ID.</p>
          </div>
          <div className="controls">
            <button type="button" className="btn-secondary btn-sm" onClick={records.retry}>
              <Icon name="refresh" size={14} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <search>
          <div className="filter-row">
            <label>
              <span>Search equipment</span>
              <input
                type="search"
                placeholder="ID, name, type, or zone…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          </div>
        </search>

        {!records.data ? (
          <RemoteState error={records.error} retry={records.retry} loadingLabel="Loading machine registry…" />
        ) : !filtered?.length ? (
          <EmptyState icon="machine" title="No matching machines" description="No machines in the first 100 records match your query." />
        ) : (
          <div className="table-wrap" tabIndex={0} role="region" aria-labelledby={headingId}>
            <table>
              <caption className="visually-hidden">Synthetic machine registry</caption>
              <thead>
                <tr>
                  <th scope="col">Machine</th>
                  <th scope="col">Type</th>
                  <th scope="col">Location</th>
                  <th scope="col">Status</th>
                  <th scope="col">Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.id} className={selected?.id === item.id ? 'row-selected' : ''}>
                    <td data-label="Machine">
                      <strong>{item.name}</strong>
                      <small className="mono">{item.id.toUpperCase()}</small>
                    </td>
                    <td data-label="Type">{item.type}</td>
                    <td data-label="Location">{item.location}</td>
                    <td data-label="Status">
                      <StatusBadge value={item.status} />
                    </td>
                    <td data-label="Action">
                      <button
                        type="button"
                        className={selected?.id === item.id ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                        onClick={() => setSelected(item)}
                      >
                        {selected?.id === item.id ? 'Viewing' : 'View details'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected && (
        <section className="panel detail-panel" aria-label={`Machine details for ${selected.name}`}>
          <div className="detail-header">
            <div>
              <span className="eyebrow">MACHINE DETAIL · SYNTHETIC</span>
              <div className="detail-title-row">
                <h2>{selected.name}</h2>
                <span className="machine-tag mono">{selected.id.toUpperCase()}</span>
                <StatusBadge value={selected.status} />
              </div>
              <p className="hint">
                {selected.type} · {selected.location}
              </p>
            </div>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setSelected(null)}>
              <Icon name="close" size={14} />
              <span>Close</span>
            </button>
          </div>

          {identity === 'demo-supervisor' ? (
            <MachineIntelligence id={selected.id} />
          ) : (
            <div className="inline-note tone-info">
              <Icon name="shield" size={16} />
              <span>
                Detailed maintenance history and resolutions are restricted to supervisors. Workers can view authorized observations inside an AI Assistant draft.
              </span>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

function Incidents({ identity }: { identity: Identity }) {
  const records = useRemote<Page<Incident>>('/incidents?limit=100', identity);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Incident | null>(null);
  const headingId = useId();
  const filtered = records.data?.items.filter((item) =>
    `${item.id} ${item.machine_id} ${item.symptoms} ${item.status}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <div className="supervisor-stack">
      <section className="panel" aria-labelledby={headingId}>
        <div className="section-head">
          <div>
            <span className="eyebrow">INCIDENT REGISTER</span>
            <h2 id={headingId}>Authorized incidents</h2>
            <p className="hint">Showing up to 100 records accessible to {identity}.</p>
          </div>
          <button type="button" className="btn-secondary btn-sm" onClick={records.retry}>
            <Icon name="refresh" size={14} />
            <span>Refresh</span>
          </button>
        </div>

        <search>
          <div className="filter-row">
            <label>
              <span>Search incidents</span>
              <input
                type="search"
                placeholder="ID, machine, symptom, or status…"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          </div>
        </search>

        {!records.data ? (
          <RemoteState error={records.error} retry={records.retry} loadingLabel="Loading authorized incidents…" />
        ) : !filtered?.length ? (
          <EmptyState
            icon="incident"
            title="No incidents found"
            description="No incidents match your query for this demo identity."
          />
        ) : (
          <div className="table-wrap" tabIndex={0} role="region" aria-labelledby={headingId}>
            <table>
              <caption className="visually-hidden">Authorized incident list</caption>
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
                {filtered.map((item) => (
                  <tr key={item.id} className={selected?.id === item.id ? 'row-selected' : ''}>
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
                    <td className="mono" data-label="Created">
                      {item.created_at.slice(0, 10)}
                    </td>
                    <td data-label="Action">
                      <button
                        type="button"
                        className={selected?.id === item.id ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'}
                        onClick={() => setSelected(item)}
                      >
                        {selected?.id === item.id ? 'Viewing' : 'Details'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {selected && (
        <section className="panel detail-panel" aria-label={`Incident details for ${selected.id}`}>
          <div className="detail-header">
            <div>
              <span className="eyebrow">INCIDENT RECORD · SYNTHETIC</span>
              <div className="detail-title-row">
                <h2 className="mono">{selected.id}</h2>
                <span className="machine-tag">{selected.machine_id.toUpperCase()}</span>
                <SeverityBadge level={selected.severity} />
                <StatusBadge value={selected.status} />
              </div>
              <p className="hint">Reported {formatTimestamp(selected.created_at)}</p>
            </div>
            <button type="button" className="btn-ghost btn-sm" onClick={() => setSelected(null)}>
              <Icon name="close" size={14} />
              <span>Close</span>
            </button>
          </div>
          <div className="evidence-card">
            <span className="fact-label">Recorded symptoms</span>
            <p>{selected.symptoms}</p>
          </div>
        </section>
      )}
    </div>
  );
}

export function App() {
  const [identity, setIdentity] = useState<Identity>('demo-worker');
  const [section, setSection] = useState<Section>('AI Assistant');
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | undefined>(undefined);
  const [apiHealth, setApiHealth] = useState<'checking' | 'ok' | 'error'>('checking');
  const [observedProviders, setObservedProviders] = useState<{
    voice: string;
    chat: string;
    knowledge: string;
  }>({
    voice: 'Not yet invoked',
    chat: 'Not yet invoked',
    knowledge: 'Not yet invoked',
  });

  const mobileToggleRef = useRef<HTMLButtonElement | null>(null);
  const identitySelectId = useId();
  const roleInfo = roleDisplay(identity);

  useEffect(() => {
    document.title = `${section} · FactoryVoice AI`;
  }, [section]);

  useEffect(() => {
    let live = true;
    checkHealth()
      .then(() => {
        if (live) setApiHealth('ok');
      })
      .catch(() => {
        if (live) setApiHealth('error');
      });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        mobileToggleRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const handleProviderObserved = useCallback((info: ObservedProviderInfo) => {
    setObservedProviders((prev) => ({
      ...prev,
      ...(info.voice ? { voice: info.voice } : {}),
      ...(info.chat ? { chat: info.chat } : {}),
    }));
  }, []);

  const handleKnowledgeObserved = useCallback((statusLabel: string) => {
    setObservedProviders((prev) => (prev.knowledge === statusLabel ? prev : { ...prev, knowledge: statusLabel }));
  }, []);

  function changeIdentity(value: Identity) {
    setIdentity(value);
    setSection(navFor(value)[0]);
    setSelectedIncidentId(undefined);
    setMobileOpen(false);
  }

  function openSupervisorIncident(incidentId: string) {
    setSelectedIncidentId(incidentId);
    setSection('Incidents');
    setMobileOpen(false);
  }

  const supervisorFocus =
    section === 'Duplicate Radar'
      ? 'duplicates'
      : section === 'Approvals'
        ? 'approvals'
        : section === 'Audit History'
          ? 'audit'
          : 'all';

  return (
    <div className={`app-shell ${collapsed ? 'collapsed' : ''}`}>
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      {mobileOpen && (
        <div
          className="drawer-scrim"
          aria-hidden="true"
          onClick={() => {
            setMobileOpen(false);
            mobileToggleRef.current?.focus();
          }}
        />
      )}

      <aside id="app-sidebar" className={`sidebar ${mobileOpen ? 'mobile-open' : ''}`} aria-label="Workspace sidebar">
        <div className="sidebar-top">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <Icon name="assistant" size={20} />
            </span>
            <div className="brand-copy">
              <strong>FactoryVoice AI</strong>
              <small>From Voice to Resolution</small>
            </div>
          </div>
          {mobileOpen && (
            <button
              type="button"
              className="btn-ghost btn-sm mobile-close"
              aria-label="Close navigation drawer"
              onClick={() => {
                setMobileOpen(false);
                mobileToggleRef.current?.focus();
              }}
            >
              <Icon name="close" size={18} />
            </button>
          )}
        </div>

        <div className="nav-label">
          <span>{roleInfo.role.toUpperCase()} WORKSPACE</span>
        </div>

        <nav aria-label="Primary">
          {navFor(identity).map((item) => {
            const active = section === item;
            return (
              <button
                key={item}
                type="button"
                className={`nav-item ${active ? 'active' : ''}`}
                onClick={() => {
                  setSection(item);
                  setMobileOpen(false);
                }}
                aria-current={active ? 'page' : undefined}
              >
                <span className="nav-icon" aria-hidden="true">
                  <Icon name={sectionIcons[item]} size={18} />
                </span>
                <span className="nav-text">{item}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="safety-box">
            <div className="safety-head">
              <Icon name="shield" size={15} />
              <strong>Human-in-the-loop</strong>
            </div>
            <p>AI drafts &amp; radar are advisory. Humans approve, assign, and resolve.</p>
          </div>
          <button
            type="button"
            className="collapse-button"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed(!collapsed)}
          >
            <Icon name={collapsed ? 'chevronRight' : 'chevronLeft'} size={16} />
            <span>{collapsed ? '' : 'Collapse sidebar'}</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button
              ref={mobileToggleRef}
              type="button"
              className="mobile-menu"
              onClick={() => setMobileOpen(!mobileOpen)}
              aria-label="Toggle navigation drawer"
              aria-expanded={mobileOpen}
              aria-controls="app-sidebar"
            >
              <Icon name="menu" size={20} />
            </button>
            <nav className="breadcrumbs" aria-label="Breadcrumb">
              <span>FactoryVoice AI</span>
              <span aria-hidden="true">/</span>
              <span>{roleInfo.role}</span>
              <span aria-hidden="true">/</span>
              <strong>{section}</strong>
            </nav>
          </div>

          <div className="top-actions">
            <span className="demo-badge" title="Self-asserted development demo identity; not real authentication">
              <span className="pulse-dot" aria-hidden="true" />
              <span>SYNTHETIC DEMO · NO AUTH</span>
            </span>

            <div className="identity-switcher">
              <label htmlFor={identitySelectId} className="visually-hidden">
                Select demo identity
              </label>
              <select
                id={identitySelectId}
                value={identity}
                onChange={(event) => changeIdentity(event.target.value as Identity)}
              >
                <option value="demo-worker">Worker · demo-worker</option>
                <option value="demo-supervisor">Supervisor · demo-supervisor</option>
                {Array.from({ length: 10 }, (_, i) => (
                  <option key={i + 1} value={`t${i + 1}`}>
                    Technician · t{i + 1}
                  </option>
                ))}
              </select>
            </div>

            <div className="profile-pill" aria-label={`Active demo profile ${roleInfo.role} ${roleInfo.short}`}>
              <span className="avatar" aria-hidden="true">
                {roleInfo.initials}
              </span>
              <div className="profile-meta">
                <strong>{roleInfo.role}</strong>
                <small className="mono">{roleInfo.short}</small>
              </div>
            </div>
          </div>
        </header>

        <div className="telemetry-strip" aria-label="System and provider transparency status">
          <div className="telemetry-item">
            <span className={`dot ${apiHealth === 'ok' ? 'dot-good' : apiHealth === 'error' ? 'dot-danger' : 'dot-warn'}`} aria-hidden="true" />
            <span>
              API: <strong>{apiHealth === 'ok' ? 'Local OK' : apiHealth === 'error' ? 'Unreachable' : 'Checking…'}</strong>
            </span>
          </div>
          <div className="telemetry-item">
            <span>
              Voice: <strong className="mono">{observedProviders.voice}</strong>
            </span>
          </div>
          <div className="telemetry-item">
            <span>
              Chat: <strong className="mono">{observedProviders.chat}</strong>
            </span>
          </div>
          <div className="telemetry-item">
            <span>
              Knowledge: <strong className="mono">{observedProviders.knowledge}</strong>
            </span>
          </div>
          <div className="telemetry-item telemetry-warn">
            <span>Gemini Enterprise: Not connected</span>
          </div>
        </div>

        <main className="content" key={identity}>
          <div className="page-header">
            <div>
              <span className="eyebrow">FACTORYVOICE AI · FROM VOICE TO RESOLUTION</span>
              <h1 id="main-content" tabIndex={-1}>
                {section}
              </h1>
              <p>{sectionDescriptions[section]}</p>
            </div>
            <div className="header-meta">
              <span className="badge">Identity: {roleInfo.short} (demo)</span>
              <span className="badge badge-warn">Synthetic Data Only</span>
            </div>
          </div>

          {section === 'Overview' && identity === 'demo-supervisor' && (
            <SupervisorOverview onOpenIncident={openSupervisorIncident} />
          )}

          {section === 'AI Assistant' && identity === 'demo-worker' && (
            <Assistant onProviderObserved={handleProviderObserved} />
          )}

          {section === 'Machines' && <Machines identity={identity} />}

          {section === 'Incidents' &&
            (identity === 'demo-supervisor' ? (
              <SupervisorIncidents
                initialId={selectedIncidentId}
                focusArea="all"
                onKnowledgeObserved={handleKnowledgeObserved}
              />
            ) : (
              <Incidents identity={identity} />
            ))}

          {identity === 'demo-supervisor' && ['Duplicate Radar', 'Approvals', 'Audit History'].includes(section) && (
            <SupervisorIncidents
              initialId={selectedIncidentId}
              focusArea={supervisorFocus}
              onKnowledgeObserved={handleKnowledgeObserved}
            />
          )}

          {identity === 'demo-supervisor' && section === 'Work Orders' && (
            <WorkOrders onOpenIncident={openSupervisorIncident} />
          )}

          {identity === 'demo-supervisor' && section === 'Technicians' && (
            <TechnicianDirectory onOpenIncident={openSupervisorIncident} />
          )}

          {identity !== 'demo-worker' && identity !== 'demo-supervisor' && section === 'Work Orders' && (
            <TechnicianWorkspace key={identity} identity={identity as TechnicianIdentity} />
          )}
        </main>
      </div>
    </div>
  );
}
