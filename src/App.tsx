import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_SETTINGS } from '@shared/constants';
import type {
  AnalyticsSummary,
  CreateIncidentPayload,
  Incident,
  IncidentStatus,
  SystemSettings,
  ZoneId,
} from '@shared/types';
import { AlertsView } from './components/AlertsView';
import { AnalyticsView } from './components/AnalyticsView';
import { KioskView } from './components/KioskView';
import { Layout, type NavTab, type ToastItem } from './components/Layout';
import { ScannerView } from './components/ScannerView';
import { SettingsView } from './components/SettingsView';
import { api, subscribeToEvents } from './lib/api';
import { playAlertChime } from './lib/audio';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('scanner');
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [apiConnected, setApiConnected] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6500);
  }, []);

  const refreshAnalytics = useCallback(async () => {
    try {
      const data = await api.analytics();
      setAnalytics(data);
    } catch {
      // Keep previous analytics state on transient error
    }
  }, []);

  // Initial load
  useEffect(() => {
    void Promise.all([api.getSettings(), api.listIncidents(), api.analytics()])
      .then(([s, list, stats]) => {
        setSettings(s);
        setIncidents(list.incidents);
        setAnalytics(stats);
        setApiConnected(true);
      })
      .catch(() => {
        setApiConnected(false);
      });
  }, []);

  // Subscribe to real-time SSE stream
  useEffect(() => {
    return subscribeToEvents({
      onConnectionChange: setApiConnected,
      onIncidentCreated: (incident) => {
        setIncidents((prev) => {
          if (prev.some((i) => i.id === incident.id)) return prev;
          return [incident, ...prev];
        });
        void refreshAnalytics();
        if (settingsRef.current.audioAlertsEnabled) {
          playAlertChime(incident.severity);
        }
        pushToast({
          title: `PPE Violation · ${incident.zoneName}`,
          description: `${incident.headline} (Risk ${incident.riskScore}/100)`,
          severity:
            incident.severity === 'critical' || incident.severity === 'high'
              ? 'critical'
              : 'warning',
          incidentId: incident.id,
        });
      },
      onIncidentUpdated: (updated) => {
        setIncidents((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
        void refreshAnalytics();
      },
      onIncidentEscalated: (escalated) => {
        setIncidents((prev) => prev.map((i) => (i.id === escalated.id ? escalated : i)));
        pushToast({
          title: `Escalated Alert · ${escalated.id}`,
          description: `Unacknowledged violation in ${escalated.zoneName} requires supervisor action.`,
          severity: 'critical',
          incidentId: escalated.id,
        });
      },
      onSettingsUpdated: (updated) => {
        setSettings(updated);
      },
      onStoreReset: ({ settings: s, incidents: list }) => {
        setSettings(s);
        setIncidents(list);
        setSelectedIncidentId(null);
        void refreshAnalytics();
      },
    });
  }, [pushToast, refreshAnalytics]);

  const handleFlagViolation = useCallback(async (payload: CreateIncidentPayload) => {
    try {
      const result = await api.createIncident(payload);
      if ('skipped' in result) return null;
      return result;
    } catch {
      return null;
    }
  }, []);

  const handleUpdateSettings = useCallback(async (patch: Partial<SystemSettings>) => {
    const updated = await api.updateSettings(patch);
    setSettings(updated);
  }, []);

  const handleUpdateZone = useCallback(
    (zoneId: ZoneId) => {
      void handleUpdateSettings({ activeZoneId: zoneId });
    },
    [handleUpdateSettings],
  );

  const handleToggleAudio = useCallback(() => {
    void handleUpdateSettings({ audioAlertsEnabled: !settings.audioAlertsEnabled });
  }, [handleUpdateSettings, settings.audioAlertsEnabled]);

  const handleUpdateStatus = useCallback(
    async (id: string, status: IncidentStatus, note?: string) => {
      const updated = await api.updateIncident(id, {
        status,
        actor: 'Authority Duty Officer',
        note,
      });
      setIncidents((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
      void refreshAnalytics();
    },
    [refreshAnalytics],
  );

  const handleReset = useCallback(
    async (seed: boolean) => {
      await api.reset(seed);
      pushToast({
        title: seed ? 'Demo Data Restored' : 'Incident History Cleared',
        description: seed
          ? 'Loaded sample simulated incidents across all zones.'
          : 'All persisted incident records have been removed.',
        severity: 'info',
      });
    },
    [pushToast],
  );

  const openAlertCount = useMemo(
    () => incidents.filter((i) => i.status === 'open' || i.status === 'notified').length,
    [incidents],
  );

  const escalatedCount = useMemo(
    () => incidents.filter((i) => i.escalated).length,
    [incidents],
  );

  const activeKioskAlert = useMemo(() => {
    return (
      incidents.find(
        (i) =>
          i.zoneId === settings.activeZoneId &&
          (i.status === 'open' || i.status === 'notified'),
      ) ?? null
    );
  }, [incidents, settings.activeZoneId]);

  const handleOpenIncident = useCallback((incidentId: string) => {
    setSelectedIncidentId(incidentId);
    setActiveTab('alerts');
  }, []);

  return (
    <Layout
      activeTab={activeTab}
      onSelectTab={setActiveTab}
      settings={settings}
      onUpdateZone={handleUpdateZone}
      onToggleAudio={handleToggleAudio}
      apiConnected={apiConnected}
      openAlertCount={openAlertCount}
      escalatedCount={escalatedCount}
      toasts={toasts}
      onDismissToast={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      onOpenIncident={handleOpenIncident}
    >
      {activeTab === 'scanner' && (
        <ScannerView
          settings={settings}
          onFlagViolation={handleFlagViolation}
          onOpenKiosk={() => setActiveTab('kiosk')}
        />
      )}

      {activeTab === 'alerts' && (
        <AlertsView
          incidents={incidents}
          selectedIncidentId={selectedIncidentId}
          onSelectIncident={setSelectedIncidentId}
          onUpdateStatus={handleUpdateStatus}
        />
      )}

      {activeTab === 'kiosk' && (
        <KioskView
          settings={settings}
          activeAlert={activeKioskAlert}
          onExit={() => setActiveTab('scanner')}
        />
      )}

      {activeTab === 'analytics' && <AnalyticsView analytics={analytics} />}

      {activeTab === 'settings' && (
        <SettingsView
          settings={settings}
          onSave={handleUpdateSettings}
          onReset={handleReset}
        />
      )}
    </Layout>
  );
}

export default App;
