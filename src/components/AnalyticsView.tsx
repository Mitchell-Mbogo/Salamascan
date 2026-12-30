import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Info } from 'lucide-react';
import type { AnalyticsSummary } from '@shared/types';

interface AnalyticsViewProps {
  analytics: AnalyticsSummary | null;
}

const SEVERITY_COLORS: Record<string, string> = {
  critical: '#ef4444',
  high: '#f97316',
  moderate: '#f59e0b',
  low: '#38bdf8',
};

export function AnalyticsView({ analytics }: AnalyticsViewProps) {
  if (!analytics) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-slate-400">
        Loading analytics summary...
      </div>
    );
  }

  const pieData = analytics.bySeverity.filter((s) => s.count > 0);
  const resolutionRate =
    analytics.totalIncidents > 0
      ? Math.round(
          ((analytics.resolvedCount + analytics.falsePositiveCount) / analytics.totalIncidents) *
            100,
        )
      : 100;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-white">Compliance Analytics</h1>
        <p className="mt-0.5 text-sm text-slate-400">
          Aggregated exposure trends, violation categories, and response performance from persisted
          incidents.
        </p>
      </div>

      {/* Transparency Banner */}
      <div className="flex items-start gap-2.5 rounded-xl border border-borderSubtle bg-slatebase/80 p-3 text-xs text-slate-400">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
        <p>
          Current dataset includes{' '}
          <span className="font-mono text-amber-300">{analytics.simulatedCount}</span> simulated
          incidents and{' '}
          <span className="font-mono text-emerald-300">{analytics.liveCaptureCount}</span> live
          camera/media detections. Clear or reset demo records anytime under Settings.
        </p>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricBox label="Total Incidents" value={String(analytics.totalIncidents)} />
        <MetricBox label="Avg Risk Score" value={`${analytics.averageRiskScore}/100`} />
        <MetricBox label="Resolution Rate" value={`${resolutionRate}%`} />
        <MetricBox label="Critical Events" value={String(analytics.criticalCount)} />
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Hourly Trend */}
        <div className="rounded-2xl border border-borderSubtle bg-slatebase p-5">
          <h2 className="text-sm font-semibold text-white">8-Hour Incident Trend</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Total flagged events vs high/critical severity detections.
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={analytics.hourlyTrend} margin={{ top: 8, right: 20, left: -8, bottom: 0 }}>
                <defs>
                  <linearGradient id="incFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#38bdf8" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#38bdf8" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="highFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ef4444" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#243040" />
                <XAxis dataKey="hour" stroke="#64748b" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111821',
                    border: '1px solid #243040',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', color: '#cbd5e1' }} />
                <Area
                  type="monotone"
                  dataKey="incidents"
                  name="Total Incidents"
                  stroke="#38bdf8"
                  strokeWidth={2}
                  fill="url(#incFill)"
                />
                <Area
                  type="monotone"
                  dataKey="highRisk"
                  name="High / Critical"
                  stroke="#ef4444"
                  strokeWidth={2}
                  fill="url(#highFill)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Severity Breakdown */}
        <div className="rounded-2xl border border-borderSubtle bg-slatebase p-5">
          <h2 className="text-sm font-semibold text-white">Severity Distribution</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Risk classification calculated from zone multiplier and pathogen profile.
          </p>
          <div className="mt-4 flex h-64 items-center justify-center">
            {pieData.length === 0 ? (
              <p className="text-xs text-slate-500">No incident data yet.</p>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    dataKey="count"
                    nameKey="severity"
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={90}
                    paddingAngle={4}
                  >
                    {pieData.map((entry) => (
                      <Cell key={entry.severity} fill={SEVERITY_COLORS[entry.severity]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#111821',
                      border: '1px solid #243040',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
          <div className="mt-2 flex flex-wrap justify-center gap-4 text-xs">
            {analytics.bySeverity.map((s) => (
              <span key={s.severity} className="inline-flex items-center gap-1.5 capitalize text-slate-300">
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: SEVERITY_COLORS[s.severity] }}
                />
                {s.severity}: <span className="font-mono text-white">{s.count}</span>
              </span>
            ))}
          </div>
        </div>

        {/* Violations by Type */}
        <div className="rounded-2xl border border-borderSubtle bg-slatebase p-5">
          <h2 className="text-sm font-semibold text-white">Violations by PPE Category</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Count of individual PPE breaches across all logged incidents.
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.violationsByType} layout="vertical" margin={{ left: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#243040" />
                <XAxis type="number" stroke="#64748b" fontSize={11} allowDecimals={false} />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={155}
                  stroke="#94a3b8"
                  fontSize={10}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111821',
                    border: '1px solid #243040',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="count" name="Flags" fill="#6366f1" radius={[0, 6, 6, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Zone Comparison */}
        <div className="rounded-2xl border border-borderSubtle bg-slatebase p-5">
          <h2 className="text-sm font-semibold text-white">Incidents by Public Zone</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Compares alert volume and average risk score across monitored zones.
          </p>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.byZone} margin={{ top: 8, right: 16, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#243040" />
                <XAxis dataKey="name" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#64748b" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#111821',
                    border: '1px solid #243040',
                    borderRadius: '10px',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px', color: '#cbd5e1' }} />
                <Bar dataKey="count" name="Incidents" fill="#38bdf8" radius={[6, 6, 0, 0]} />
                <Bar dataKey="avgRisk" name="Avg Risk Score" fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

function MetricBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-borderSubtle bg-slatebase p-4">
      <p className="text-xs text-slate-400">{label}</p>
      <p className="mt-1.5 font-mono text-2xl font-bold text-white">{value}</p>
    </div>
  );
}
