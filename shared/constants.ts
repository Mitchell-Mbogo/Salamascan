import type {
  PathogenRiskProfile,
  PpeItem,
  SystemSettings,
  ViolationType,
  ZoneId,
  ZonePolicy,
} from './types.js';

export const ZONE_POLICIES: Record<ZoneId, ZonePolicy> = {
  transit_gate: {
    id: 'transit_gate',
    name: 'Transit Hub Gate B',
    shortLabel: 'Transit Gate',
    description: 'High-throughput public boarding concourse requiring properly fitted respiratory protection.',
    requiredPpe: ['mask', 'proper_mask_fit'],
    minDistanceMeters: 1.5,
    dispenserLocation: 'Kiosk Pillar B-04 (12 m ahead on left)',
    authorityUnit: 'Transit Health Marshal Desk',
    exposureMultiplier: 1.15,
  },
  hospital_triage: {
    id: 'hospital_triage',
    name: 'Hospital Triage Lobby',
    shortLabel: 'Hospital Triage',
    description: 'Acute intake area housing vulnerable patients; mandates masks, proper fit, and eye/face shielding.',
    requiredPpe: ['mask', 'proper_mask_fit', 'face_shield'],
    minDistanceMeters: 2.0,
    dispenserLocation: 'Triage Vestibule Station A (immediate right)',
    authorityUnit: 'Infection Control Rapid Team',
    exposureMultiplier: 1.35,
  },
  retail_atrium: {
    id: 'retail_atrium',
    name: 'Civic Retail Atrium',
    shortLabel: 'Retail Atrium',
    description: 'Indoor commercial gathering space with moderate ventilation requiring masked entry.',
    requiredPpe: ['mask', 'proper_mask_fit'],
    minDistanceMeters: 1.5,
    dispenserLocation: 'Main Entrance Courtesy Desk',
    authorityUnit: 'Facility Safety Coordinator',
    exposureMultiplier: 1.0,
  },
  clinical_lab: {
    id: 'clinical_lab',
    name: 'Bio-Safety Screening Lab',
    shortLabel: 'Clinical Lab',
    description: 'Restricted diagnostic zone requiring full respiratory, eye, hand, and gown barrier PPE.',
    requiredPpe: ['mask', 'proper_mask_fit', 'face_shield', 'gloves', 'gown'],
    minDistanceMeters: 2.0,
    dispenserLocation: 'Airlock Anteroom Locker 2',
    authorityUnit: 'Biosafety Officer On-Call',
    exposureMultiplier: 1.5,
  },
};

export const ZONE_LIST: ZonePolicy[] = Object.values(ZONE_POLICIES);

export const PATHOGEN_PROFILES: Record<
  PathogenRiskProfile,
  { id: PathogenRiskProfile; label: string; description: string; riskMultiplier: number }
> = {
  standard_respiratory: {
    id: 'standard_respiratory',
    label: 'Standard Respiratory Protocol',
    description: 'Baseline droplet protection guidance for seasonal or endemic respiratory waves.',
    riskMultiplier: 0.9,
  },
  high_transmissibility: {
    id: 'high_transmissibility',
    label: 'High-Transmissibility Variant',
    description: 'Elevated aerosol risk profile (e.g., Omicron-class SARS-CoV-2 variants) with stricter escalation.',
    riskMultiplier: 1.15,
  },
  airborne_variant: {
    id: 'airborne_variant',
    label: 'Airborne Containment Emergency',
    description: 'Maximum public-health posture for novel high-severity airborne pathogens.',
    riskMultiplier: 1.35,
  },
};

export const PPE_LABELS: Record<PpeItem, string> = {
  mask: 'Face Mask / Respirator',
  proper_mask_fit: 'Proper Nose & Mouth Coverage',
  face_shield: 'Face Shield / Protective Visor',
  gloves: 'Protective Gloves',
  gown: 'Isolation Gown / Coverall',
};

export const VIOLATION_LABELS: Record<ViolationType, string> = {
  no_mask: 'No Mask Detected',
  improper_mask_fit: 'Improper Mask Fit (Exposed Nose/Chin)',
  missing_face_shield: 'Missing Face Shield',
  missing_gloves: 'Missing Protective Gloves',
  missing_gown: 'Missing Isolation Gown',
  proximity_warning: 'Distancing Threshold Breach',
};

export const VIOLATION_BASE_WEIGHTS: Record<ViolationType, number> = {
  no_mask: 58,
  improper_mask_fit: 38,
  missing_face_shield: 24,
  missing_gloves: 18,
  missing_gown: 26,
  proximity_warning: 20,
};

export const DEFAULT_SETTINGS: SystemSettings = {
  activeZoneId: 'hospital_triage',
  pathogenProfile: 'high_transmissibility',
  confidenceThreshold: 0.6,
  cooldownSeconds: 20,
  autoEscalateSeconds: 90,
  audioAlertsEnabled: true,
  kioskDisplayEnabled: true,
  authorityEmail: 'infection-control@example.org',
  authorityPhone: '+1-555-0199',
  webhookUrl: '',
  webhookSecretConfigured: false,
  facilityName: 'Metro General Public Health Gateway',
};
