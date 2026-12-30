import type { LandmarkPoint, PersonPpeAssessment, RoiDebugMetrics } from '@shared/types';

/**
 * Hybrid Browser AI Detector
 * --------------------------
 * Uses real TensorFlow.js pretrained models loaded on demand:
 *   - BlazeFace: face bounding boxes + 6 facial landmarks (eyes, nose, mouth, ears)
 *   - COCO-SSD: person bounding boxes (fallback & crowd count)
 *
 * Mask compliance is estimated via a transparent, inspectable YCbCr skin-ratio
 * and color-uniformity ROI heuristic sampled relative to the BlazeFace landmarks.
 * Items that cannot be reliably classified by these models (face shield, gloves, gown)
 * are explicitly returned as `null` rather than fabricated.
 */

type BlazeFaceModel = {
  estimateFaces: (
    input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    returnTensors?: boolean,
  ) => Promise<
    Array<{
      topLeft: [number, number] | number[];
      bottomRight: [number, number] | number[];
      landmarks?: number[][];
      probability?: number | number[];
    }>
  >;
};

type CocoModel = {
  detect: (
    input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
    maxNumBoxes?: number,
    minScore?: number,
  ) => Promise<Array<{ bbox: [number, number, number, number]; class: string; score: number }>>;
};

export interface ModelLoadState {
  ready: boolean;
  loading: boolean;
  error: string | null;
  activeModels: string[];
}

let blazeModel: BlazeFaceModel | null = null;
let cocoModel: CocoModel | null = null;
let loadingPromise: Promise<ModelLoadState> | null = null;

export async function loadHybridModels(
  onProgress?: (msg: string) => void,
): Promise<ModelLoadState> {
  if (blazeModel && cocoModel) {
    return {
      ready: true,
      loading: false,
      error: null,
      activeModels: ['BlazeFace', 'COCO-SSD (lite_mobilenet_v2)'],
    };
  }
  if (loadingPromise) return loadingPromise;

  loadingPromise = (async () => {
    try {
      onProgress?.('Initializing TensorFlow.js runtime...');
      const tf = await import('@tensorflow/tfjs');
      await tf.ready();

      onProgress?.('Loading BlazeFace facial landmark model...');
      const blazeface = await import('@tensorflow-models/blazeface');
      blazeModel = (await blazeface.load()) as unknown as BlazeFaceModel;

      onProgress?.('Loading COCO-SSD person detector...');
      const cocoSsd = await import('@tensorflow-models/coco-ssd');
      cocoModel = (await cocoSsd.load({ base: 'lite_mobilenet_v2' })) as unknown as CocoModel;

      return {
        ready: true,
        loading: false,
        error: null,
        activeModels: ['BlazeFace', 'COCO-SSD (lite_mobilenet_v2)'],
      };
    } catch (err) {
      loadingPromise = null;
      const msg = err instanceof Error ? err.message : 'Failed to load browser ML models.';
      return {
        ready: false,
        loading: false,
        error: `${msg}. Check network access to download TensorFlow.js model weights, or switch to Simulation Mode.`,
        activeModels: [],
      };
    }
  })();

  return loadingPromise;
}

function isSkinPixelYCbCr(r: number, g: number, b: number): boolean {
  // Standard YCbCr skin-tone cluster with luminance guard against dark shadows/clipped white
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
  const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
  return y > 40 && y < 245 && cb >= 75 && cb <= 132 && cr >= 129 && cr <= 178;
}

function sampleRegionStats(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
): { skinRatio: number; colorVariance: number } {
  const sx = Math.max(0, Math.floor(rx));
  const sy = Math.max(0, Math.floor(ry));
  const sw = Math.max(2, Math.min(w - sx, Math.floor(rw)));
  const sh = Math.max(2, Math.min(h - sy, Math.floor(rh)));
  const data = ctx.getImageData(sx, sy, sw, sh).data;

  let skinCount = 0;
  let total = 0;
  let sumLuma = 0;
  let sumLumaSq = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (isSkinPixelYCbCr(r, g, b)) skinCount += 1;
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    sumLuma += luma;
    sumLumaSq += luma * luma;
    total += 1;
  }

  const mean = total > 0 ? sumLuma / total : 0;
  const variance = total > 0 ? Math.max(0, sumLumaSq / total - mean * mean) : 0;
  return {
    skinRatio: total > 0 ? skinCount / total : 0,
    colorVariance: Math.sqrt(variance),
  };
}

function analyzeFaceMaskHeuristic(
  sampleCtx: CanvasRenderingContext2D,
  frameW: number,
  frameH: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  landmarks: number[][],
): { maskPresent: boolean; maskProperFit: boolean; debug: RoiDebugMetrics } {
  const faceW = Math.max(12, x2 - x1);
  const faceH = Math.max(12, y2 - y1);

  const rightEye = landmarks[0] ?? [x1 + faceW * 0.3, y1 + faceH * 0.36];
  const leftEye = landmarks[1] ?? [x1 + faceW * 0.7, y1 + faceH * 0.36];
  const nose = landmarks[2] ?? [x1 + faceW * 0.5, y1 + faceH * 0.56];
  const mouth = landmarks[3] ?? [x1 + faceW * 0.5, y1 + faceH * 0.76];

  const eyeY = (rightEye[1] + leftEye[1]) * 0.5;
  const cheekY = eyeY + faceH * 0.12;
  const cheekSize = faceW * 0.16;

  // Baseline skin ratio taken from upper-cheek / brow area unlikely to be masked
  const leftCheek = sampleRegionStats(sampleCtx, frameW, frameH, x1 + faceW * 0.12, cheekY, cheekSize, cheekSize * 0.75);
  const rightCheek = sampleRegionStats(sampleCtx, frameW, frameH, x2 - faceW * 0.28, cheekY, cheekSize, cheekSize * 0.75);
  const cheekSkinBaseline = (leftCheek.skinRatio + rightCheek.skinRatio) * 0.5;

  const nosePatch = sampleRegionStats(
    sampleCtx,
    frameW,
    frameH,
    nose[0] - faceW * 0.13,
    nose[1] - faceH * 0.08,
    faceW * 0.26,
    faceH * 0.16,
  );

  const mouthPatch = sampleRegionStats(
    sampleCtx,
    frameW,
    frameH,
    mouth[0] - faceW * 0.24,
    mouth[1] - faceH * 0.11,
    faceW * 0.48,
    faceH * 0.25,
  );

  const lowerFaceUniformity = Number(Math.max(0, 1 - mouthPatch.colorVariance / 70).toFixed(2));
  const baseline = Math.max(0.28, cheekSkinBaseline);

  // If mouth area has drastically less skin tone than the upper face baseline, a covering is likely present
  const mouthDropRatio = mouthPatch.skinRatio / baseline;
  const noseDropRatio = nosePatch.skinRatio / baseline;

  const maskPresent = mouthPatch.skinRatio < 0.26 || mouthDropRatio < 0.52;
  const noseCovered = nosePatch.skinRatio < 0.34 || noseDropRatio < 0.62;
  const maskProperFit = maskPresent && noseCovered;

  const heuristicScore = Number(
    Math.min(1, Math.max(0, maskPresent ? (maskProperFit ? 0.85 : 0.72) : 0.82 - mouthPatch.skinRatio * 0.15)).toFixed(2),
  );

  return {
    maskPresent,
    maskProperFit,
    debug: {
      mouthSkinRatio: Number(mouthPatch.skinRatio.toFixed(2)),
      noseSkinRatio: Number(nosePatch.skinRatio.toFixed(2)),
      cheekSkinBaseline: Number(cheekSkinBaseline.toFixed(2)),
      lowerFaceUniformity,
      heuristicScore,
      method: 'hybrid_blazeface_roi',
    },
  };
}

const sampleCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null;

export async function detectFrameHybrid(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  sourceWidth: number,
  sourceHeight: number,
): Promise<PersonPpeAssessment[]> {
  if (!blazeModel || !sampleCanvas || sourceWidth < 16 || sourceHeight < 16) {
    return [];
  }

  sampleCanvas.width = sourceWidth;
  sampleCanvas.height = sourceHeight;
  const sctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
  if (!sctx) return [];
  sctx.drawImage(source, 0, 0, sourceWidth, sourceHeight);

  const [faces, objects] = await Promise.all([
    blazeModel.estimateFaces(sampleCanvas, false),
    cocoModel ? cocoModel.detect(sampleCanvas, 10, 0.45) : Promise.resolve([]),
  ]);

  const results: PersonPpeAssessment[] = [];

  faces.forEach((face, idx) => {
    const tl = face.topLeft as [number, number];
    const br = face.bottomRight as [number, number];
    const x1 = Math.max(0, tl[0]);
    const y1 = Math.max(0, tl[1]);
    const x2 = Math.min(sourceWidth, br[0]);
    const y2 = Math.min(sourceHeight, br[1]);
    const w = Math.max(1, x2 - x1);
    const h = Math.max(1, y2 - y1);

    const rawProb = Array.isArray(face.probability) ? face.probability[0] : (face.probability ?? 0.75);
    const landmarksRaw = face.landmarks ?? [];
    const { maskPresent, maskProperFit, debug } = analyzeFaceMaskHeuristic(
      sctx,
      sourceWidth,
      sourceHeight,
      x1,
      y1,
      x2,
      y2,
      landmarksRaw,
    );

    const landmarkNames = ['R-Eye', 'L-Eye', 'Nose', 'Mouth', 'R-Ear', 'L-Ear'];
    const landmarks: LandmarkPoint[] = landmarksRaw.map((pt, i) => ({
      x: pt[0] / sourceWidth,
      y: pt[1] / sourceHeight,
      label: landmarkNames[i],
    }));

    results.push({
      trackId: `face-${idx + 1}`,
      bbox: {
        x: x1 / sourceWidth,
        y: y1 / sourceHeight,
        width: w / sourceWidth,
        height: h / sourceHeight,
      },
      confidence: Number(rawProb.toFixed(2)),
      maskPresent,
      maskProperFit,
      faceShieldPresent: null,
      glovesPresent: null,
      gownPresent: null,
      proximityViolation: false,
      landmarks,
      debug,
      label: `Subject #${idx + 1}`,
    });
  });

  // Check pairwise proximity between detected faces when >= 2 visible (rough normalized proxy)
  if (results.length >= 2) {
    for (let i = 0; i < results.length; i += 1) {
      for (let j = i + 1; j < results.length; j += 1) {
        const a = results[i].bbox;
        const b = results[j].bbox;
        const ax = a.x + a.width / 2;
        const ay = a.y + a.height / 2;
        const bx = b.x + b.width / 2;
        const by = b.y + b.height / 2;
        const dist = Math.hypot(ax - bx, ay - by);
        const avgSize = (a.width + b.width) * 0.5;
        if (dist < avgSize * 2.1) {
          results[i].proximityViolation = true;
          results[j].proximityViolation = true;
        }
      }
    }
  }

  // If no faces were detected, show person bounding boxes from COCO-SSD as "unverified face framing"
  if (results.length === 0 && objects.length > 0) {
    objects
      .filter((o) => o.class === 'person')
      .forEach((obj, idx) => {
        const [ox, oy, ow, oh] = obj.bbox;
        results.push({
          trackId: `person-${idx + 1}`,
          bbox: {
            x: ox / sourceWidth,
            y: oy / sourceHeight,
            width: ow / sourceWidth,
            height: oh / sourceHeight,
          },
          confidence: Number(obj.score.toFixed(2)),
          maskPresent: true, // Do not false-alarm when face is turned away / unframed
          maskProperFit: true,
          faceShieldPresent: null,
          glovesPresent: null,
          gownPresent: null,
          proximityViolation: false,
          label: `Person (face not framed)`,
        });
      });
  }

  return results;
}
