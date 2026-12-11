import { describeError, type ApprovalRecord, type AuditEvent, type Proposal, type WorkOrder } from '../services/api';

export type IconName =
  | 'overview'
  | 'assistant'
  | 'incident'
  | 'machine'
  | 'radar'
  | 'approval'
  | 'workOrder'
  | 'technician'
  | 'audit'
  | 'shield'
  | 'alert'
  | 'check'
  | 'clock'
  | 'refresh'
  | 'menu'
  | 'close'
  | 'chevronLeft'
  | 'chevronRight'
  | 'doc'
  | 'mic'
  | 'stop'
  | 'send'
  | 'wrench';

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const props = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.85,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    className: 'ui-icon',
  };

  switch (name) {
    case 'overview':
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="9" rx="1.5" />
          <rect x="14" y="3" width="7" height="5" rx="1.5" />
          <rect x="14" y="12" width="7" height="9" rx="1.5" />
          <rect x="3" y="16" width="7" height="5" rx="1.5" />
        </svg>
      );
    case 'assistant':
      return (
        <svg {...props}>
          <path d="M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z" />
          <path d="M19 10v1a7 7 0 0 1-14 0v-1" />
          <path d="M12 18v3" />
          <path d="M8 21h8" />
        </svg>
      );
    case 'mic':
      return (
        <svg {...props}>
          <rect x="9" y="2.5" width="6" height="11" rx="3" />
          <path d="M5 10.5v1a7 7 0 0 0 14 0v-1" />
          <path d="M12 18.5V22" />
          <path d="M8.5 22h7" />
        </svg>
      );
    case 'stop':
      return (
        <svg {...props}>
          <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'incident':
      return (
        <svg {...props}>
          <path d="M10.3 3.9 2.4 17.5a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
          <path d="M12 9v4" />
          <path d="M12 17h.01" />
        </svg>
      );
    case 'machine':
      return (
        <svg {...props}>
          <rect x="4" y="4" width="16" height="16" rx="2" />
          <circle cx="12" cy="12" r="3.5" />
          <path d="M12 4v2M12 18v2M4 12h2M18 12h2" />
        </svg>
      );
    case 'radar':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="4.5" />
          <path d="M12 12 18.5 5.5" />
        </svg>
      );
    case 'approval':
      return (
        <svg {...props}>
          <path d="M9 12.5 11.2 14.7 15.5 10" />
          <path d="M12 2.5 4 6v6c0 5 3.4 8.6 8 9.8 4.6-1.2 8-4.8 8-9.8V6l-8-3.5Z" />
        </svg>
      );
    case 'workOrder':
      return (
        <svg {...props}>
          <rect x="5" y="4" width="14" height="17" rx="2" />
          <path d="M9 4V2.5h6V4" />
          <path d="M9 10h6M9 14h6M9 18h4" />
        </svg>
      );
    case 'technician':
      return (
        <svg {...props}>
          <circle cx="12" cy="7.5" r="3.5" />
          <path d="M5 20a7 7 0 0 1 14 0" />
        </svg>
      );
    case 'audit':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...props}>
          <path d="M12 2.5 4.5 5.8v5.7c0 4.8 3.2 8.7 7.5 10 4.3-1.3 7.5-5.2 7.5-10V5.8L12 2.5Z" />
        </svg>
      );
    case 'alert':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v5" />
          <path d="M12 16.2h.01" />
        </svg>
      );
    case 'check':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="m8.5 12.2 2.3 2.3 4.7-4.8" />
        </svg>
      );
    case 'clock':
      return (
        <svg {...props}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7.5V12l3 1.5" />
        </svg>
      );
    case 'refresh':
      return (
        <svg {...props}>
          <path d="M20 5v5h-5" />
          <path d="M4 19v-5h5" />
          <path d="M6.5 9A7 7 0 0 1 18.6 7L20 10M4 14l1.4 3A7 7 0 0 0 17.5 15" />
        </svg>
      );
    case 'menu':
      return (
        <svg {...props}>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      );
    case 'close':
      return (
        <svg {...props}>
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      );
    case 'chevronLeft':
      return (
        <svg {...props}>
          <path d="m14.5 6-6 6 6 6" />
        </svg>
      );
    case 'chevronRight':
      return (
        <svg {...props}>
          <path d="m9.5 6 6 6-6 6" />
        </svg>
      );
    case 'doc':
      return (
        <svg {...props}>
          <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Z" />
          <path d="M14 3v6h6M8 13h8M8 17h5" />
        </svg>
      );
    case 'send':
      return (
        <svg {...props}>
          <path d="M21 3 10 14" />
          <path d="m21 3-7 18-4-7-7-4 18-7Z" />
        </svg>
      );
    case 'wrench':
      return (
        <svg {...props}>
          <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4l-5.6 5.6a1.5 1.5 0 0 0 2.1 2.1l5.6-5.6a4 4 0 0 0 5.4-5.4l-2.2 2.2-2.1-2.1 2.2-2.2Z" />
        </svg>
      );
  }
}

type BadgeTone = 'good' | 'info' | 'warn' | 'danger' | 'neutral';

const STATUS_TONES: Record<string, BadgeTone> = {
  operational: 'good',
  resolved: 'good',
  closed: 'good',
  active: 'info',
  approved: 'info',
  assigned: 'info',
  in_progress: 'warn',
  under_review: 'warn',
  reported: 'warn',
  degraded: 'warn',
  maintenance: 'warn',
  offline: 'danger',
  out_of_service: 'danger',
  rejected: 'danger',
  cancelled: 'neutral',
  superseded: 'neutral',
};

export function StatusBadge({ value }: { value: string }) {
  const normalized = value.toLowerCase();
  const tone = STATUS_TONES[normalized] ?? 'neutral';
  const marker = tone === 'good' ? '✓' : tone === 'danger' ? '!' : tone === 'warn' ? '●' : '◆';
  return (
    <span className={`status-badge tone-${tone}`}>
      <span className="status-marker" aria-hidden="true">
        {marker}
      </span>
      <span>{value.replaceAll('_', ' ')}</span>
    </span>
  );
}

const SEVERITY_LABELS: Record<number, { label: string; tone: BadgeTone }> = {
  1: { label: 'S1 · Minor', tone: 'neutral' },
  2: { label: 'S2 · Low', tone: 'info' },
  3: { label: 'S3 · Moderate', tone: 'warn' },
  4: { label: 'S4 · High', tone: 'danger' },
  5: { label: 'S5 · Critical', tone: 'danger' },
};

export function SeverityBadge({ level }: { level: number }) {
  const info = SEVERITY_LABELS[level] ?? { label: `S${level}`, tone: 'neutral' as BadgeTone };
  return <span className={`severity-badge tone-${info.tone}`}>{info.label}</span>;
}

export function ErrorBanner({
  error,
  onRetry,
  className = '',
}: {
  error: unknown;
  onRetry?: () => void;
  className?: string;
}) {
  if (!error) return null;
  const info = describeError(error);
  return (
    <div className={`alert-banner tone-danger ${className}`} role="alert">
      <div className="alert-icon" aria-hidden="true">
        <Icon name="alert" size={18} />
      </div>
      <div className="alert-body">
        <strong>{info.title}</strong>
        <p>{info.message}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn-secondary btn-sm" onClick={onRetry}>
          <Icon name="refresh" size={14} />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}

export function LoadingState({ label = 'Loading records…' }: { label?: string }) {
  return (
    <div className="loading-state" role="status" aria-live="polite">
      <div className="loading-bars" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <p>{label}</p>
    </div>
  );
}

export function EmptyState({
  icon = 'doc',
  title,
  description,
  action,
}: {
  icon?: IconName;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon" aria-hidden="true">
        <Icon name={icon} size={22} />
      </div>
      <strong>{title}</strong>
      <p>{description}</p>
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function RemoteState({
  error,
  retry,
  loadingLabel,
}: {
  error: unknown;
  retry: () => void;
  loadingLabel?: string;
}) {
  if (error) {
    return <ErrorBanner error={error} onRetry={retry} />;
  }
  return <LoadingState label={loadingLabel} />;
}

export type LifecycleStep = {
  key: string;
  label: string;
  state: 'done' | 'current' | 'pending' | 'terminal' | 'unrecorded';
  evidence: string;
};

export function formatTimestamp(iso: string | null | undefined): string {
  if (!iso) return '—';
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Date(parsed).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function buildSupervisorLifecycle(params: {
  status: string;
  createdAt: string;
  resolution: string | null;
  proposals: Proposal[];
  approvals: ApprovalRecord[];
  workOrders: WorkOrder[];
  auditEvents: AuditEvent[];
}): LifecycleStep[] {
  const { status, createdAt, resolution, proposals, approvals, workOrders, auditEvents } = params;
  const auditByAction = new Map<string, AuditEvent>();
  for (const event of auditEvents) {
    if (!auditByAction.has(event.action)) auditByAction.set(event.action, event);
  }

  const isTerminalCancel = status === 'rejected' || status === 'cancelled';
  const reviewEvent = auditByAction.get('incident.under_review');
  const inProgressEvent = auditByAction.get('incident.in_progress');
  const resolvedEvent = auditByAction.get('incident.resolved');
  const maintenanceEvent = auditByAction.get('maintenance.recorded');

  const latestProposal = proposals[0];
  const latestApproval = approvals[0];
  const latestWorkOrder = workOrders[0];

  const pastReview = ['under_review', 'approved', 'assigned', 'in_progress', 'resolved', 'closed'].includes(status);
  const pastApproval = ['approved', 'assigned', 'in_progress', 'resolved', 'closed'].includes(status);
  const pastAssignment = ['assigned', 'in_progress', 'resolved', 'closed'].includes(status);
  const pastInProgress = ['in_progress', 'resolved', 'closed'].includes(status);
  const isResolved = status === 'resolved' || status === 'closed';

  const steps: LifecycleStep[] = [
    {
      key: 'reported',
      label: 'Reported',
      state: 'done',
      evidence: `Persisted ${formatTimestamp(createdAt)}`,
    },
    {
      key: 'review',
      label: 'Supervisor review',
      state: reviewEvent
        ? 'done'
        : status === 'reported'
          ? 'current'
          : pastReview
            ? 'unrecorded'
            : isTerminalCancel && proposals.length > 0
              ? 'done'
              : 'pending',
      evidence: reviewEvent
        ? `${reviewEvent.actor_id} · ${formatTimestamp(reviewEvent.created_at)}`
        : status === 'reported'
          ? 'Awaiting supervisor review'
          : pastReview
            ? 'No review audit row (seeded)'
            : 'Pending',
    },
    {
      key: 'proposal',
      label: 'Proposal',
      state: latestProposal
        ? latestProposal.status === 'rejected'
          ? 'terminal'
          : 'done'
        : status === 'under_review'
          ? 'current'
          : pastApproval
            ? 'unrecorded'
            : 'pending',
      evidence: latestProposal
        ? `${latestProposal.id.slice(0, 8)} v${latestProposal.version} (${latestProposal.status})`
        : status === 'under_review'
          ? 'Action proposal needed'
          : pastApproval
            ? 'No proposal record (seeded)'
            : 'Not created',
    },
    {
      key: 'approval',
      label: status === 'rejected' ? 'Rejected' : 'Approval',
      state:
        status === 'rejected'
          ? 'terminal'
          : latestApproval
            ? 'done'
            : status === 'under_review' && latestProposal?.status === 'active'
              ? 'current'
              : pastApproval
                ? 'unrecorded'
                : 'pending',
      evidence:
        status === 'rejected'
          ? `Rejected (${auditByAction.get('incident.rejected')?.actor_id ?? 'supervisor'})`
          : latestApproval
            ? `${latestApproval.supervisor_id} · ${formatTimestamp(latestApproval.created_at)}`
            : pastApproval
              ? 'No approval record (seeded)'
              : 'Human approval required',
    },
    {
      key: 'assignment',
      label: 'Assignment',
      state: latestWorkOrder
        ? 'done'
        : status === 'approved'
          ? 'current'
          : pastAssignment
            ? 'unrecorded'
            : 'pending',
      evidence: latestWorkOrder
        ? `${latestWorkOrder.id} → ${latestWorkOrder.technician_id ?? 'unassigned'}`
        : status === 'approved'
          ? 'Ready to assign technician'
          : 'Not assigned',
    },
    {
      key: 'in_progress',
      label: 'In progress',
      state: inProgressEvent
        ? 'done'
        : status === 'in_progress'
          ? 'current'
          : status === 'assigned'
            ? 'current'
            : pastInProgress
              ? 'unrecorded'
              : 'pending',
      evidence: inProgressEvent
        ? `${inProgressEvent.actor_id} · ${formatTimestamp(inProgressEvent.created_at)}`
        : status === 'in_progress'
          ? 'Technician working'
          : status === 'assigned'
            ? 'Awaiting technician start'
            : isResolved
              ? 'No start event recorded'
              : 'Pending',
    },
    {
      key: 'resolved',
      label: 'Resolved',
      state:
        isResolved && (resolvedEvent || resolution)
          ? 'done'
          : status === 'in_progress'
            ? 'current'
            : isResolved
              ? 'unrecorded'
              : 'pending',
      evidence: resolvedEvent
        ? `${resolvedEvent.actor_id} · ${formatTimestamp(resolvedEvent.created_at)}`
        : resolution
          ? 'Resolution recorded'
          : status === 'in_progress'
            ? 'Awaiting resolution notes'
            : 'Pending',
    },
    {
      key: 'maintenance',
      label: 'History updated',
      state: maintenanceEvent
        ? 'done'
        : isResolved
          ? 'unrecorded'
          : 'pending',
      evidence: maintenanceEvent
        ? `Recorded · ${formatTimestamp(maintenanceEvent.created_at)}`
        : 'Recorded on resolution',
    },
  ];

  return steps;
}

export function buildTechnicianLifecycle(params: {
  workOrder: WorkOrder;
  status: string;
  resolution: string | null;
}): LifecycleStep[] {
  const { workOrder, status, resolution } = params;
  const isInProgress = status === 'in_progress';
  const isResolved = status === 'resolved' || status === 'closed';
  return [
    {
      key: 'assigned',
      label: 'Assigned',
      state: 'done',
      evidence: `${workOrder.id} · ${formatTimestamp(workOrder.created_at)}`,
    },
    {
      key: 'in_progress',
      label: 'In progress',
      state: isResolved ? 'done' : isInProgress ? 'current' : 'current',
      evidence: isInProgress ? 'Work started' : isResolved ? 'Started & completed' : 'Confirm start to begin',
    },
    {
      key: 'resolved',
      label: 'Resolved',
      state: isResolved && resolution ? 'done' : isInProgress ? 'current' : 'pending',
      evidence: isResolved && resolution ? 'Resolution submitted' : isInProgress ? 'Submit resolution notes' : 'Pending start',
    },
    {
      key: 'maintenance',
      label: 'History updated',
      state: isResolved && resolution ? 'done' : 'pending',
      evidence: isResolved && resolution ? 'Added to machine history' : 'Saved on resolution',
    },
  ];
}

export function LifecycleTimeline({
  steps,
  title = 'Closed-loop workflow',
}: {
  steps: LifecycleStep[];
  title?: string;
}) {
  return (
    <section className="lifecycle-block" aria-label={title}>
      <div className="lifecycle-head">
        <span className="eyebrow">CLOSED-LOOP EVIDENCE</span>
        <span className="subtle">Only persisted backend records mark a step complete</span>
      </div>
      <ol className="lifecycle-track">
        {steps.map((step, index) => (
          <li key={step.key} className={`lifecycle-step step-${step.state}`}>
            <div className="step-node" aria-hidden="true">
              {step.state === 'done' ? '✓' : step.state === 'terminal' ? '✕' : step.state === 'unrecorded' ? '○' : index + 1}
            </div>
            <div className="step-copy">
              <strong>{step.label}</strong>
              <span>{step.evidence}</span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
