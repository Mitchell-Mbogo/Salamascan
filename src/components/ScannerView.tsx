import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Cpu,
  Eye,
  Film,
  Image as ImageIcon,
  Info,
  Pause,
  Play,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import { PPE_LABELS, ZONE_POLICIES } from '@shared/constants';
import {
  evaluatePpeCompliance,
  formatPersonSmsMessage,
  shouldTriggerCooldownAlert,
} from '@shared/policy';
import type {
  CreateIncidentPayload,
  DetectionSource,
  Incident,
  PersonPpeAssessment,
  SystemSettings,
} from '@shared/types';
import { detectFrameHybrid, loadHybridModels, type ModelLoadState } from '../lib/detector';
import {
  createInitialActors,
  injectScenario,
  renderSimulationScene,
  stepActors,
  type ScenarioPreset,
  type SimActor,
} from '../lib/simulation';

interface ScannerViewProps {
  settings: SystemSettings;
  onFlagViolation: (payload: CreateIncidentPayload) => Promise<Incident | null>;
  onOpenKiosk: () => void;
}

const SOURCE_OPTIONS: Array<{ id: DetectionSource; label: string; icon: typeof Camera }> = [
  { id: 'simulation', label: 'Simulation Feed', icon: Sparkles },
  { id: 'webcam', label: 'Live Webcam', icon: Camera },
  { id: 'image', label: 'Upload Image', icon: ImageIcon },
  { id: 'video', label: 'Video File', icon: Film },
];

export function ScannerView({ settings, onFlagViolation, onOpenKiosk }: ScannerViewProps) {
  const [source, setSource] = useState<DetectionSource>('simulation');
  const [scanning, setScanning] = useState(true);
  const [showOverlay, setShowOverlay] = useState(true);
  const [showDebug, setShowDebug] = useState(false);
  const [showSmsPreview, setShowSmsPreview] = useState(false);

  const [modelState, setModelState] = useState<ModelLoadState>({
    ready: false,
    loading: false,
    error: null,
    activeModels: [],
  });
  const [loadMessage, setLoadMessage] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [mediaLoaded, setMediaLoaded] = useState(false);

  const [assessments, setAssessments] = useState<PersonPpeAssessment[]>([]);
  const [lastTriggeredCount, setLastTriggeredCount] = useState(0);
  const [fps, setFps] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const actorsRef = useRef<SimActor[]>(createInitialActors());
  const cooldownMapRef = useRef<Map<string, number>>(new Map());
  const pendingPostRef = useRef<Set<string>>(new Set());
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const zone = ZONE_POLICIES[settings.activeZoneId];

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const captureCompactSnapshot = useCallback((canvas: HTMLCanvasElement): string | undefined => {
    try {
      const thumbW = 320;
      const thumbH = Math.max(180, Math.round((canvas.height / canvas.width) * thumbW));
      const tmp = document.createElement('canvas');
      tmp.width = thumbW;
      tmp.height = thumbH;
      const ctx = tmp.getContext('2d');
      if (!ctx) return undefined;
      ctx.drawImage(canvas, 0, 0, thumbW, thumbH);
      return tmp.toDataURL('image/jpeg', 0.72);
    } catch {
      return undefined;
    }
  }, []);

  const processComplianceAndFlag = useCallback(
    (items: PersonPpeAssessment[], activeSource: DetectionSource) => {
      const currentSettings = settingsRef.current;
      const now = Date.now();

      for (const item of items) {
        if (item.confidence < currentSettings.confidenceThreshold) continue;
        const evalResult = evaluatePpeCompliance(
          item,
          currentSettings.activeZoneId,
          currentSettings.pathogenProfile,
          item.confidence,
        );
        if (evalResult.compliant) continue;

        const key = `${currentSettings.activeZoneId}:${item.trackId}:${evalResult.violations.join(',')}`;
        const lastMs = cooldownMapRef.current.get(key);
        if (!shouldTriggerCooldownAlert(lastMs, now, currentSettings.cooldownSeconds)) continue;
        if (pendingPostRef.current.has(key)) continue;

        cooldownMapRef.current.set(key, now);
        pendingPostRef.current.add(key);

        const snapshotDataUrl = canvasRef.current
          ? captureCompactSnapshot(canvasRef.current)
          : undefined;

        void onFlagViolation({
          trackId: item.trackId,
          zoneId: currentSettings.activeZoneId,
          source: activeSource,
          confidence: item.confidence,
          assessment: {
            maskPresent: item.maskPresent,
            maskProperFit: item.maskProperFit,
            faceShieldPresent: item.faceShieldPresent,
            glovesPresent: item.glovesPresent,
            gownPresent: item.gownPresent,
            proximityViolation: item.proximityViolation,
          },
          snapshotDataUrl,
        })
          .then((created) => {
            if (created) setLastTriggeredCount((c) => c + 1);
          })
          .finally(() => {
            pendingPostRef.current.delete(key);
          });
      }
    },
    [captureCompactSnapshot, onFlagViolation],
  );

  // Draw detection overlays for real camera / image / video frames
  const drawRealOverlay = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      width: number,
      height: number,
      items: PersonPpeAssessment[],
    ) => {
      if (!showOverlay) return;
      const currentSettings = settingsRef.current;

      for (const item of items) {
        const evalResult = evaluatePpeCompliance(
          item,
          currentSettings.activeZoneId,
          currentSettings.pathogenProfile,
          item.confidence,
        );
        const bx = item.bbox.x * width;
        const by = item.bbox.y * height;
        const bw = item.bbox.width * width;
        const bh = item.bbox.height * height;

        const color = evalResult.compliant
          ? '#10b981'
          : evalResult.severity === 'critical' || evalResult.severity === 'high'
            ? '#ef4444'
            : '#f59e0b';

        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(bx, by, bw, bh);

        const label = evalResult.compliant
          ? `OK · ${Math.round(item.confidence * 100)}%`
          : `${evalResult.severity.toUpperCase()} · ${evalResult.headline}`;
        ctx.font = '600 11px "JetBrains Mono", monospace';
        const tw = ctx.measureText(label).width + 12;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(bx, Math.max(4, by - 22), tw, 18, 4);
        ctx.fill();
        ctx.fillStyle = '#0b1117';
        ctx.fillText(label, bx + 6, Math.max(17, by - 9));

        if (showDebug && item.landmarks) {
          for (const pt of item.landmarks) {
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.arc(pt.x * width, pt.y * height, 3, 0, Math.PI * 2);
            ctx.fill();
          }
          if (item.debug) {
            ctx.font = '500 10px "JetBrains Mono", monospace';
            ctx.fillStyle = 'rgba(11, 17, 23, 0.85)';
            ctx.fillRect(bx, by + bh + 4, 172, 48);
            ctx.fillStyle = '#e2e8f0';
            ctx.fillText(`mouthSkin: ${item.debug.mouthSkinRatio}`, bx + 6, by + bh + 17);
            ctx.fillText(`noseSkin:  ${item.debug.noseSkinRatio}`, bx + 6, by + bh + 30);
            ctx.fillText(`cheekBase: ${item.debug.cheekSkinBaseline}`, bx + 6, by + bh + 43);
          }
        }
      }
    },
    [showDebug, showOverlay],
  );

  // Lazy-load ML models when leaving Simulation mode
  useEffect(() => {
    if (source === 'simulation') {
      stopCameraStream();
      setCameraError(null);
      return;
    }

    let cancelled = false;
    setModelState((prev) => ({ ...prev, loading: !prev.ready, error: null }));
    void loadHybridModels((msg) => {
      if (!cancelled) setLoadMessage(msg);
    }).then((result) => {
      if (!cancelled) setModelState(result);
    });

    if (source === 'webcam') {
      setMediaLoaded(false);
      setCameraError(null);
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Webcam API is unavailable in this browser context.');
        return () => {
          cancelled = true;
        };
      }
      navigator.mediaDevices
        .getUserMedia({ video: { width: 960, height: 540, facingMode: 'user' }, audio: false })
        .then((stream) => {
          if (cancelled) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
            void videoRef.current.play();
            setMediaLoaded(true);
          }
        })
        .catch((err) => {
          if (!cancelled) {
            setCameraError(
              err instanceof Error
                ? `Camera access unavailable: ${err.message}. You can upload an image/video or use Simulation Feed.`
                : 'Unable to access webcam.',
            );
          }
        });
    } else {
      stopCameraStream();
      setMediaLoaded(false);
      setCameraError(null);
    }

    return () => {
      cancelled = true;
      if (source === 'webcam') stopCameraStream();
    };
  }, [source, stopCameraStream]);

  // Simulation animation & compliance loop
  useEffect(() => {
    if (source !== 'simulation') return;

    let rafId = 0;
    let lastTs = performance.now();
    let frameCount = 0;
    let fpsTimer = lastTs;
    let lastEvalTs = 0;

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      if (scanning) {
        actorsRef.current = stepActors(actorsRef.current, dt);
      }

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const items = renderSimulationScene(
            ctx,
            canvas.width,
            canvas.height,
            actorsRef.current,
            settingsRef.current.activeZoneId,
            settingsRef.current.pathogenProfile,
            showOverlay,
            showDebug,
            now / 1000,
          );
          if (now - lastEvalTs > 350) {
            lastEvalTs = now;
            setAssessments(items);
            if (scanning) processComplianceAndFlag(items, 'simulation');
          }
        }
      }

      frameCount += 1;
      if (now - fpsTimer >= 1000) {
        setFps(frameCount);
        frameCount = 0;
        fpsTimer = now;
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [processComplianceAndFlag, scanning, showDebug, showOverlay, source]);

  // Hybrid ML inference loop for webcam & video
  useEffect(() => {
    if (source !== 'webcam' && source !== 'video') return;
    if (!modelState.ready || !scanning) return;

    let active = true;
    let runningInference = false;
    let frames = 0;
    let fpsStart = performance.now();

    const interval = window.setInterval(() => {
      if (!active || runningInference) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas || video.readyState < 2 || video.videoWidth === 0) return;

      runningInference = true;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        runningInference = false;
        return;
      }

      void detectFrameHybrid(video, video.videoWidth, video.videoHeight)
        .then((items) => {
          if (!active) return;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          drawRealOverlay(ctx, canvas.width, canvas.height, items);
          setAssessments(items);
          processComplianceAndFlag(items, source);
          frames += 1;
          const elapsed = performance.now() - fpsStart;
          if (elapsed >= 1000) {
            setFps(Math.round((frames * 1000) / elapsed));
            frames = 0;
            fpsStart = performance.now();
          }
        })
        .catch(() => {
          // Ignore single frame inference errors
        })
        .finally(() => {
          runningInference = false;
        });
    }, 280);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [drawRealOverlay, modelState.ready, processComplianceAndFlag, scanning, source]);

  const handleFileUpload = (file: File) => {
    const url = URL.createObjectURL(file);
    if (source === 'image') {
      const img = imageRef.current ?? new Image();
      imageRef.current = img;
      img.onload = () => {
        setMediaLoaded(true);
        const canvas = canvasRef.current;
        if (!canvas) return;
        const maxW = 960;
        const scale = img.naturalWidth > maxW ? maxW / img.naturalWidth : 1;
        canvas.width = Math.round(img.naturalWidth * scale);
        canvas.height = Math.round(img.naturalHeight * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        if (modelState.ready) {
          void detectFrameHybrid(canvas, canvas.width, canvas.height).then((items) => {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            drawRealOverlay(ctx, canvas.width, canvas.height, items);
            setAssessments(items);
            processComplianceAndFlag(items, 'image');
          });
        }
      };
      img.src = url;
    } else if (source === 'video' && videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.src = url;
      videoRef.current.loop = true;
      videoRef.current.muted = true;
      void videoRef.current.play();
      setMediaLoaded(true);
    }
  };

  // Re-run overlay cleanly when user toggles debug on uploaded static image
  useEffect(() => {
    if (source !== 'image' || !mediaLoaded || !imageRef.current || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(imageRef.current, 0, 0, canvas.width, canvas.height);
    drawRealOverlay(ctx, canvas.width, canvas.height, assessments);
  }, [assessments, drawRealOverlay, mediaLoaded, source]);

  const handleInject = (preset: ScenarioPreset) => {
    actorsRef.current = injectScenario(actorsRef.current, preset);
    if (preset === 'all_compliant') {
      cooldownMapRef.current.clear();
    }
  };

  // Evaluate all active detections for sidebar & alert banner
  const evaluated = assessments.map((item) => ({
    item,
    evaluation: evaluatePpeCompliance(
      item,
      settings.activeZoneId,
      settings.pathogenProfile,
      item.confidence,
    ),
  }));
  const highestViolation = evaluated
    .filter((e) => !e.evaluation.compliant)
    .sort((a, b) => b.evaluation.riskScore - a.evaluation.riskScore)[0];

  const compliantCount = evaluated.filter((e) => e.evaluation.compliant).length;

  return (
    <div className="mx-auto max-w-[1440px] space-y-5">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-white">Live PPE Scanner</h1>
          <p className="mt-0.5 text-sm text-slate-400">
            Monitoring <span className="font-medium text-slate-200">{zone.name}</span> — requires{' '}
            {zone.requiredPpe.map((p) => PPE_LABELS[p]).join(', ')}.
          </p>
        </div>

        {/* Source Mode Switcher */}
        <div className="inline-flex flex-wrap rounded-xl border border-borderSubtle bg-slatebase p-1">
          {SOURCE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = source === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSource(opt.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'bg-sky-500/20 text-sky-200 ring-1 ring-sky-400/35'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Split Grid */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        {/* Left: Viewport + Person Guidance Banner */}
        <div className="space-y-4 xl:col-span-8">
          <div className="overflow-hidden rounded-2xl border border-borderSubtle bg-slatebase shadow-xl">
            {/* Viewport Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-borderSubtle bg-surface/60 px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2.5">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider ${
                    source === 'simulation'
                      ? 'bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30'
                      : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      source === 'simulation' ? 'bg-amber-400' : 'bg-emerald-400 animate-pulse'
                    }`}
                  />
                  {source === 'simulation' ? 'Simulation Feed' : `Live ${source}`}
                </span>
                <span className="font-mono text-[11px] text-slate-400">{fps} FPS</span>
                <span className="hidden font-mono text-[11px] text-slate-500 sm:inline">
                  | {lastTriggeredCount} alerts dispatched this session
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowOverlay((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium ${
                    showOverlay
                      ? 'border-sky-400/35 bg-sky-500/15 text-sky-200'
                      : 'border-borderSubtle text-slate-400 hover:text-white'
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  Boxes
                </button>
                <button
                  type="button"
                  onClick={() => setShowDebug((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium ${
                    showDebug
                      ? 'border-indigo-400/35 bg-indigo-500/15 text-indigo-200'
                      : 'border-borderSubtle text-slate-400 hover:text-white'
                  }`}
                >
                  <Cpu className="h-3 w-3" />
                  ROI Debug
                </button>
                <button
                  type="button"
                  onClick={() => setScanning((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                    scanning
                      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                      : 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                  }`}
                >
                  {scanning ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                  {scanning ? 'Scanning' : 'Paused'}
                </button>
              </div>
            </div>

            {/* Canvas Frame */}
            <div className="relative aspect-video w-full bg-obsidian bg-tech-grid">
              <video ref={videoRef} playsInline muted className="hidden" />
              <canvas
                ref={canvasRef}
                width={960}
                height={540}
                className="h-full w-full object-contain"
              />

              {/* Model loading overlay for real AI modes */}
              {source !== 'simulation' && modelState.loading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-obsidian/85 p-6 text-center backdrop-blur-sm">
                  <div className="h-9 w-9 animate-spin rounded-full border-2 border-sky-500/25 border-t-sky-400" />
                  <p className="mt-3 text-sm font-medium text-white">Loading Browser AI Models</p>
                  <p className="mt-1 font-mono text-xs text-sky-300">{loadMessage}</p>
                </div>
              )}

              {/* Camera or model error overlay */}
              {source !== 'simulation' && (modelState.error || cameraError) && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-obsidian/90 p-6 text-center">
                  <AlertTriangle className="h-9 w-9 text-amber-400" />
                  <p className="mt-3 max-w-md text-sm font-medium text-white">
                    {cameraError || modelState.error}
                  </p>
                  <button
                    type="button"
                    onClick={() => setSource('simulation')}
                    className="mt-4 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-obsidian hover:bg-sky-400"
                  >
                    Switch to Simulation Feed
                  </button>
                </div>
              )}

              {/* Upload prompt for Image / Video */}
              {(source === 'image' || source === 'video') && !mediaLoaded && !modelState.loading && !modelState.error && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-obsidian/70 p-6 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-500/15 ring-1 ring-sky-400/30">
                    <Upload className="h-6 w-6 text-sky-400" />
                  </div>
                  <p className="mt-3 text-sm font-medium text-white">
                    Upload a {source === 'image' ? 'photo' : 'short video clip'} to analyze with BlazeFace + COCO-SSD
                  </p>
                  <p className="mt-1 max-w-md text-xs text-slate-400">
                    Processing runs locally inside your browser — frames are never uploaded unless an incident thumbnail is saved to your local API.
                  </p>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-4 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-obsidian hover:bg-sky-400"
                  >
                    Choose {source === 'image' ? 'Image' : 'Video'} File
                  </button>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept={source === 'image' ? 'image/*' : 'video/*'}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handleFileUpload(file);
                }}
              />

              {/* Re-upload button when media loaded */}
              {(source === 'image' || source === 'video') && mediaLoaded && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg border border-borderStrong bg-slatebase/90 px-3 py-1.5 text-xs font-medium text-slate-200 backdrop-blur hover:border-sky-400"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Replace File
                </button>
              )}
            </div>
          </div>

          {/* Person-Facing Immediate Notification Banner */}
          {highestViolation ? (
            <div
              className={`rounded-2xl border p-4 transition-all ${
                highestViolation.evaluation.severity === 'critical' ||
                highestViolation.evaluation.severity === 'high'
                  ? 'animate-pulse-border border-red-500/50 bg-red-950/35'
                  : 'border-amber-500/40 bg-amber-950/25'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                      highestViolation.evaluation.severity === 'critical' ||
                      highestViolation.evaluation.severity === 'high'
                        ? 'bg-red-500/20 text-red-300'
                        : 'bg-amber-500/20 text-amber-300'
                    }`}
                  >
                    <ShieldAlert className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-red-300">
                        Person Notification Active · Risk {highestViolation.evaluation.riskScore}/100
                      </span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                        {highestViolation.item.trackId}
                      </span>
                    </div>
                    <h2 className="mt-1 text-sm font-semibold text-white">
                      {highestViolation.evaluation.headline}
                    </h2>
                    <p className="mt-1 text-xs leading-relaxed text-slate-200/90">
                      {highestViolation.evaluation.personGuidance}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowSmsPreview((v) => !v)}
                    className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10"
                  >
                    {showSmsPreview ? 'Hide SMS Preview' : 'SMS Preview'}
                  </button>
                  <button
                    type="button"
                    onClick={onOpenKiosk}
                    className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-200"
                  >
                    Open Kiosk
                  </button>
                </div>
              </div>

              {showSmsPreview && (
                <div className="mt-3 rounded-xl border border-white/10 bg-obsidian/70 p-3">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
                    Simulated Mobile / SMS Alert Payload
                  </p>
                  <p className="mt-1 font-mono text-xs leading-relaxed text-slate-300">
                    {formatPersonSmsMessage({
                      facilityName: settings.facilityName,
                      zoneName: zone.name,
                      headline: highestViolation.evaluation.headline,
                      dispenserLocation: zone.dispenserLocation,
                      severity: highestViolation.evaluation.severity,
                    })}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-950/20 p-4">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-300">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-emerald-200">
                    Zone Compliant — No Active Violations
                  </p>
                  <p className="text-xs text-slate-300/80">
                    All currently framed subjects satisfy verifiable PPE requirements for {zone.name}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenKiosk}
                className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/20"
              >
                Kiosk View
              </button>
            </div>
          )}

          {/* Transparency Note */}
          <div className="flex items-start gap-2.5 rounded-xl border border-borderSubtle bg-slatebase/70 p-3 text-xs text-slate-400">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-400" />
            <p className="leading-relaxed">
              <strong className="text-slate-200">How detection works:</strong> Live Webcam, Image,
              and Video modes run real TensorFlow.js <code className="text-sky-300">BlazeFace</code>{' '}
              + <code className="text-sky-300">COCO-SSD</code> models locally and evaluate lower-face
              mask occlusion using a transparent YCbCr skin-ratio heuristic. Clear face shields,
              gloves, and gowns are marked <code className="text-slate-300">Unverified</code> in
              camera mode so the system never invents unsupported detections.
            </p>
          </div>
        </div>

        {/* Right Rail: Scenarios + Active Detections */}
        <div className="space-y-4 xl:col-span-4">
          {/* Quick Scenario Injector (Simulation Mode) */}
          {source === 'simulation' && (
            <div className="rounded-2xl border border-borderSubtle bg-slatebase p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">Simulate Public Event</h2>
                <span className="font-mono text-[10px] uppercase tracking-wider text-amber-300">
                  Interactive
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Trigger synthetic detections to test flagging, cooldowns, kiosk guidance, and
                authority alerts immediately.
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleInject('no_mask')}
                  className="rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-2 text-left text-xs font-medium text-red-200 transition hover:bg-red-500/20"
                >
                  + No Mask Entry
                </button>
                <button
                  type="button"
                  onClick={() => handleInject('improper_fit')}
                  className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-2 text-left text-xs font-medium text-amber-200 transition hover:bg-amber-500/20"
                >
                  + Exposed Nose
                </button>
                <button
                  type="button"
                  onClick={() => handleInject('missing_shield')}
                  className="rounded-lg border border-indigo-500/35 bg-indigo-500/10 px-2.5 py-2 text-left text-xs font-medium text-indigo-200 transition hover:bg-indigo-500/20"
                >
                  + Missing Shield/Gloves
                </button>
                <button
                  type="button"
                  onClick={() => handleInject('crowd_surge')}
                  className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-2.5 py-2 text-left text-xs font-medium text-sky-200 transition hover:bg-sky-500/20"
                >
                  + Crowd Surge
                </button>
              </div>
              <button
                type="button"
                onClick={() => handleInject('all_compliant')}
                className="mt-2 w-full rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/20"
              >
                Reset All Visitors to Compliant
              </button>
            </div>
          )}

          {/* Live Detections Summary */}
          <div className="rounded-2xl border border-borderSubtle bg-slatebase p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-sky-400" />
                <h2 className="text-sm font-semibold text-white">Tracked Subjects</h2>
              </div>
              <span className="font-mono text-xs text-slate-400">
                {compliantCount}/{evaluated.length} compliant
              </span>
            </div>

            <div className="mt-3 space-y-2.5">
              {evaluated.length === 0 ? (
                <div className="rounded-xl border border-dashed border-borderSubtle p-5 text-center text-xs text-slate-500">
                  No people currently framed in viewport.
                </div>
              ) : (
                evaluated.map(({ item, evaluation }) => (
                  <div
                    key={item.trackId}
                    className={`rounded-xl border p-3 ${
                      evaluation.compliant
                        ? 'border-emerald-500/25 bg-emerald-500/5'
                        : evaluation.severity === 'critical' || evaluation.severity === 'high'
                          ? 'border-red-500/35 bg-red-500/10'
                          : 'border-amber-500/30 bg-amber-500/10'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        {evaluation.compliant ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <XCircle
                            className={`h-4 w-4 ${
                              evaluation.severity === 'critical' || evaluation.severity === 'high'
                                ? 'text-red-400'
                                : 'text-amber-400'
                            }`}
                          />
                        )}
                        <span className="font-mono text-xs font-semibold text-white">
                          {item.label || item.trackId}
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-slate-300">
                        {Math.round(item.confidence * 100)}% conf
                      </span>
                    </div>

                    <p className="mt-1 text-xs font-medium text-slate-200">{evaluation.headline}</p>

                    {/* Mini PPE Status Chips */}
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <StatusChip label="Mask" value={item.maskPresent} />
                      <StatusChip label="Fit" value={item.maskPresent ? item.maskProperFit : false} />
                      {zone.requiredPpe.includes('face_shield') && (
                        <StatusChip label="Shield" value={item.faceShieldPresent} />
                      )}
                      {zone.requiredPpe.includes('gloves') && (
                        <StatusChip label="Gloves" value={item.glovesPresent} />
                      )}
                      {zone.requiredPpe.includes('gown') && (
                        <StatusChip label="Gown" value={item.gownPresent} />
                      )}
                      {item.proximityViolation && (
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 font-mono text-[10px] text-amber-200">
                          Too Close
                        </span>
                      )}
                    </div>

                    {!evaluation.compliant && (
                      <div className="mt-2.5">
                        <div className="flex justify-between font-mono text-[10px] text-slate-300">
                          <span>Infection Exposure Risk</span>
                          <span>{evaluation.riskScore}/100</span>
                        </div>
                        <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-obsidian/70">
                          <div
                            className={`h-full rounded-full ${
                              evaluation.riskScore >= 80
                                ? 'bg-red-500'
                                : evaluation.riskScore >= 58
                                  ? 'bg-orange-500'
                                  : 'bg-amber-400'
                            }`}
                            style={{ width: `${evaluation.riskScore}%` }}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Zone Authority Card */}
          <div className="rounded-2xl border border-borderSubtle bg-slatebase p-4 text-xs">
            <p className="font-mono text-[10px] uppercase tracking-wider text-sky-400">
              Assigned Response Unit
            </p>
            <p className="mt-1 text-sm font-semibold text-white">{zone.authorityUnit}</p>
            <p className="mt-1 text-slate-400">
              Nearest PPE dispenser:{' '}
              <span className="text-slate-200">{zone.dispenserLocation}</span>
            </p>
            <p className="mt-1 text-slate-400">
              Alert cooldown:{' '}
              <span className="font-mono text-slate-200">{settings.cooldownSeconds}s</span> ·
              Auto-escalate:{' '}
              <span className="font-mono text-slate-200">{settings.autoEscalateSeconds}s</span>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

function StatusChip({ label, value }: { label: string; value: boolean | null }) {
  if (value === null) {
    return (
      <span className="rounded bg-slate-700/60 px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
        {label}: N/A
      </span>
    );
  }
  return (
    <span
      className={`rounded px-1.5 py-0.5 font-mono text-[10px] ${
        value
          ? 'bg-emerald-500/20 text-emerald-300'
          : 'bg-red-500/20 text-red-300'
      }`}
    >
      {label}: {value ? 'OK' : 'Missing'}
    </span>
  );
}
