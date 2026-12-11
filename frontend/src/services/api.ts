export type TechnicianIdentity = `t${1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10}`;
export type Identity = 'demo-worker' | 'demo-supervisor' | TechnicianIdentity;
export type Page<T> = { items: T[]; limit: number; offset: number };
export type Machine = { id: string; name: string; type: string; location: string; status: string };
export type Incident = {
  id: string;
  machine_id: string;
  symptoms: string;
  severity: number;
  status: string;
  created_at: string;
};
export type Summary = { machines: number; incidents: number; work_orders: number; synthetic?: boolean };
export type HealthStatus = { status: string; service: string; environment: string };
export type IncidentDetail = Incident & { original_report: string; resolution: string | null; updated_at: string };
export type Proposal = {
  id: string;
  version: number;
  incident_id: string;
  machine_id: string;
  action: string;
  status: string;
  created_at: string;
  expires_at: string;
};
export type WorkOrder = {
  id: string;
  incident_id: string;
  machine_id: string;
  technician_id: string | null;
  status: string;
  created_at: string;
};
export type Technician = { id: string; name: string; department_id: string };
export type ApprovalRecord = {
  id: string;
  supervisor_id: string;
  created_at: string;
  proposal_id: string | null;
  proposal_version: number | null;
};
export type AuditEvent = {
  id: string;
  actor_id: string;
  action: string;
  target_id?: string;
  created_at: string;
};
export type SupervisorContext = {
  incident: IncidentDetail;
  proposals: Proposal[];
  approvals: ApprovalRecord[];
  work_orders: WorkOrder[];
  audit_events: AuditEvent[];
};
export type Candidate = {
  incident_id: string;
  machine_id: string;
  matching_score: number;
  matching_reasons: string[];
  matching_method: string;
  category: string;
  incident_status: string;
  recommended_action: string;
};
export type KnowledgeDocument = {
  document_id: string;
  title: string;
  version: string;
  source: string;
  synthetic?: boolean;
  content: string;
};
export type KnowledgeResult = {
  status: 'success' | 'unavailable';
  provider: string;
  simulated: boolean;
  notice: string;
  documents: KnowledgeDocument[];
};
export type TechnicianContext = {
  work_order: WorkOrder;
  incident: {
    id: string;
    machine_id: string;
    symptoms: string;
    severity: number;
    status: string;
    created_at: string;
    resolution: string | null;
  };
  machine: Machine;
  approved_action: string | null;
};

export type ApiErrorKind =
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'validation'
  | 'unavailable'
  | 'timeout'
  | 'network'
  | 'unknown';

export class ApiError extends Error {
  readonly status: number;
  readonly kind: ApiErrorKind;

  constructor(message: string, status: number, kind: ApiErrorKind) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.kind = kind;
  }
}

function classifyStatus(status: number): ApiErrorKind {
  if (status === 401) return 'unauthorized';
  if (status === 403) return 'forbidden';
  if (status === 404) return 'not_found';
  if (status === 409) return 'conflict';
  if (status === 413 || status === 415 || status === 422) return 'validation';
  if (status === 504) return 'timeout';
  if (status === 502 || status === 503) return 'unavailable';
  return 'unknown';
}

export async function request<T>(path: string, identity: Identity, options: RequestInit = {}, timeoutMs = 60000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(`${(import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ''}/api/v1${path}`, {
      ...options,
      signal: controller.signal,
      headers: { 'X-Demo-Identity': identity, ...options.headers },
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { detail?: unknown };
      const detail = typeof body.detail === 'string' ? body.detail : `Request failed (${response.status})`;
      throw new ApiError(detail, response.status, classifyStatus(response.status));
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError(`Request timed out after ${Math.round(timeoutMs / 1000)} seconds. Please check the service and try again.`, 504, 'timeout');
    }
    if (error instanceof TypeError) {
      throw new ApiError('Network error: could not reach the FactoryVoice API server.', 0, 'network');
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

export async function checkHealth(): Promise<HealthStatus> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch(`${(import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ''}/api/v1/health`, {
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new ApiError(`Health check returned ${response.status}`, response.status, classifyStatus(response.status));
    }
    return (await response.json()) as HealthStatus;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new ApiError('Health check timed out.', 504, 'timeout');
    }
    throw new ApiError('API server unreachable.', 0, 'network');
  } finally {
    window.clearTimeout(timer);
  }
}

export function describeError(error: unknown): { title: string; message: string; kind: ApiErrorKind } {
  if (error instanceof ApiError) {
    const titles: Record<ApiErrorKind, string> = {
      unauthorized: 'Authentication required (401)',
      forbidden: 'Access denied (403)',
      not_found: 'Record not found (404)',
      conflict: 'State conflict (409)',
      validation: 'Validation check failed',
      unavailable: 'Provider or service unavailable',
      timeout: 'Request timed out',
      network: 'Network connection failed',
      unknown: `Request failed (${error.status || 'error'})`,
    };
    return { title: titles[error.kind], message: error.message, kind: error.kind };
  }
  return {
    title: 'Request failed',
    message: error instanceof Error ? error.message : 'An unexpected error occurred.',
    kind: 'unknown',
  };
}
