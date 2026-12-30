import type {
  AnalyticsSummary,
  ApiHealthResponse,
  CreateIncidentPayload,
  DispatchRecord,
  Incident,
  IncidentStatus,
  SeverityLevel,
  SystemSettings,
  UpdateIncidentPayload,
  ZoneId,
} from '@shared/types';

const API_BASE = '/api';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Keep default status message
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => requestJson<ApiHealthResponse>(`${API_BASE}/health`),

  getSettings: () => requestJson<SystemSettings>(`${API_BASE}/settings`),

  updateSettings: (patch: Partial<SystemSettings>) =>
    requestJson<SystemSettings>(`${API_BASE}/settings`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),

  testWebhook: () =>
    requestJson<DispatchRecord>(`${API_BASE}/settings/test-webhook`, {
      method: 'POST',
    }),

  listIncidents: (filters?: {
    status?: IncidentStatus | 'all';
    severity?: SeverityLevel | 'all';
    zoneId?: ZoneId | 'all';
    search?: string;
    limit?: number;
  }) => {
    const params = new URLSearchParams();
    if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
    if (filters?.severity && filters.severity !== 'all') params.set('severity', filters.severity);
    if (filters?.zoneId && filters.zoneId !== 'all') params.set('zoneId', filters.zoneId);
    if (filters?.search) params.set('search', filters.search);
    if (filters?.limit) params.set('limit', String(filters.limit));
    const qs = params.toString();
    return requestJson<{ incidents: Incident[]; total: number }>(`${API_BASE}/incidents${qs ? `?${qs}` : ''}`);
  },

  createIncident: (payload: CreateIncidentPayload) =>
    requestJson<Incident | { skipped: true; reason: string }>(`${API_BASE}/incidents`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateIncident: (id: string, payload: UpdateIncidentPayload) =>
    requestJson<Incident>(`${API_BASE}/incidents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  analytics: () => requestJson<AnalyticsSummary>(`${API_BASE}/analytics`),

  reset: (seed = true) =>
    requestJson<{ ok: boolean; incidentCount: number }>(`${API_BASE}/reset`, {
      method: 'POST',
      body: JSON.stringify({ seed }),
    }),
};

export interface SseHandlers {
  onConnectionChange?: (connected: boolean) => void;
  onIncidentCreated?: (incident: Incident) => void;
  onIncidentUpdated?: (incident: Incident) => void;
  onIncidentEscalated?: (incident: Incident) => void;
  onSettingsUpdated?: (settings: SystemSettings) => void;
  onStoreReset?: (payload: { settings: SystemSettings; incidents: Incident[] }) => void;
}

export function subscribeToEvents(handlers: SseHandlers): () => void {
  const source = new EventSource(`${API_BASE}/events`);

  source.addEventListener('connected', () => {
    handlers.onConnectionChange?.(true);
  });
  source.addEventListener('incident:created', (ev) => {
    handlers.onIncidentCreated?.(JSON.parse((ev as MessageEvent).data) as Incident);
  });
  source.addEventListener('incident:updated', (ev) => {
    handlers.onIncidentUpdated?.(JSON.parse((ev as MessageEvent).data) as Incident);
  });
  source.addEventListener('incident:escalated', (ev) => {
    handlers.onIncidentEscalated?.(JSON.parse((ev as MessageEvent).data) as Incident);
  });
  source.addEventListener('settings:updated', (ev) => {
    handlers.onSettingsUpdated?.(JSON.parse((ev as MessageEvent).data) as SystemSettings);
  });
  source.addEventListener('store:reset', (ev) => {
    handlers.onStoreReset?.(
      JSON.parse((ev as MessageEvent).data) as { settings: SystemSettings; incidents: Incident[] },
    );
  });
  source.onerror = () => {
    handlers.onConnectionChange?.(false);
  };

  return () => {
    source.close();
  };
}
