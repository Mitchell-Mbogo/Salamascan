import { z } from 'zod';

export const zoneIdSchema = z.enum([
  'transit_gate',
  'hospital_triage',
  'retail_atrium',
  'clinical_lab',
]);

export const pathogenProfileSchema = z.enum([
  'standard_respiratory',
  'high_transmissibility',
  'airborne_variant',
]);

export const detectionSourceSchema = z.enum(['simulation', 'webcam', 'image', 'video']);

export const incidentStatusSchema = z.enum([
  'open',
  'notified',
  'acknowledged',
  'resolved',
  'false_positive',
]);

export const createIncidentSchema = z.object({
  trackId: z.string().min(1).max(80),
  zoneId: zoneIdSchema,
  source: detectionSourceSchema,
  confidence: z.number().min(0).max(1),
  assessment: z.object({
    maskPresent: z.boolean(),
    maskProperFit: z.boolean(),
    faceShieldPresent: z.boolean().nullable(),
    glovesPresent: z.boolean().nullable(),
    gownPresent: z.boolean().nullable(),
    proximityViolation: z.boolean(),
  }),
  snapshotDataUrl: z
    .string()
    .max(350_000)
    .refine(
      (val) => val.startsWith('data:image/jpeg;base64,') || val.startsWith('data:image/png;base64,'),
      'Snapshot must be a JPEG or PNG data URL',
    )
    .optional(),
});

export const updateIncidentSchema = z.object({
  status: incidentStatusSchema,
  actor: z.string().min(1).max(80).optional(),
  note: z.string().max(500).optional(),
});

export const updateSettingsSchema = z.object({
  activeZoneId: zoneIdSchema.optional(),
  pathogenProfile: pathogenProfileSchema.optional(),
  confidenceThreshold: z.number().min(0.3).max(0.95).optional(),
  cooldownSeconds: z.number().int().min(5).max(120).optional(),
  autoEscalateSeconds: z.number().int().min(15).max(600).optional(),
  audioAlertsEnabled: z.boolean().optional(),
  kioskDisplayEnabled: z.boolean().optional(),
  authorityEmail: z.string().email().max(120).optional(),
  authorityPhone: z.string().min(5).max(32).optional(),
  webhookUrl: z
    .string()
    .max(300)
    .refine(
      (val) => val === '' || val.startsWith('https://') || val.startsWith('http://'),
      'Webhook URL must start with http:// or https://',
    )
    .optional(),
  facilityName: z.string().min(2).max(100).optional(),
});
