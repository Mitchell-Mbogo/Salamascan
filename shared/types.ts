export type PpeItem = 'mask' | 'proper_mask_fit' | 'face_shield' | 'gloves' | 'gown';

export type ViolationType =
  | 'no_mask'
  | 'improper_mask_fit'
  | 'missing_face_shield'
  | 'missing_gloves'
  | 'missing_gown'
  | 'proximity_warning';

export type SeverityLevel = 'low' | 'moderate' | 'high' | 'critical';

export type IncidentStatus =
  | 'open'
  | 'notified'
  | 'acknowledged'
  | 'resolved'
  | 'false_positive';

export type DetectionSource = 'simulation' | 'webcam' | 'image' | 'video';

export type PathogenRiskProfile = 'standard_respiratory' | 'high_transmissibility' | 'airborne_variant';

export type ZoneId = 'transit_gate' | 'hospital_triage' | 'retail_atrium' | 'clinical_lab';

export interface BoundingBox {
  /** Normalized 0..1 coordinates relative to frame dimensions */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LandmarkPoint {
  x: number;
  y: number;
  label?: string;
}

export interface RoiDebugMetrics {
  mouthSkinRatio: number;
  noseSkinRatio: number;
  cheekSkinBaseline: number;
  lowerFaceUniformity: number;
  heuristicScore: number;
  method: 'hybrid_blazeface_roi' | 'simulation_truth';
}

export interface PersonPpeAssessment {
  trackId: string;
  bbox: BoundingBox;
  confidence: number;
  maskPresent: boolean;
  maskProperFit: boolean;
  /** null means item could not be visually verified from current framing/model */
  faceShieldPresent: boolean | null;
  glovesPresent: boolean | null;
  gownPresent: boolean | null;
  proximityViolation: boolean;
  landmarks?: LandmarkPoint[];
  debug?: RoiDebugMetrics;
  label?: string;
}

export interface PolicyEvaluation {
  compliant: boolean;
  violations: ViolationType[];
  missingItems: PpeItem[];
  riskScore: number; // 0..100
  severity: SeverityLevel;
  headline: string;
  personGuidance: string;
  authoritySummary: string;
  recommendedAction: string;
  dispenserLocation: string;
}

export interface ZonePolicy {
  id: ZoneId;
  name: string;
  shortLabel: string;
  description: string;
  requiredPpe: PpeItem[];
  minDistanceMeters: number;
  dispenserLocation: string;
  authorityUnit: string;
  /** Base multiplier representing indoor ventilation / crowd density risk */
  exposureMultiplier: number;
}

export interface SystemSettings {
  activeZoneId: ZoneId;
  pathogenProfile: PathogenRiskProfile;
  confidenceThreshold: number; // 0.3..0.95
  cooldownSeconds: number; // 5..120
  autoEscalateSeconds: number; // 30..600
  audioAlertsEnabled: boolean;
  kioskDisplayEnabled: boolean;
  authorityEmail: string;
  authorityPhone: string;
  /** Optional real webhook URL (POST JSON with HMAC signature) */
  webhookUrl: string;
  webhookSecretConfigured: boolean;
  facilityName: string;
}

export interface DispatchRecord {
  id: string;
  channel: 'person_kiosk' | 'person_sms_preview' | 'authority_sse' | 'authority_webhook' | 'authority_email_preview';
  target: string;
  mode: 'live' | 'simulated';
  status: 'delivered' | 'failed' | 'dry_run';
  timestamp: string;
  httpStatus?: number;
  latencyMs?: number;
  messagePreview: string;
  error?: string;
}

export interface AuditEntry {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
  note?: string;
}

export interface Incident {
  id: string;
  trackId: string;
  createdAt: string;
  updatedAt: string;
  zoneId: ZoneId;
  zoneName: string;
  source: DetectionSource;
  pathogenProfile: PathogenRiskProfile;
  confidence: number;
  violations: ViolationType[];
  missingItems: PpeItem[];
  riskScore: number;
  severity: SeverityLevel;
  status: IncidentStatus;
  headline: string;
  personGuidance: string;
  authoritySummary: string;
  recommendedAction: string;
  dispenserLocation: string;
  authorityUnit: string;
  snapshotDataUrl?: string;
  dispatches: DispatchRecord[];
  auditLog: AuditEntry[];
  escalated: boolean;
  resolvedBy?: string;
  resolutionNote?: string;
}

export interface CreateIncidentPayload {
  trackId: string;
  zoneId: ZoneId;
  source: DetectionSource;
  confidence: number;
  assessment: {
    maskPresent: boolean;
    maskProperFit: boolean;
    faceShieldPresent: boolean | null;
    glovesPresent: boolean | null;
    gownPresent: boolean | null;
    proximityViolation: boolean;
  };
  snapshotDataUrl?: string;
}

export interface UpdateIncidentPayload {
  status: IncidentStatus;
  actor?: string;
  note?: string;
}

export interface AnalyticsSummary {
  totalIncidents: number;
  openCount: number;
  acknowledgedCount: number;
  resolvedCount: number;
  falsePositiveCount: number;
  criticalCount: number;
  averageRiskScore: number;
  simulatedCount: number;
  liveCaptureCount: number;
  violationsByType: { type: ViolationType; label: string; count: number }[];
  bySeverity: { severity: SeverityLevel; count: number }[];
  byZone: { zoneId: ZoneId; name: string; count: number; avgRisk: number }[];
  hourlyTrend: { hour: string; incidents: number; highRisk: number }[];
}

export interface ApiHealthResponse {
  ok: boolean;
  version: string;
  uptimeSeconds: number;
  incidentCount: number;
  activeClients: number;
  webhookConfigured: boolean;
  storePath: string;
  timestamp: string;
}
