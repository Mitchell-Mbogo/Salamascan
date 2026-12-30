import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { PPE_LABELS, VIOLATION_LABELS, ZONE_POLICIES } from '@shared/constants';
import type { Incident, SystemSettings } from '@shared/types';

interface KioskViewProps {
  settings: SystemSettings;
  activeAlert: Incident | null;
  onExit: () => void;
}

export function KioskView({ settings, activeAlert, onExit }: KioskViewProps) {
  const [clock, setClock] = useState(() => new Date());
  const zone = ZONE_POLICIES[settings.activeZoneId];

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const isAlert = Boolean(activeAlert);
  const isCritical =
    activeAlert?.severity === 'critical' || activeAlert?.severity === 'high';

  return (
    <div
      className={`flex min-h-screen flex-col justify-between p-6 transition-colors duration-500 lg:p-10 ${
        isAlert
          ? isCritical
            ? 'bg-gradient-to-br from-[#2a090d] via-[#190a0e] to-obsidian'
            : 'bg-gradient-to-br from-[#2b1d07] via-[#181207] to-obsidian'
          : 'bg-gradient-to-br from-[#06241a] via-[#0b1817] to-obsidian'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
            {isAlert ? (
              <ShieldAlert className={`h-6 w-6 ${isCritical ? 'text-red-400' : 'text-amber-400'}`} />
            ) : (
              <ShieldCheck className="h-6 w-6 text-emerald-400" />
            )}
          </div>
          <div>
            <p className="text-lg font-semibold tracking-tight text-white">{settings.facilityName}</p>
            <p className="font-mono text-xs uppercase tracking-widest text-slate-300/80">
              {zone.name} · Public Entry Kiosk
            </p>
          </div>
        </div>

        <div className="flex items-center gap-4">
          <span className="hidden font-mono text-sm text-slate-200/90 sm:inline">
            {clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </span>
          <button
            type="button"
            onClick={onExit}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-medium text-white backdrop-blur hover:bg-white/20"
          >
            <ArrowLeft className="h-4 w-4" />
            Exit Kiosk
          </button>
        </div>
      </div>

      {/* Main Message */}
      <div className="mx-auto my-8 w-full max-w-4xl text-center">
        {isAlert && activeAlert ? (
          <div className="space-y-6">
            <div
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 font-mono text-xs font-semibold uppercase tracking-wider ${
                isCritical
                  ? 'border-red-400/50 bg-red-500/20 text-red-200'
                  : 'border-amber-400/50 bg-amber-500/20 text-amber-200'
              }`}
            >
              Health Safety Notice · Priority {activeAlert.severity}
            </div>

            <h1 className="text-4xl font-bold tracking-tight text-white sm:text-6xl">
              Please Adjust Your PPE
            </h1>

            <p className="mx-auto max-w-2xl text-lg leading-relaxed text-slate-200 sm:text-xl">
              {activeAlert.personGuidance}
            </p>

            {/* Flagged Violations */}
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              {activeAlert.violations.map((v) => (
                <div
                  key={v}
                  className="inline-flex items-center gap-2 rounded-xl border border-red-400/40 bg-red-500/15 px-4 py-2.5 text-sm font-semibold text-red-100"
                >
                  <XCircle className="h-5 w-5 text-red-300" />
                  {VIOLATION_LABELS[v]}
                </div>
              ))}
            </div>

            {/* Dispenser Direction Card */}
            <div className="mx-auto mt-6 flex max-w-xl items-center justify-center gap-3 rounded-2xl border border-white/15 bg-black/30 p-5 backdrop-blur">
              <MapPin className="h-6 w-6 shrink-0 text-sky-400" />
              <div className="text-left">
                <p className="font-mono text-[11px] uppercase tracking-wider text-sky-300">
                  Complimentary PPE Dispenser
                </p>
                <p className="text-base font-semibold text-white">{activeAlert.dispenserLocation}</p>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full bg-emerald-500/15 ring-2 ring-emerald-400/40">
              <CheckCircle2 className="h-12 w-12 text-emerald-400" />
            </div>
            <h1 className="text-4xl font-bold tracking-tight text-white sm:text-6xl">
              Entry Clear — Thank You
            </h1>
            <p className="mx-auto max-w-2xl text-lg text-emerald-100/85 sm:text-xl">
              Wearing properly fitted protective equipment protects you, our staff, and vulnerable
              visitors across {zone.name}.
            </p>
          </div>
        )}
      </div>

      {/* Required PPE Footer Checklist */}
      <div className="mx-auto w-full max-w-4xl">
        <div className="rounded-2xl border border-white/10 bg-black/30 p-4 backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-mono text-[11px] uppercase tracking-wider text-slate-300">
              Required PPE for {zone.shortLabel}
            </span>
            <div className="flex flex-wrap gap-2">
              {zone.requiredPpe.map((item) => {
                const missing = activeAlert?.missingItems.includes(item);
                return (
                  <span
                    key={item}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-medium ${
                      missing
                        ? 'bg-red-500/25 text-red-100 ring-1 ring-red-400/40'
                        : 'bg-emerald-500/15 text-emerald-200 ring-1 ring-emerald-400/25'
                    }`}
                  >
                    {missing ? <XCircle className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                    {PPE_LABELS[item]}
                  </span>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
