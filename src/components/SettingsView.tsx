import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Webhook,
  AlertTriangle,
} from 'lucide-react';
import { PATHOGEN_PROFILES, PPE_LABELS, ZONE_LIST } from '@shared/constants';
import type {
  DispatchRecord,
  PathogenRiskProfile,
  SystemSettings,
  ZoneId,
} from '@shared/types';
import { api } from '../lib/api';

interface SettingsViewProps {
  settings: SystemSettings;
  onSave: (patch: Partial<SystemSettings>) => Promise<void>;
  onReset: (seed: boolean) => Promise<void>;
}

export function SettingsView({ settings, onSave, onReset }: SettingsViewProps) {
  const [form, setForm] = useState<SystemSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [webhookTest, setWebhookTest] = useState<DispatchRecord | null>(null);
  const [testingWebhook, setTestingWebhook] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedBanner(false);
    try {
      await onSave({
        activeZoneId: form.activeZoneId,
        pathogenProfile: form.pathogenProfile,
        confidenceThreshold: form.confidenceThreshold,
        cooldownSeconds: form.cooldownSeconds,
        autoEscalateSeconds: form.autoEscalateSeconds,
        audioAlertsEnabled: form.audioAlertsEnabled,
        kioskDisplayEnabled: form.kioskDisplayEnabled,
        authorityEmail: form.authorityEmail,
        authorityPhone: form.authorityPhone,
        webhookUrl: form.webhookUrl,
        facilityName: form.facilityName,
      });
      setSavedBanner(true);
      window.setTimeout(() => setSavedBanner(false), 3000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleTestWebhook = async () => {
    setTestingWebhook(true);
    setWebhookTest(null);
    setError(null);
    try {
      // Save current webhook URL first if changed
      if (form.webhookUrl !== settings.webhookUrl) {
        await onSave({ webhookUrl: form.webhookUrl });
      }
      const result = await api.testWebhook();
      setWebhookTest(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Webhook test failed.');
    } finally {
      setTestingWebhook(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Settings &amp; Policy</h1>
          <p className="mt-0.5 text-sm text-slate-400">
            Configure zone PPE requirements, pandemic risk posture, cooldowns, and authority
            notification channels.
          </p>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-obsidian hover:bg-sky-400 disabled:opacity-50"
        >
          <Save className="h-4 w-4" />
          {saving ? 'Saving...' : 'Save Configuration'}
        </button>
      </div>

      {savedBanner && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200">
          <CheckCircle2 className="h-4 w-4" />
          Settings saved and broadcast to all connected scanner &amp; kiosk clients.
        </div>
      )}

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
          <AlertTriangle className="h-4 w-4" />
          {error}
        </div>
      )}

      {/* Facility & Pathogen Profile */}
      <section className="space-y-4 rounded-2xl border border-borderSubtle bg-slatebase p-5">
        <h2 className="text-sm font-semibold text-white">Facility &amp; Pathogen Posture</h2>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-300">Facility Name</label>
            <input
              type="text"
              value={form.facilityName}
              onChange={(e) => setForm({ ...form, facilityName: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-borderSubtle bg-obsidian px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300">
              Pathogen Risk Profile
            </label>
            <select
              value={form.pathogenProfile}
              onChange={(e) =>
                setForm({ ...form, pathogenProfile: e.target.value as PathogenRiskProfile })
              }
              className="mt-1.5 w-full rounded-lg border border-borderSubtle bg-obsidian px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
            >
              {Object.values(PATHOGEN_PROFILES).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} ({p.riskMultiplier}x risk)
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-400">
              {PATHOGEN_PROFILES[form.pathogenProfile].description}
            </p>
          </div>
        </div>

        {/* Zone Policy Cards */}
        <div>
          <label className="block text-xs font-medium text-slate-300">Active Zone Policy</label>
          <div className="mt-2 grid grid-cols-1 gap-3 md:grid-cols-2">
            {ZONE_LIST.map((zone) => {
              const selected = form.activeZoneId === zone.id;
              return (
                <button
                  key={zone.id}
                  type="button"
                  onClick={() => setForm({ ...form, activeZoneId: zone.id as ZoneId })}
                  className={`rounded-xl border p-3.5 text-left transition ${
                    selected
                      ? 'border-sky-400 bg-sky-500/10'
                      : 'border-borderSubtle bg-obsidian/60 hover:border-borderStrong'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">{zone.name}</span>
                    {selected && <ShieldCheck className="h-4 w-4 text-sky-400" />}
                  </div>
                  <p className="mt-1 text-xs text-slate-400">{zone.description}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {zone.requiredPpe.map((p) => (
                      <span
                        key={p}
                        className="rounded bg-surface px-1.5 py-0.5 font-mono text-[10px] text-slate-300"
                      >
                        {PPE_LABELS[p]}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Scanner Thresholds */}
      <section className="space-y-4 rounded-2xl border border-borderSubtle bg-slatebase p-5">
        <h2 className="text-sm font-semibold text-white">Detection Thresholds &amp; Alerting</h2>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
          <div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Confidence Threshold</span>
              <span className="font-mono text-sky-300">
                {Math.round(form.confidenceThreshold * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={0.35}
              max={0.95}
              step={0.05}
              value={form.confidenceThreshold}
              onChange={(e) =>
                setForm({ ...form, confidenceThreshold: Number(e.target.value) })
              }
              className="mt-2 w-full accent-sky-400"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Per-Subject Cooldown</span>
              <span className="font-mono text-sky-300">{form.cooldownSeconds}s</span>
            </div>
            <input
              type="range"
              min={5}
              max={120}
              step={5}
              value={form.cooldownSeconds}
              onChange={(e) => setForm({ ...form, cooldownSeconds: Number(e.target.value) })}
              className="mt-2 w-full accent-sky-400"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Auto-Escalation Timer</span>
              <span className="font-mono text-sky-300">{form.autoEscalateSeconds}s</span>
            </div>
            <input
              type="range"
              min={15}
              max={300}
              step={15}
              value={form.autoEscalateSeconds}
              onChange={(e) =>
                setForm({ ...form, autoEscalateSeconds: Number(e.target.value) })
              }
              className="mt-2 w-full accent-sky-400"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-6 pt-1 text-xs">
          <label className="flex cursor-pointer items-center gap-2 text-slate-200">
            <input
              type="checkbox"
              checked={form.audioAlertsEnabled}
              onChange={(e) => setForm({ ...form, audioAlertsEnabled: e.target.checked })}
              className="rounded border-borderStrong accent-sky-400"
            />
            Play synthesized audio chimes on flagged violations
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-slate-200">
            <input
              type="checkbox"
              checked={form.kioskDisplayEnabled}
              onChange={(e) => setForm({ ...form, kioskDisplayEnabled: e.target.checked })}
              className="rounded border-borderStrong accent-sky-400"
            />
            Push live guidance to Public Kiosk displays
          </label>
        </div>
      </section>

      {/* Authority Channels & Real Webhook */}
      <section className="space-y-4 rounded-2xl border border-borderSubtle bg-slatebase p-5">
        <div className="flex items-center gap-2">
          <Webhook className="h-4 w-4 text-sky-400" />
          <h2 className="text-sm font-semibold text-white">Authority Notification Channels</h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-300">
              Authority Email (Preview Template)
            </label>
            <input
              type="email"
              value={form.authorityEmail}
              onChange={(e) => setForm({ ...form, authorityEmail: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-borderSubtle bg-obsidian px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300">
              Duty Officer Phone (Preview Template)
            </label>
            <input
              type="text"
              value={form.authorityPhone}
              onChange={(e) => setForm({ ...form, authorityPhone: e.target.value })}
              className="mt-1.5 w-full rounded-lg border border-borderSubtle bg-obsidian px-3 py-2 text-sm text-white outline-none focus:border-sky-400"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300">
            Live Outbound Webhook URL (Optional — HTTP POST with optional HMAC-SHA256 signature)
          </label>
          <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
            <input
              type="url"
              value={form.webhookUrl}
              onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })}
              placeholder="https://hooks.example.org/sentinel-ppe"
              className="flex-1 rounded-lg border border-borderSubtle bg-obsidian px-3 py-2 font-mono text-xs text-white outline-none focus:border-sky-400"
            />
            <button
              type="button"
              disabled={testingWebhook || !form.webhookUrl.trim()}
              onClick={() => void handleTestWebhook()}
              className="rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-4 py-2 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25 disabled:opacity-40"
            >
              {testingWebhook ? 'Sending...' : 'Send Test Webhook'}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-slate-400">
            HMAC signing secret status:{' '}
            <span className="font-mono text-slate-200">
              {settings.webhookSecretConfigured
                ? 'Configured via AUTHORITY_WEBHOOK_SECRET env'
                : 'Not set (unsigned POST)'}
            </span>
          </p>

          {webhookTest && (
            <div
              className={`mt-2.5 rounded-lg border p-2.5 font-mono text-[11px] ${
                webhookTest.status === 'delivered'
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                  : 'border-red-500/35 bg-red-500/10 text-red-200'
              }`}
            >
              {webhookTest.messagePreview}
              {webhookTest.error ? ` — ${webhookTest.error}` : ''}
            </div>
          )}
        </div>
      </section>

      {/* Data Management */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-borderSubtle bg-slatebase p-5">
        <div>
          <h2 className="text-sm font-semibold text-white">Local Store Management</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            Incidents are persisted atomically on the server in{' '}
            <code className="text-sky-300">data/sentinel-store.json</code>.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void onReset(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-borderSubtle bg-surface px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-400/50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo Data
          </button>
          <button
            type="button"
            onClick={() => void onReset(false)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs font-medium text-red-200 hover:bg-red-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Clear All Incidents
          </button>
        </div>
      </section>
    </form>
  );
}
