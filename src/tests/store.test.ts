import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { signWebhookPayload } from '../../server/notifier.js';
import { IncidentStore } from '../../server/store.js';

const tempDirs: string[] = [];

function createTempStore(seed = false): IncidentStore {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sentinel-ppe-test-'));
  tempDirs.push(dir);
  return new IncidentStore(path.join(dir, 'store.json'), seed);
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('IncidentStore', () => {
  it('skips creating an incident when assessment is compliant', () => {
    const store = createTempStore(false);
    const created = store.createIncident({
      trackId: 't-1',
      zoneId: 'transit_gate',
      source: 'webcam',
      confidence: 0.9,
      assessment: {
        maskPresent: true,
        maskProperFit: true,
        faceShieldPresent: null,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: false,
      },
    });

    expect(created).toBeNull();
    expect(store.listIncidents()).toHaveLength(0);
  });

  it('persists incidents, supports status transitions, and computes analytics', () => {
    const store = createTempStore(false);
    const created = store.createIncident({
      trackId: 't-2',
      zoneId: 'hospital_triage',
      source: 'webcam',
      confidence: 0.89,
      assessment: {
        maskPresent: false,
        maskProperFit: false,
        faceShieldPresent: null,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: false,
      },
    });

    expect(created).not.toBeNull();
    expect(created!.status).toBe('notified');

    const updated = store.updateIncidentStatus(created!.id, 'resolved', 'Nurse Lee', 'Mask supplied');
    expect(updated?.status).toBe('resolved');
    expect(updated?.resolutionNote).toBe('Mask supplied');
    expect(updated?.auditLog.length).toBeGreaterThanOrEqual(2);

    // Reload from disk to verify atomic persistence
    const reloaded = new IncidentStore(store.getFilePath(), false);
    expect(reloaded.getIncident(created!.id)?.status).toBe('resolved');

    const stats = reloaded.getAnalytics();
    expect(stats.totalIncidents).toBe(1);
    expect(stats.resolvedCount).toBe(1);
    expect(stats.liveCaptureCount).toBe(1);
  });

  it('auto-escalates unacknowledged high/critical incidents past threshold', () => {
    const store = createTempStore(false);
    store.updateSettings({ autoEscalateSeconds: 30 });

    const created = store.createIncident({
      trackId: 't-3',
      zoneId: 'hospital_triage',
      source: 'simulation',
      confidence: 0.94,
      assessment: {
        maskPresent: false,
        maskProperFit: false,
        faceShieldPresent: false,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: false,
      },
    });

    expect(created).not.toBeNull();
    const futureMs = new Date(created!.createdAt).getTime() + 45_000;
    const escalated = store.checkAutoEscalations(futureMs);

    expect(escalated).toHaveLength(1);
    expect(escalated[0].escalated).toBe(true);
    expect(escalated[0].auditLog.some((e) => e.action === 'escalated')).toBe(true);
  });

  it('generates deterministic HMAC-SHA256 webhook signatures', () => {
    const body = JSON.stringify({ event: 'sentinel.incident.created' });
    const sig1 = signWebhookPayload(body, 'secret-key');
    const sig2 = signWebhookPayload(body, 'secret-key');
    const sig3 = signWebhookPayload(body, 'other-key');

    expect(sig1).toBe(sig2);
    expect(sig1).not.toBe(sig3);
    expect(sig1).toMatch(/^[0-9a-f]{64}$/);
  });
});
