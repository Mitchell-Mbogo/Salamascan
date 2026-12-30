import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SETTINGS, VIOLATION_LABELS, ZONE_LIST, ZONE_POLICIES } from '../shared/constants.js';
import { evaluatePpeCompliance } from '../shared/policy.js';
import type {
  AnalyticsSummary,
  CreateIncidentPayload,
  Incident,
  IncidentStatus,
  SeverityLevel,
  SystemSettings,
  ViolationType,
  ZoneId,
} from '../shared/types.js';

interface PersistedState {
  version: number;
  settings: SystemSettings;
  incidents: Incident[];
}

function makeIncidentId(): string {
  const stamp = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `INC-${stamp}-${rand}`;
}

export function buildSeedIncidents(baseNow = Date.now()): Incident[] {
  const templates: Array<{
    minutesAgo: number;
    zoneId: ZoneId;
    confidence: number;
    status: IncidentStatus;
    assessment: CreateIncidentPayload['assessment'];
    note?: string;
    escalated?: boolean;
  }> = [
    {
      minutesAgo: 9,
      zoneId: 'hospital_triage',
      confidence: 0.91,
      status: 'notified',
      assessment: {
        maskPresent: false,
        maskProperFit: false,
        faceShieldPresent: false,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: false,
      },
      escalated: true,
    },
    {
      minutesAgo: 26,
      zoneId: 'transit_gate',
      confidence: 0.86,
      status: 'acknowledged',
      assessment: {
        maskPresent: true,
        maskProperFit: false,
        faceShieldPresent: null,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: true,
      },
      note: 'Transit marshal dispatched to Gate B pillar.',
    },
    {
      minutesAgo: 52,
      zoneId: 'clinical_lab',
      confidence: 0.88,
      status: 'resolved',
      assessment: {
        maskPresent: true,
        maskProperFit: true,
        faceShieldPresent: false,
        glovesPresent: false,
        gownPresent: true,
        proximityViolation: false,
      },
      note: 'Visitor supplied visor and nitrile gloves at airlock.',
    },
    {
      minutesAgo: 95,
      zoneId: 'retail_atrium',
      confidence: 0.79,
      status: 'resolved',
      assessment: {
        maskPresent: false,
        maskProperFit: false,
        faceShieldPresent: null,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: false,
      },
      note: 'Provided surgical mask at courtesy desk.',
    },
    {
      minutesAgo: 148,
      zoneId: 'hospital_triage',
      confidence: 0.83,
      status: 'resolved',
      assessment: {
        maskPresent: true,
        maskProperFit: false,
        faceShieldPresent: true,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: false,
      },
      note: 'Visitor adjusted mask above nose bridge.',
    },
    {
      minutesAgo: 215,
      zoneId: 'transit_gate',
      confidence: 0.64,
      status: 'false_positive',
      assessment: {
        maskPresent: false,
        maskProperFit: false,
        faceShieldPresent: null,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: false,
      },
      note: 'Dark respirator matched lighting shadow; verified compliant by guard.',
    },
    {
      minutesAgo: 290,
      zoneId: 'clinical_lab',
      confidence: 0.9,
      status: 'resolved',
      assessment: {
        maskPresent: true,
        maskProperFit: true,
        faceShieldPresent: true,
        glovesPresent: true,
        gownPresent: false,
        proximityViolation: false,
      },
      note: 'Isolation gown donned before zone entry.',
    },
    {
      minutesAgo: 355,
      zoneId: 'retail_atrium',
      confidence: 0.81,
      status: 'resolved',
      assessment: {
        maskPresent: true,
        maskProperFit: false,
        faceShieldPresent: null,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: true,
      },
      note: 'Mask adjusted; queue markers reinforced.',
    },
  ];

  return templates.map((t, index) => {
    const zone = ZONE_POLICIES[t.zoneId];
    const evalResult = evaluatePpeCompliance(
      t.assessment,
      t.zoneId,
      DEFAULT_SETTINGS.pathogenProfile,
      t.confidence,
    );
    const createdAt = new Date(baseNow - t.minutesAgo * 60_000).toISOString();
    const updatedAt =
      t.status === 'notified'
        ? createdAt
        : new Date(baseNow - Math.max(1, t.minutesAgo - 4) * 60_000).toISOString();

    const auditLog = [
      {
        id: `aud-seed-${index}-1`,
        timestamp: createdAt,
        actor: 'Sentinel Engine (Seeded Demo)',
        action: 'detected',
        note: `Seeded sample incident (${evalResult.headline}).`,
      },
    ];

    if (t.status !== 'notified' && t.status !== 'open') {
      auditLog.push({
        id: `aud-seed-${index}-2`,
        timestamp: updatedAt,
        actor: zone.authorityUnit,
        action: t.status,
        note: t.note ?? `Status updated to ${t.status}.`,
      });
    }

    return {
      id: `INC-SEED-${String(index + 101)}`,
      trackId: `sim-seed-${index + 1}`,
      createdAt,
      updatedAt,
      zoneId: t.zoneId,
      zoneName: zone.name,
      source: 'simulation',
      pathogenProfile: DEFAULT_SETTINGS.pathogenProfile,
      confidence: t.confidence,
      violations: evalResult.violations,
      missingItems: evalResult.missingItems,
      riskScore: evalResult.riskScore,
      severity: evalResult.severity,
      status: t.status,
      headline: evalResult.headline,
      personGuidance: evalResult.personGuidance,
      authoritySummary: evalResult.authoritySummary,
      recommendedAction: evalResult.recommendedAction,
      dispenserLocation: evalResult.dispenserLocation,
      authorityUnit: zone.authorityUnit,
      escalated: Boolean(t.escalated),
      resolvedBy: t.status === 'resolved' || t.status === 'false_positive' ? zone.authorityUnit : undefined,
      resolutionNote: t.note,
      dispatches: [
        {
          id: `dsp-seed-${index}-k`,
          channel: 'person_kiosk',
          target: `${zone.name} · Public Display`,
          mode: 'simulated',
          status: 'dry_run',
          timestamp: createdAt,
          messagePreview: evalResult.personGuidance,
        },
        {
          id: `dsp-seed-${index}-a`,
          channel: 'authority_email_preview',
          target: DEFAULT_SETTINGS.authorityEmail,
          mode: 'simulated',
          status: 'dry_run',
          timestamp: createdAt,
          messagePreview: evalResult.authoritySummary,
        },
      ],
      auditLog,
    };
  });
}

export class IncidentStore {
  private filePath: string;
  private state: PersistedState;

  constructor(filePath: string, seedOnCreate = true) {
    this.filePath = filePath;
    this.state = this.load(seedOnCreate);
  }

  getFilePath(): string {
    return this.filePath;
  }

  getSettings(webhookSecretConfigured = false): SystemSettings {
    return { ...this.state.settings, webhookSecretConfigured };
  }

  updateSettings(patch: Partial<SystemSettings>): SystemSettings {
    this.state.settings = {
      ...this.state.settings,
      ...patch,
    };
    this.persist();
    return this.getSettings(this.state.settings.webhookSecretConfigured);
  }

  listIncidents(filters?: {
    status?: IncidentStatus | 'all';
    severity?: SeverityLevel | 'all';
    zoneId?: ZoneId | 'all';
    search?: string;
    limit?: number;
  }): Incident[] {
    let items = [...this.state.incidents];

    if (filters?.status && filters.status !== 'all') {
      items = items.filter((i) => i.status === filters.status);
    }
    if (filters?.severity && filters.severity !== 'all') {
      items = items.filter((i) => i.severity === filters.severity);
    }
    if (filters?.zoneId && filters.zoneId !== 'all') {
      items = items.filter((i) => i.zoneId === filters.zoneId);
    }
    if (filters?.search && filters.search.trim().length > 0) {
      const q = filters.search.trim().toLowerCase();
      items = items.filter(
        (i) =>
          i.id.toLowerCase().includes(q) ||
          i.headline.toLowerCase().includes(q) ||
          i.zoneName.toLowerCase().includes(q) ||
          i.authoritySummary.toLowerCase().includes(q) ||
          i.trackId.toLowerCase().includes(q),
      );
    }

    items.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    if (filters?.limit && filters.limit > 0) {
      return items.slice(0, filters.limit);
    }
    return items;
  }

  getIncident(id: string): Incident | undefined {
    return this.state.incidents.find((i) => i.id === id);
  }

  createIncident(payload: CreateIncidentPayload): Incident | null {
    const evaluation = evaluatePpeCompliance(
      payload.assessment,
      payload.zoneId,
      this.state.settings.pathogenProfile,
      payload.confidence,
    );

    if (evaluation.compliant) {
      return null;
    }

    const zone = ZONE_POLICIES[payload.zoneId];
    const now = new Date().toISOString();
    const incident: Incident = {
      id: makeIncidentId(),
      trackId: payload.trackId,
      createdAt: now,
      updatedAt: now,
      zoneId: payload.zoneId,
      zoneName: zone.name,
      source: payload.source,
      pathogenProfile: this.state.settings.pathogenProfile,
      confidence: Number(payload.confidence.toFixed(3)),
      violations: evaluation.violations,
      missingItems: evaluation.missingItems,
      riskScore: evaluation.riskScore,
      severity: evaluation.severity,
      status: 'notified',
      headline: evaluation.headline,
      personGuidance: evaluation.personGuidance,
      authoritySummary: evaluation.authoritySummary,
      recommendedAction: evaluation.recommendedAction,
      dispenserLocation: evaluation.dispenserLocation,
      authorityUnit: zone.authorityUnit,
      snapshotDataUrl: payload.snapshotDataUrl,
      dispatches: [],
      escalated: false,
      auditLog: [
        {
          id: `aud-${crypto.randomBytes(3).toString('hex')}`,
          timestamp: now,
          actor: payload.source === 'simulation' ? 'Simulation Engine' : 'Hybrid AI Scanner',
          action: 'detected_and_flagged',
          note: `${evaluation.headline} (${Math.round(payload.confidence * 100)}% confidence, risk ${evaluation.riskScore}/100)`,
        },
      ],
    };

    this.state.incidents.unshift(incident);
    // Cap history to 500 records to keep JSON file fast and bounded
    if (this.state.incidents.length > 500) {
      this.state.incidents = this.state.incidents.slice(0, 500);
    }
    this.persist();
    return incident;
  }

  attachDispatches(id: string, dispatches: Incident['dispatches']): Incident | undefined {
    const incident = this.getIncident(id);
    if (!incident) return undefined;
    incident.dispatches = dispatches;
    incident.updatedAt = new Date().toISOString();
    this.persist();
    return incident;
  }

  updateIncidentStatus(
    id: string,
    status: IncidentStatus,
    actor = 'Duty Officer',
    note?: string,
  ): Incident | undefined {
    const incident = this.getIncident(id);
    if (!incident) return undefined;

    const now = new Date().toISOString();
    incident.status = status;
    incident.updatedAt = now;
    if (status === 'resolved' || status === 'false_positive') {
      incident.resolvedBy = actor;
      incident.resolutionNote = note;
      incident.escalated = false;
    }
    incident.auditLog.push({
      id: `aud-${crypto.randomBytes(3).toString('hex')}`,
      timestamp: now,
      actor,
      action: status,
      note,
    });
    this.persist();
    return incident;
  }

  checkAutoEscalations(nowMs = Date.now()): Incident[] {
    const thresholdMs = this.state.settings.autoEscalateSeconds * 1000;
    const escalated: Incident[] = [];

    for (const incident of this.state.incidents) {
      if (incident.escalated) continue;
      if (incident.status !== 'open' && incident.status !== 'notified') continue;
      if (incident.severity !== 'high' && incident.severity !== 'critical') continue;

      const ageMs = nowMs - new Date(incident.createdAt).getTime();
      if (ageMs >= thresholdMs) {
        const now = new Date(nowMs).toISOString();
        incident.escalated = true;
        incident.updatedAt = now;
        incident.auditLog.push({
          id: `aud-${crypto.randomBytes(3).toString('hex')}`,
          timestamp: now,
          actor: 'Escalation Timer',
          action: 'escalated',
          note: `Unacknowledged after ${this.state.settings.autoEscalateSeconds}s — flagged for supervisor review.`,
        });
        escalated.push(incident);
      }
    }

    if (escalated.length > 0) {
      this.persist();
    }
    return escalated;
  }

  reset(withSeed: boolean): void {
    this.state = {
      version: 1,
      settings: { ...DEFAULT_SETTINGS },
      incidents: withSeed ? buildSeedIncidents() : [],
    };
    this.persist();
  }

  getAnalytics(): AnalyticsSummary {
    const incidents = this.state.incidents;
    const total = incidents.length;

    const violationMap = new Map<ViolationType, number>();
    const severityMap = new Map<SeverityLevel, number>([
      ['low', 0],
      ['moderate', 0],
      ['high', 0],
      ['critical', 0],
    ]);
    const zoneAgg = new Map<ZoneId, { count: number; riskSum: number }>();

    let openCount = 0;
    let acknowledgedCount = 0;
    let resolvedCount = 0;
    let falsePositiveCount = 0;
    let criticalCount = 0;
    let riskSum = 0;
    let simulatedCount = 0;
    let liveCaptureCount = 0;

    for (const inc of incidents) {
      riskSum += inc.riskScore;
      if (inc.status === 'open' || inc.status === 'notified') openCount += 1;
      else if (inc.status === 'acknowledged') acknowledgedCount += 1;
      else if (inc.status === 'resolved') resolvedCount += 1;
      else if (inc.status === 'false_positive') falsePositiveCount += 1;

      if (inc.severity === 'critical') criticalCount += 1;
      if (inc.source === 'simulation') simulatedCount += 1;
      else liveCaptureCount += 1;

      severityMap.set(inc.severity, (severityMap.get(inc.severity) ?? 0) + 1);

      for (const v of inc.violations) {
        violationMap.set(v, (violationMap.get(v) ?? 0) + 1);
      }

      const z = zoneAgg.get(inc.zoneId) ?? { count: 0, riskSum: 0 };
      z.count += 1;
      z.riskSum += inc.riskScore;
      zoneAgg.set(inc.zoneId, z);
    }

    // Build last 8 hour buckets so chart always has clean chronological axes
    const now = new Date();
    const hourlyTrend: AnalyticsSummary['hourlyTrend'] = [];
    for (let i = 7; i >= 0; i -= 1) {
      const bucketEnd = new Date(now.getTime() - i * 3_600_000);
      const bucketStart = new Date(bucketEnd.getTime() - 3_600_000);
      const label = `${String(bucketEnd.getHours()).padStart(2, '0')}:00`;
      let incCount = 0;
      let highCount = 0;
      for (const inc of incidents) {
        const ts = new Date(inc.createdAt).getTime();
        if (ts > bucketStart.getTime() && ts <= bucketEnd.getTime()) {
          incCount += 1;
          if (inc.severity === 'high' || inc.severity === 'critical') highCount += 1;
        }
      }
      hourlyTrend.push({ hour: label, incidents: incCount, highRisk: highCount });
    }

    return {
      totalIncidents: total,
      openCount,
      acknowledgedCount,
      resolvedCount,
      falsePositiveCount,
      criticalCount,
      averageRiskScore: total > 0 ? Math.round(riskSum / total) : 0,
      simulatedCount,
      liveCaptureCount,
      violationsByType: Array.from(violationMap.entries())
        .map(([type, count]) => ({ type, label: VIOLATION_LABELS[type], count }))
        .sort((a, b) => b.count - a.count),
      bySeverity: (['critical', 'high', 'moderate', 'low'] as SeverityLevel[]).map((severity) => ({
        severity,
        count: severityMap.get(severity) ?? 0,
      })),
      byZone: ZONE_LIST.map((z) => {
        const agg = zoneAgg.get(z.id) ?? { count: 0, riskSum: 0 };
        return {
          zoneId: z.id,
          name: z.shortLabel,
          count: agg.count,
          avgRisk: agg.count > 0 ? Math.round(agg.riskSum / agg.count) : 0,
        };
      }),
      hourlyTrend,
    };
  }

  private load(seedOnCreate: boolean): PersistedState {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as PersistedState;
        if (parsed && parsed.settings && Array.isArray(parsed.incidents)) {
          return {
            version: 1,
            settings: { ...DEFAULT_SETTINGS, ...parsed.settings },
            incidents: parsed.incidents,
          };
        }
      }
    } catch (err) {
      console.warn('[store] Failed to read existing store, initializing fresh state:', err);
    }

    const initial: PersistedState = {
      version: 1,
      settings: { ...DEFAULT_SETTINGS },
      incidents: seedOnCreate ? buildSeedIncidents() : [],
    };
    this.state = initial;
    this.persist();
    return initial;
  }

  private persist(): void {
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.state, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }
}
