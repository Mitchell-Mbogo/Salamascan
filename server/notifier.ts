import crypto from 'node:crypto';
import { formatPersonSmsMessage } from '../shared/policy.js';
import type { DispatchRecord, Incident, SystemSettings } from '../shared/types.js';

export function signWebhookPayload(body: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(body).digest('hex');
}

function makeDispatchId(): string {
  return `dsp-${crypto.randomBytes(4).toString('hex')}`;
}

export async function dispatchIncidentNotifications(params: {
  incident: Incident;
  settings: SystemSettings;
  sseClientCount: number;
  webhookSecret?: string;
}): Promise<DispatchRecord[]> {
  const { incident, settings, sseClientCount, webhookSecret } = params;
  const now = new Date().toISOString();
  const records: DispatchRecord[] = [];

  // 1. Person-facing Kiosk Display alert (live in connected kiosk/scanner UI)
  records.push({
    id: makeDispatchId(),
    channel: 'person_kiosk',
    target: `${incident.zoneName} · Public Display`,
    mode: settings.kioskDisplayEnabled ? 'live' : 'simulated',
    status: settings.kioskDisplayEnabled && sseClientCount > 0 ? 'delivered' : 'dry_run',
    timestamp: now,
    messagePreview: incident.personGuidance,
  });

  // 2. Person-facing SMS/Mobile guidance preview (simulated unless integrated with Twilio/etc.)
  records.push({
    id: makeDispatchId(),
    channel: 'person_sms_preview',
    target: 'Opt-in Visitor Mobile (Gateway Preview)',
    mode: 'simulated',
    status: 'dry_run',
    timestamp: now,
    messagePreview: formatPersonSmsMessage({
      facilityName: settings.facilityName,
      zoneName: incident.zoneName,
      headline: incident.headline,
      dispenserLocation: incident.dispenserLocation,
      severity: incident.severity,
    }),
  });

  // 3. Authority live console SSE push
  records.push({
    id: makeDispatchId(),
    channel: 'authority_sse',
    target: `${incident.authorityUnit} (${sseClientCount} live console${sseClientCount === 1 ? '' : 's'})`,
    mode: 'live',
    status: sseClientCount > 0 ? 'delivered' : 'dry_run',
    timestamp: now,
    messagePreview: incident.authoritySummary,
  });

  // 4. Authority Email preview (simulated — configure SMTP/Resend for production delivery)
  records.push({
    id: makeDispatchId(),
    channel: 'authority_email_preview',
    target: settings.authorityEmail,
    mode: 'simulated',
    status: 'dry_run',
    timestamp: now,
    messagePreview: `Subject: [${incident.severity.toUpperCase()}] PPE Alert — ${incident.zoneName}\n${incident.authoritySummary}\nAction: ${incident.recommendedAction}`,
  });

  // 5. Optional real HTTP Webhook dispatch with HMAC-SHA256 signature
  const targetUrl = settings.webhookUrl.trim();
  if (targetUrl) {
    const result = await sendWebhook({
      url: targetUrl,
      secret: webhookSecret,
      payload: {
        event: 'sentinel.incident.created',
        facility: settings.facilityName,
        incident: {
          id: incident.id,
          zoneId: incident.zoneId,
          zoneName: incident.zoneName,
          source: incident.source,
          severity: incident.severity,
          riskScore: incident.riskScore,
          violations: incident.violations,
          headline: incident.headline,
          authoritySummary: incident.authoritySummary,
          recommendedAction: incident.recommendedAction,
          createdAt: incident.createdAt,
        },
      },
    });
    records.push(result);
  }

  return records;
}

export async function sendWebhook(params: {
  url: string;
  secret?: string;
  payload: unknown;
}): Promise<DispatchRecord> {
  const { url, secret, payload } = params;
  const started = Date.now();
  const body = JSON.stringify(payload);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'User-Agent': 'SentinelPPE/1.0',
  };
  if (secret) {
    headers['X-Sentinel-Signature'] = `sha256=${signWebhookPayload(body, secret)}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;
    return {
      id: makeDispatchId(),
      channel: 'authority_webhook',
      target: url,
      mode: 'live',
      status: response.ok ? 'delivered' : 'failed',
      httpStatus: response.status,
      latencyMs,
      timestamp: new Date().toISOString(),
      messagePreview: response.ok
        ? `Signed webhook accepted (HTTP ${response.status}) in ${latencyMs} ms`
        : `Webhook endpoint responded with HTTP ${response.status}`,
      error: response.ok ? undefined : `HTTP ${response.status} ${response.statusText}`,
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const message = err instanceof Error ? err.message : 'Unknown network error';
    return {
      id: makeDispatchId(),
      channel: 'authority_webhook',
      target: url,
      mode: 'live',
      status: 'failed',
      latencyMs,
      timestamp: new Date().toISOString(),
      messagePreview: `Webhook delivery failed after ${latencyMs} ms`,
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}
