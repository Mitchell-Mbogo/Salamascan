import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Mail,
  MessageSquare,
  Monitor,
  Radio,
  Search,
  Send,
  ShieldOff,
  Webhook,
  X,
} from 'lucide-react';
import { VIOLATION_LABELS, ZONE_LIST } from '@shared/constants';
import type {
  DispatchRecord,
  Incident,
  IncidentStatus,
  SeverityLevel,
  ZoneId,
} from '@shared/types';
import { exportIncidentsCsv, exportIncidentsJson } from '../lib/export';

interface AlertsViewProps {
  incidents: Incident[];
  selectedIncidentId: string | null;
  onSelectIncident: (id: string | null) => void;
  onUpdateStatus: (id: string, status: IncidentStatus, note?: string) => Promise<void>;
}

const SEVERITY_BADGE: Record<SeverityLevel, string> = {
  critical: 'bg-red-500/20 text-red-300 ring-1 ring-red-500/40',
  high: 'bg-orange-500/20 text-orange-300 ring-1 ring-orange-500/40',
  moderate: 'bg-amber-500/20 text-amber-300 ring-1 ring-amber-500/35',
  low: 'bg-slate-600/30 text-slate-300 ring-1 ring-slate-500/40',
};

const STATUS_BADGE: Record<IncidentStatus, string> = {
  open: 'bg-red-500/15 text-red-300',
  notified: 'bg-indigo-500/20 text-indigo-300',
  acknowledged: 'bg-amber-500/20 text-amber-200',
  resolved: 'bg-emerald-500/15 text-emerald-300',
  false_positive: 'bg-slate-700/60 text-slate-300',
};

function formatTime(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getChannelMeta(channel: DispatchRecord['channel']) {
  switch (channel) {
    case 'person_kiosk':
      return { label: 'Person · Public Kiosk', icon: Monitor };
    case 'person_sms_preview':
      return { label: 'Person · SMS Preview', icon: MessageSquare };
    case 'authority_sse':
      return { label: 'Authority · Live Console SSE', icon: Radio };
    case 'authority_webhook':
      return { label: 'Authority · HTTP Webhook', icon: Webhook };
    case 'authority_email_preview':
      return { label: 'Authority · Email Preview', icon: Mail };
  }
}

export function AlertsView({
  incidents,
  selectedIncidentId,
  onSelectIncident,
  onUpdateStatus,
}: AlertsViewProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<IncidentStatus | 'all'>('all');
  const [severityFilter, setSeverityFilter] = useState<SeverityLevel | 'all'>('all');
  const [zoneFilter, setZoneFilter] = useState<ZoneId | 'all'>('all');
  const [note, setNote] = useState('');
  const [updating, setUpdating] = useState(false);

  const filtered = useMemo(() => {
    return incidents.filter((inc) => {
      if (statusFilter !== 'all' && inc.status !== statusFilter) return false;
      if (severityFilter !== 'all' && inc.severity !== severityFilter) return false;
      if (zoneFilter !== 'all' && inc.zoneId !== zoneFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          inc.id.toLowerCase().includes(q) ||
          inc.headline.toLowerCase().includes(q) ||
          inc.zoneName.toLowerCase().includes(q) ||
          inc.trackId.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [incidents, search, severityFilter, statusFilter, zoneFilter]);

  const selected = useMemo(
    () => incidents.find((i) => i.id === selectedIncidentId) ?? null,
    [incidents, selectedIncidentId],
  );

  const stats = useMemo(() => {
    let open = 0;
    let escalated = 0;
    let critical = 0;
    let resolved = 0;
    for (const i of incidents) {
      if (i.status === 'open' || i.status === 'notified') open += 1;
      if (i.escalated) escalated += 1;
      if (i.severity === 'critical' && i.status !== 'resolved' && i.status !== 'false_positive') {
        critical += 1;
      }
      if (i.status === 'resolved') resolved += 1;
    }
    return { open, escalated, critical, resolved };
  }, [incidents]);

  const handleAction = async (status: IncidentStatus) => {
    if (!selected) return;
    setUpdating(true);
    try {
      await onUpdateStatus(selected.id, status, note.trim() || undefined);
      setNote('');
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">
            Authority Alert Console
          </h1>
          <p className="mt-0.5 text-sm text-slate-400">
            Live incident queue with dual-channel notification logs, escalation timers, and audit
            trails.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => exportIncidentsCsv(filtered)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-borderSubtle bg-surface px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400/50 hover:text-white"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => exportIncidentsJson(filtered)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-borderSubtle bg-surface px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400/50 hover:text-white"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Export JSON
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiCard label="Open / Notified" value={stats.open} tone="indigo" />
        <KpiCard label="Escalated Alerts" value={stats.escalated} tone="red" />
        <KpiCard label="Active Critical" value={stats.critical} tone="amber" />
        <KpiCard label="Resolved Incidents" value={stats.resolved} tone="emerald" />
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-borderSubtle bg-slatebase p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, violation, zone, track..."
            className="w-full rounded-lg border border-borderSubtle bg-obsidian py-1.5 pl-9 pr-3 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-400"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as IncidentStatus | 'all')}
          className="rounded-lg border border-borderSubtle bg-obsidian px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-400"
        >
          <option value="all">All Statuses</option>
          <option value="notified">Notified</option>
          <option value="acknowledged">Acknowledged</option>
          <option value="resolved">Resolved</option>
          <option value="false_positive">False Positive</option>
        </select>

        <select
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value as SeverityLevel | 'all')}
          className="rounded-lg border border-borderSubtle bg-obsidian px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-400"
        >
          <option value="all">All Severities</option>
          <option value="critical">Critical</option>
          <option value="high">High</option>
          <option value="moderate">Moderate</option>
          <option value="low">Low</option>
        </select>

        <select
          value={zoneFilter}
          onChange={(e) => setZoneFilter(e.target.value as ZoneId | 'all')}
          className="rounded-lg border border-borderSubtle bg-obsidian px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-400"
        >
          <option value="all">All Zones</option>
          {ZONE_LIST.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
        </select>
      </div>

      {/* Table + Detail Split */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div
          className={`overflow-hidden rounded-2xl border border-borderSubtle bg-slatebase ${
            selected ? 'xl:col-span-7' : 'xl:col-span-12'
          }`}
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-borderSubtle bg-surface/60 font-mono text-[10px] uppercase tracking-wider text-slate-400">
                  <th className="whitespace-nowrap px-4 py-3">Incident</th>
                  {!selected && <th className="px-4 py-3">Zone</th>}
                  <th className="px-4 py-3">Violation</th>
                  <th className="px-4 py-3">Severity</th>
                  <th className="px-4 py-3">Risk</th>
                  <th className="px-4 py-3">Status</th>
                  {!selected && <th className="px-4 py-3">Source</th>}
                  {!selected && <th className="px-4 py-3">Time</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-borderSubtle/70">
                {filtered.length === 0 ? (
                  <tr>
                    <td colSpan={selected ? 5 : 8} className="px-4 py-10 text-center text-slate-500">
                      No incidents match your current filters.
                    </td>
                  </tr>
                ) : (
                  filtered.map((inc) => {
                    const isSelected = inc.id === selectedIncidentId;
                    return (
                      <tr
                        key={inc.id}
                        onClick={() => onSelectIncident(inc.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-sky-500/10' : 'hover:bg-surface/60'
                        }`}
                      >
                        <td className="whitespace-nowrap px-4 py-3 font-mono font-medium text-white">
                          <div className="flex items-center gap-1.5">
                            {inc.escalated && (
                              <span title="Escalated">
                                <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
                              </span>
                            )}
                            {inc.id}
                          </div>
                        </td>
                        {!selected && <td className="px-4 py-3 text-slate-300">{inc.zoneName}</td>}
                        <td className="px-4 py-3 font-medium text-slate-100">{inc.headline}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`whitespace-nowrap rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${SEVERITY_BADGE[inc.severity]}`}
                          >
                            {inc.severity}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-slate-200">{inc.riskScore}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`whitespace-nowrap rounded-md px-2 py-0.5 font-mono text-[10px] font-medium capitalize ${STATUS_BADGE[inc.status]}`}
                          >
                            {inc.status.replace('_', ' ')}
                          </span>
                        </td>
                        {!selected && (
                          <td className="px-4 py-3">
                            <span className="rounded bg-obsidian px-1.5 py-0.5 font-mono text-[10px] uppercase text-slate-400">
                              {inc.source === 'simulation' ? 'SIM' : inc.source}
                            </span>
                          </td>
                        )}
                        {!selected && (
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-400">
                            {formatTime(inc.createdAt)}
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Incident Detail Drawer */}
        {selected && (
          <div className="space-y-4 rounded-2xl border border-borderSubtle bg-slatebase p-5 xl:col-span-5">
            <div className="flex items-start justify-between gap-2 border-b border-borderSubtle pb-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs font-semibold text-sky-400">{selected.id}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${SEVERITY_BADGE[selected.severity]}`}
                  >
                    {selected.severity} · {selected.riskScore}/100
                  </span>
                  {selected.escalated && (
                    <span className="rounded bg-red-500/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-red-200">
                      Escalated
                    </span>
                  )}
                </div>
                <h2 className="mt-1 text-base font-semibold text-white">{selected.headline}</h2>
                <p className="text-xs text-slate-400">
                  {selected.zoneName} · {selected.authorityUnit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectIncident(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-surface hover:text-white"
                aria-label="Close incident details"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Captured Snapshot Thumbnail */}
            {selected.snapshotDataUrl && (
              <div className="overflow-hidden rounded-xl border border-borderSubtle bg-obsidian">
                <img
                  src={selected.snapshotDataUrl}
                  alt="Captured scanner frame"
                  className="max-h-48 w-full object-contain"
                />
              </div>
            )}

            {/* Flagged Violations */}
            <div className="flex flex-wrap gap-1.5">
              {selected.violations.map((v) => (
                <span
                  key={v}
                  className="rounded-md border border-red-500/30 bg-red-500/10 px-2 py-1 text-[11px] font-medium text-red-200"
                >
                  {VIOLATION_LABELS[v]}
                </span>
              ))}
            </div>

            {/* Person & Authority Summaries */}
            <div className="space-y-2.5 text-xs">
              <div className="rounded-xl border border-borderSubtle bg-surface/50 p-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-sky-400">
                  Subject Guidance Sent
                </p>
                <p className="mt-1 leading-relaxed text-slate-200">{selected.personGuidance}</p>
              </div>
              <div className="rounded-xl border border-borderSubtle bg-surface/50 p-3">
                <p className="font-mono text-[10px] uppercase tracking-wider text-indigo-400">
                  Authority Recommended Action
                </p>
                <p className="mt-1 leading-relaxed text-slate-200">{selected.recommendedAction}</p>
              </div>
            </div>

            {/* Dual-Channel Dispatch Log */}
            <div>
              <h3 className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Notification Dispatch Log ({selected.dispatches.length})
              </h3>
              <div className="mt-2 space-y-2">
                {selected.dispatches.map((d) => {
                  const meta = getChannelMeta(d.channel);
                  const Icon = meta.icon;
                  return (
                    <div
                      key={d.id}
                      className="rounded-lg border border-borderSubtle bg-obsidian/70 p-2.5 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
                          <Icon className="h-3.5 w-3.5 text-sky-400" />
                          {meta.label}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                            d.status === 'delivered'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : d.status === 'failed'
                                ? 'bg-red-500/20 text-red-300'
                                : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {d.mode === 'simulated' ? 'Simulated' : d.status}
                          {d.httpStatus ? ` ${d.httpStatus}` : ''}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">{d.target}</p>
                      <p className="mt-1 line-clamp-2 text-[11px] text-slate-300">
                        {d.messagePreview}
                      </p>
                      {d.error && <p className="mt-1 font-mono text-[10px] text-red-300">{d.error}</p>}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Resolution Actions */}
            <div className="space-y-2.5 border-t border-borderSubtle pt-3">
              <textarea
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add officer response note (e.g., 'Provided mask at Gate B')..."
                className="w-full rounded-lg border border-borderSubtle bg-obsidian p-2.5 text-xs text-slate-100 placeholder-slate-500 outline-none focus:border-sky-400"
              />
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void handleAction('acknowledged')}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  Ack
                </button>
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void handleAction('resolved')}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-2 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Resolve
                </button>
                <button
                  type="button"
                  disabled={updating}
                  onClick={() => void handleAction('false_positive')}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-500/40 bg-slate-700/40 px-2.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700/70 disabled:opacity-50"
                >
                  <ShieldOff className="h-3.5 w-3.5" />
                  False +
                </button>
              </div>
            </div>

            {/* Audit Trail */}
            <div>
              <h3 className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
                Audit Timeline
              </h3>
              <ul className="mt-2 space-y-2 border-l border-borderStrong pl-3 text-[11px]">
                {selected.auditLog.map((entry) => (
                  <li key={entry.id} className="relative">
                    <span className="absolute -left-[16px] top-1 h-2 w-2 rounded-full bg-sky-400" />
                    <div className="flex items-center gap-2 text-slate-300">
                      <span className="font-medium capitalize text-white">
                        {entry.action.replace(/_/g, ' ')}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] text-slate-500">
                        <Clock className="h-2.5 w-2.5" />
                        {formatTime(entry.timestamp)}
                      </span>
                    </div>
                    <p className="text-slate-400">{entry.actor}</p>
                    {entry.note && <p className="mt-0.5 text-slate-300">{entry.note}</p>}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'indigo' | 'red' | 'amber' | 'emerald';
}) {
  const styles = {
    indigo: 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300',
    red: 'border-red-500/30 bg-red-500/10 text-red-300',
    amber: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    emerald: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  };
  return (
    <div className="rounded-xl border border-borderSubtle bg-slatebase p-4">
      <p className="text-xs font-medium text-slate-400">{label}</p>
      <div className="mt-2 flex items-baseline justify-between">
        <span className="font-mono text-2xl font-bold text-white">{value}</span>
        <span className={`rounded-md px-2 py-0.5 font-mono text-[10px] uppercase ${styles[tone]}`}>
          Live
        </span>
      </div>
    </div>
  );
}
