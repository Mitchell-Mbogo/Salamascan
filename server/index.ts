import 'dotenv/config';
import cors from 'cors';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PATHOGEN_PROFILES, ZONE_LIST } from '../shared/constants.js';
import type { IncidentStatus, SeverityLevel, ZoneId } from '../shared/types.js';
import { dispatchIncidentNotifications, sendWebhook } from './notifier.js';
import { SseHub } from './sse.js';
import { IncidentStore } from './store.js';
import {
  createIncidentSchema,
  updateIncidentSchema,
  updateSettingsSchema,
} from './validation.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT ?? 4000);
const DATA_PATH = path.resolve(process.cwd(), process.env.DATA_FILE ?? 'data/sentinel-store.json');
const WEBHOOK_SECRET = process.env.AUTHORITY_WEBHOOK_SECRET ?? '';
const DEFAULT_WEBHOOK_URL = process.env.AUTHORITY_WEBHOOK_URL ?? '';
const APP_VERSION = '1.0.0';
const STARTED_AT = Date.now();

const store = new IncidentStore(DATA_PATH, true);
if (DEFAULT_WEBHOOK_URL && !store.getSettings().webhookUrl) {
  store.updateSettings({ webhookUrl: DEFAULT_WEBHOOK_URL });
}

const sseHub = new SseHub();

// Background escalation monitor for unacknowledged high/critical alerts
const escalationTimer = setInterval(() => {
  const escalated = store.checkAutoEscalations();
  for (const incident of escalated) {
    sseHub.broadcast('incident:escalated', incident);
  }
}, 5000);
escalationTimer.unref();

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  const settings = store.getSettings(Boolean(WEBHOOK_SECRET));
  res.json({
    ok: true,
    version: APP_VERSION,
    uptimeSeconds: Math.round((Date.now() - STARTED_AT) / 1000),
    incidentCount: store.listIncidents().length,
    activeClients: sseHub.getClientCount(),
    webhookConfigured: Boolean(settings.webhookUrl),
    storePath: store.getFilePath(),
    timestamp: new Date().toISOString(),
  });
});

// Static metadata for policies
app.get('/api/policies', (_req, res) => {
  res.json({
    zones: ZONE_LIST,
    pathogenProfiles: Object.values(PATHOGEN_PROFILES),
  });
});

// Server-Sent Events stream for real-time authority & kiosk updates
app.get('/api/events', (_req, res) => {
  sseHub.addClient(res);
});

// Settings
app.get('/api/settings', (_req, res) => {
  res.json(store.getSettings(Boolean(WEBHOOK_SECRET)));
});

app.patch('/api/settings', (req, res) => {
  const parsed = updateSettingsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid settings payload', details: parsed.error.flatten() });
    return;
  }
  const updated = store.updateSettings(parsed.data);
  const withSecretFlag = { ...updated, webhookSecretConfigured: Boolean(WEBHOOK_SECRET) };
  sseHub.broadcast('settings:updated', withSecretFlag);
  res.json(withSecretFlag);
});

// Test outbound webhook endpoint
app.post('/api/settings/test-webhook', async (_req, res) => {
  const settings = store.getSettings(Boolean(WEBHOOK_SECRET));
  if (!settings.webhookUrl) {
    res.status(400).json({
      error: 'No webhook URL configured. Add an http(s) URL in Settings first.',
    });
    return;
  }
  const result = await sendWebhook({
    url: settings.webhookUrl,
    secret: WEBHOOK_SECRET || undefined,
    payload: {
      event: 'sentinel.webhook.test',
      facility: settings.facilityName,
      timestamp: new Date().toISOString(),
      message: 'Connectivity verification ping from SentinelPPE.',
    },
  });
  res.json(result);
});

// Incidents CRUD
app.get('/api/incidents', (req, res) => {
  const status = (req.query.status as IncidentStatus | 'all' | undefined) ?? 'all';
  const severity = (req.query.severity as SeverityLevel | 'all' | undefined) ?? 'all';
  const zoneId = (req.query.zoneId as ZoneId | 'all' | undefined) ?? 'all';
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const limit = req.query.limit ? Number(req.query.limit) : undefined;

  const incidents = store.listIncidents({
    status,
    severity,
    zoneId,
    search,
    limit: Number.isFinite(limit) ? limit : undefined,
  });
  res.json({ incidents, total: incidents.length });
});

app.get('/api/incidents/:id', (req, res) => {
  const incident = store.getIncident(req.params.id);
  if (!incident) {
    res.status(404).json({ error: 'Incident not found' });
    return;
  }
  res.json(incident);
});

app.post('/api/incidents', async (req, res) => {
  const parsed = createIncidentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid incident payload', details: parsed.error.flatten() });
    return;
  }

  const incident = store.createIncident(parsed.data);
  if (!incident) {
    res.status(200).json({ skipped: true, reason: 'Assessment is compliant with zone policy.' });
    return;
  }

  const settings = store.getSettings(Boolean(WEBHOOK_SECRET));
  const dispatches = await dispatchIncidentNotifications({
    incident,
    settings,
    sseClientCount: sseHub.getClientCount(),
    webhookSecret: WEBHOOK_SECRET || undefined,
  });

  const persisted = store.attachDispatches(incident.id, dispatches) ?? incident;
  sseHub.broadcast('incident:created', persisted);
  res.status(201).json(persisted);
});

app.patch('/api/incidents/:id', (req, res) => {
  const parsed = updateIncidentSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
    return;
  }
  const updated = store.updateIncidentStatus(
    req.params.id,
    parsed.data.status,
    parsed.data.actor,
    parsed.data.note,
  );
  if (!updated) {
    res.status(404).json({ error: 'Incident not found' });
    return;
  }
  sseHub.broadcast('incident:updated', updated);
  res.json(updated);
});

// Analytics
app.get('/api/analytics', (_req, res) => {
  res.json(store.getAnalytics());
});

// Reset demo data
app.post('/api/reset', (req, res) => {
  const withSeed = req.body?.seed !== false;
  store.reset(withSeed);
  const snapshot = {
    settings: store.getSettings(Boolean(WEBHOOK_SECRET)),
    incidents: store.listIncidents(),
  };
  sseHub.broadcast('store:reset', snapshot);
  res.json({ ok: true, incidentCount: snapshot.incidents.length });
});

// Serve built client in production (dist/server/server -> dist/client)
const clientDist = path.resolve(__dirname, '../../client');
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get('*', (req, res) => {
    if (req.path.startsWith('/api/')) {
      res.status(404).json({ error: 'API route not found' });
      return;
    }
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`[SentinelPPE API] Listening on http://localhost:${PORT}`);
  console.log(`[SentinelPPE API] Store: ${store.getFilePath()}`);
});
