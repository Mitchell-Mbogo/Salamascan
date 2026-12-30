import { describe, expect, it } from 'vitest';
import {
  evaluatePpeCompliance,
  formatPersonSmsMessage,
  scoreToSeverity,
  shouldTriggerCooldownAlert,
} from '../../shared/policy.js';

describe('evaluatePpeCompliance', () => {
  it('returns compliant when all required items pass in transit gate', () => {
    const result = evaluatePpeCompliance(
      {
        maskPresent: true,
        maskProperFit: true,
        faceShieldPresent: null,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: false,
      },
      'transit_gate',
      'high_transmissibility',
      0.92,
    );

    expect(result.compliant).toBe(true);
    expect(result.violations).toHaveLength(0);
    expect(result.riskScore).toBe(0);
  });

  it('does not falsely flag null/unverified shield, gloves, or gown', () => {
    const result = evaluatePpeCompliance(
      {
        maskPresent: true,
        maskProperFit: true,
        faceShieldPresent: null,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: false,
      },
      'clinical_lab',
      'airborne_variant',
      0.88,
    );

    expect(result.compliant).toBe(true);
    expect(result.violations).toEqual([]);
  });

  it('flags missing mask with high/critical severity in hospital triage', () => {
    const result = evaluatePpeCompliance(
      {
        maskPresent: false,
        maskProperFit: false,
        faceShieldPresent: false,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: false,
      },
      'hospital_triage',
      'airborne_variant',
      0.91,
    );

    expect(result.compliant).toBe(false);
    expect(result.violations).toContain('no_mask');
    expect(result.violations).toContain('missing_face_shield');
    expect(result.riskScore).toBeGreaterThanOrEqual(80);
    expect(result.riskScore).toBeLessThanOrEqual(100);
    expect(result.severity).toBe('critical');
    expect(result.personGuidance).toContain('Hospital Triage Lobby');
  });

  it('flags improper mask fit without double-counting no_mask', () => {
    const result = evaluatePpeCompliance(
      {
        maskPresent: true,
        maskProperFit: false,
        faceShieldPresent: true,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: false,
      },
      'hospital_triage',
      'standard_respiratory',
      0.85,
    );

    expect(result.compliant).toBe(false);
    expect(result.violations).toEqual(['improper_mask_fit']);
    expect(result.missingItems).toEqual(['proper_mask_fit']);
    expect(result.headline).toContain('Improper Mask Fit');
  });

  it('adds proximity warning when spacing threshold breached', () => {
    const result = evaluatePpeCompliance(
      {
        maskPresent: true,
        maskProperFit: true,
        faceShieldPresent: null,
        glovesPresent: null,
        gownPresent: null,
        proximityViolation: true,
      },
      'retail_atrium',
      'standard_respiratory',
      0.8,
    );

    expect(result.compliant).toBe(false);
    expect(result.violations).toContain('proximity_warning');
    expect(result.personGuidance).toContain('1.5 m');
  });
});

describe('scoreToSeverity & helpers', () => {
  it('maps boundary risk scores accurately', () => {
    expect(scoreToSeverity(0)).toBe('low');
    expect(scoreToSeverity(31)).toBe('low');
    expect(scoreToSeverity(32)).toBe('moderate');
    expect(scoreToSeverity(58)).toBe('high');
    expect(scoreToSeverity(80)).toBe('critical');
  });

  it('enforces cooldown deduplication windows', () => {
    expect(shouldTriggerCooldownAlert(undefined, 10_000, 20)).toBe(true);
    expect(shouldTriggerCooldownAlert(10_000, 25_000, 20)).toBe(false);
    expect(shouldTriggerCooldownAlert(10_000, 30_000, 20)).toBe(true);
  });

  it('formats actionable person SMS alert text', () => {
    const msg = formatPersonSmsMessage({
      facilityName: 'Metro Hospital',
      zoneName: 'Triage Lobby',
      headline: 'No Mask Detected',
      dispenserLocation: 'Station A',
      severity: 'critical',
    });
    expect(msg).toContain('Metro Hospital');
    expect(msg).toContain('Station A');
    expect(msg).toContain('CRITICAL');
  });
});
