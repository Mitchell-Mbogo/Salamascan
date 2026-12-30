import {
  PATHOGEN_PROFILES,
  PPE_LABELS,
  VIOLATION_BASE_WEIGHTS,
  VIOLATION_LABELS,
  ZONE_POLICIES,
} from './constants.js';
import type {
  PathogenRiskProfile,
  PolicyEvaluation,
  PpeItem,
  SeverityLevel,
  ViolationType,
  ZoneId,
  ZonePolicy,
} from './types.js';

export interface AssessmentInput {
  maskPresent: boolean;
  maskProperFit: boolean;
  /** null indicates not determinable from camera angle/model (does not falsely trigger violation) */
  faceShieldPresent: boolean | null;
  glovesPresent: boolean | null;
  gownPresent: boolean | null;
  proximityViolation: boolean;
}

export function clampScore(value: number): number {
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function scoreToSeverity(score: number): SeverityLevel {
  if (score >= 80) return 'critical';
  if (score >= 58) return 'high';
  if (score >= 32) return 'moderate';
  return 'low';
}

export function evaluatePpeCompliance(
  assessment: AssessmentInput,
  zoneId: ZoneId,
  pathogenProfile: PathogenRiskProfile,
  confidence = 0.85,
): PolicyEvaluation {
  const zone: ZonePolicy = ZONE_POLICIES[zoneId];
  const pathogen = PATHOGEN_PROFILES[pathogenProfile];
  const violations: ViolationType[] = [];
  const missingItems: PpeItem[] = [];

  if (zone.requiredPpe.includes('mask') && !assessment.maskPresent) {
    violations.push('no_mask');
    missingItems.push('mask');
  } else if (
    zone.requiredPpe.includes('proper_mask_fit') &&
    assessment.maskPresent &&
    !assessment.maskProperFit
  ) {
    violations.push('improper_mask_fit');
    missingItems.push('proper_mask_fit');
  }

  if (zone.requiredPpe.includes('face_shield') && assessment.faceShieldPresent === false) {
    violations.push('missing_face_shield');
    missingItems.push('face_shield');
  }

  if (zone.requiredPpe.includes('gloves') && assessment.glovesPresent === false) {
    violations.push('missing_gloves');
    missingItems.push('gloves');
  }

  if (zone.requiredPpe.includes('gown') && assessment.gownPresent === false) {
    violations.push('missing_gown');
    missingItems.push('gown');
  }

  if (assessment.proximityViolation) {
    violations.push('proximity_warning');
  }

  if (violations.length === 0) {
    return {
      compliant: true,
      violations: [],
      missingItems: [],
      riskScore: 0,
      severity: 'low',
      headline: 'PPE Compliant',
      personGuidance: 'Thank you for wearing the required protective equipment for this zone.',
      authoritySummary: `Subject cleared in ${zone.name}. All verifiable zone requirements met.`,
      recommendedAction: 'No intervention required.',
      dispenserLocation: zone.dispenserLocation,
    };
  }

  // Combine highest violation strongly plus diminishing additions for secondary violations
  const weights = violations
    .map((v) => VIOLATION_BASE_WEIGHTS[v])
    .sort((a, b) => b - a);
  const rawBase = weights[0] + weights.slice(1).reduce((sum, w) => sum + w * 0.45, 0);

  // Subtle confidence factor (0.85..1.0) so low-confidence reads don't over-escalate unfairly
  const confidenceFactor = 0.8 + Math.min(1, Math.max(0, confidence)) * 0.2;
  const riskScore = clampScore(
    rawBase * zone.exposureMultiplier * pathogen.riskMultiplier * confidenceFactor,
  );
  const severity = scoreToSeverity(riskScore);

  const primaryLabel = VIOLATION_LABELS[violations[0]];
  const missingNames = missingItems.map((i) => PPE_LABELS[i]);

  let headline = primaryLabel;
  if (violations.length > 1) {
    headline = `${primaryLabel} (+${violations.length - 1} more)`;
  }

  let personGuidance = '';
  if (violations.includes('no_mask')) {
    personGuidance =
      `You are entering ${zone.name} without a face mask, which increases respiratory transmission risk for you and others. ` +
      `Please collect a complimentary mask at ${zone.dispenserLocation} and fit it snugly over both nose and mouth before proceeding.`;
  } else if (violations.includes('improper_mask_fit')) {
    personGuidance =
      `Your mask appears to be worn below the nose or chin. Adjusting it to fully cover both your nose and mouth reduces airborne exposure in ${zone.name}.`;
  } else {
    personGuidance =
      `Additional protective gear is required in ${zone.name}: ${missingNames.join(', ')}. ` +
      `Please visit ${zone.dispenserLocation} before continuing.`;
  }

  if (violations.includes('proximity_warning')) {
    personGuidance += ` Please maintain at least ${zone.minDistanceMeters.toFixed(1)} m spacing from nearby visitors.`;
  }

  const authoritySummary =
    `[${severity.toUpperCase()} · Risk ${riskScore}/100] ${zone.name} flagged ${violations
      .map((v) => VIOLATION_LABELS[v])
      .join(', ')} under ${pathogen.label} (${Math.round(confidence * 100)}% detection confidence).`;

  const recommendedAction =
    severity === 'critical'
      ? `Dispatch ${zone.authorityUnit} immediately to escort subject to ${zone.dispenserLocation} and verify respiratory fit.`
      : severity === 'high'
        ? `Notify ${zone.authorityUnit} for polite compliance check at entry point; confirm kiosk alert visibility.`
        : severity === 'moderate'
          ? `Monitor kiosk acknowledgement; follow up if unresolved after auto-escalation window.`
          : `Log advisory event and continue passive monitoring.`;

  return {
    compliant: false,
    violations,
    missingItems,
    riskScore,
    severity,
    headline,
    personGuidance,
    authoritySummary,
    recommendedAction,
    dispenserLocation: zone.dispenserLocation,
  };
}

export function shouldTriggerCooldownAlert(
  lastTriggeredMs: number | undefined,
  nowMs: number,
  cooldownSeconds: number,
): boolean {
  if (lastTriggeredMs === undefined) return true;
  return nowMs - lastTriggeredMs >= cooldownSeconds * 1000;
}

export function formatPersonSmsMessage(params: {
  facilityName: string;
  zoneName: string;
  headline: string;
  dispenserLocation: string;
  severity: SeverityLevel;
}): string {
  return (
    `${params.facilityName} Health Advisory (${params.zoneName}): ${params.headline}. ` +
    `To reduce infection risk for you and those around you, please stop by ${params.dispenserLocation} ` +
    `for required PPE. [Priority: ${params.severity.toUpperCase()}]`
  );
}
