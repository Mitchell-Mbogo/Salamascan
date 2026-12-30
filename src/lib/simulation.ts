import { evaluatePpeCompliance } from '@shared/policy';
import type {
  PathogenRiskProfile,
  PersonPpeAssessment,
  ZoneId,
} from '@shared/types';

export interface SimActor {
  id: string;
  name: string;
  x: number; // normalized 0.1..0.9
  y: number; // normalized 0.3..0.82
  vx: number;
  vy: number;
  scale: number;
  coatColor: string;
  skinColor: string;
  maskPresent: boolean;
  maskProperFit: boolean;
  faceShieldPresent: boolean;
  glovesPresent: boolean;
  gownPresent: boolean;
  confidence: number;
}

export type ScenarioPreset =
  | 'no_mask'
  | 'improper_fit'
  | 'missing_shield'
  | 'crowd_surge'
  | 'all_compliant';

let actorSeq = 5;

export function createInitialActors(): SimActor[] {
  return [
    {
      id: 'sim-101',
      name: 'Visitor A',
      x: 0.24,
      y: 0.56,
      vx: 0.018,
      vy: 0.004,
      scale: 0.96,
      coatColor: '#334155',
      skinColor: '#d9a482',
      maskPresent: true,
      maskProperFit: true,
      faceShieldPresent: true,
      glovesPresent: true,
      gownPresent: true,
      confidence: 0.93,
    },
    {
      id: 'sim-102',
      name: 'Visitor B',
      x: 0.54,
      y: 0.52,
      vx: -0.014,
      vy: 0.003,
      scale: 1.0,
      coatColor: '#1e3a5f',
      skinColor: '#c68d68',
      maskPresent: true,
      maskProperFit: false, // chin/exposed nose demo
      faceShieldPresent: true,
      glovesPresent: true,
      gownPresent: true,
      confidence: 0.88,
    },
    {
      id: 'sim-103',
      name: 'Visitor C',
      x: 0.78,
      y: 0.6,
      vx: -0.012,
      vy: -0.003,
      scale: 0.92,
      coatColor: '#3b4a5e',
      skinColor: '#9f6b49',
      maskPresent: true,
      maskProperFit: true,
      faceShieldPresent: true,
      glovesPresent: true,
      gownPresent: true,
      confidence: 0.91,
    },
  ];
}

export function stepActors(actors: SimActor[], dtSeconds: number): SimActor[] {
  return actors.map((actor) => {
    let nx = actor.x + actor.vx * dtSeconds;
    let ny = actor.y + actor.vy * dtSeconds;
    let vx = actor.vx;
    let vy = actor.vy;

    if (nx < 0.14 || nx > 0.86) {
      vx = -vx;
      nx = Math.max(0.14, Math.min(0.86, nx));
    }
    if (ny < 0.44 || ny > 0.74) {
      vy = -vy;
      ny = Math.max(0.44, Math.min(0.74, ny));
    }
    return { ...actor, x: nx, y: ny, vx, vy };
  });
}

export function injectScenario(actors: SimActor[], preset: ScenarioPreset): SimActor[] {
  if (preset === 'all_compliant') {
    return actors.map((a) => ({
      ...a,
      maskPresent: true,
      maskProperFit: true,
      faceShieldPresent: true,
      glovesPresent: true,
      gownPresent: true,
    }));
  }

  if (preset === 'crowd_surge') {
    const base = actors.slice(0, 3);
    const id1 = `sim-${actorSeq++}00`;
    const id2 = `sim-${actorSeq++}00`;
    return [
      { ...base[0], x: 0.36, y: 0.56 },
      { ...base[1], x: 0.45, y: 0.57, maskPresent: false, maskProperFit: false },
      { ...base[2], x: 0.55, y: 0.58, maskPresent: true, maskProperFit: false },
      {
        id: id1,
        name: 'Visitor D',
        x: 0.64,
        y: 0.55,
        vx: -0.015,
        vy: 0.002,
        scale: 0.95,
        coatColor: '#475569',
        skinColor: '#e2b89b',
        maskPresent: true,
        maskProperFit: true,
        faceShieldPresent: false,
        glovesPresent: false,
        gownPresent: true,
        confidence: 0.87,
      },
      {
        id: id2,
        name: 'Visitor E',
        x: 0.28,
        y: 0.6,
        vx: 0.019,
        vy: -0.002,
        scale: 0.91,
        coatColor: '#2d4059',
        skinColor: '#b07b57',
        maskPresent: true,
        maskProperFit: true,
        faceShieldPresent: true,
        glovesPresent: true,
        gownPresent: true,
        confidence: 0.9,
      },
    ];
  }

  // Pick a new or existing actor for targeted scenario
  const targetId = `sim-inj-${actorSeq++}`;
  const skinPalette = ['#e0b191', '#c48a64', '#9e6847', '#d8a581'];
  const skinColor = skinPalette[actorSeq % skinPalette.length];

  const newActor: SimActor = {
    id: targetId,
    name:
      preset === 'no_mask'
        ? 'Unmasked Entry'
        : preset === 'improper_fit'
          ? 'Exposed Nose Entry'
          : 'Unshielded Entry',
    x: 0.5 + (Math.random() - 0.5) * 0.24,
    y: 0.55 + (Math.random() - 0.5) * 0.08,
    vx: (Math.random() > 0.5 ? 1 : -1) * 0.016,
    vy: (Math.random() - 0.5) * 0.006,
    scale: 1.02,
    coatColor: '#26384d',
    skinColor,
    maskPresent: preset !== 'no_mask',
    maskProperFit: preset === 'missing_shield',
    faceShieldPresent: preset !== 'missing_shield',
    glovesPresent: preset !== 'missing_shield',
    gownPresent: true,
    confidence: 0.92,
  };

  const kept = actors.length >= 4 ? actors.slice(1) : actors;
  return [...kept, newActor];
}

export function actorsToAssessments(actors: SimActor[]): PersonPpeAssessment[] {
  const assessments: PersonPpeAssessment[] = actors.map((actor) => {
    const bw = 0.125 * actor.scale;
    const bh = 0.42 * actor.scale;
    return {
      trackId: actor.id,
      bbox: {
        x: actor.x - bw / 2,
        y: actor.y - bh * 0.62,
        width: bw,
        height: bh,
      },
      confidence: actor.confidence,
      maskPresent: actor.maskPresent,
      maskProperFit: actor.maskProperFit,
      faceShieldPresent: actor.faceShieldPresent,
      glovesPresent: actor.glovesPresent,
      gownPresent: actor.gownPresent,
      proximityViolation: false,
      label: actor.name,
      debug: {
        mouthSkinRatio: actor.maskPresent ? 0.06 : 0.78,
        noseSkinRatio: actor.maskPresent && actor.maskProperFit ? 0.09 : 0.72,
        cheekSkinBaseline: 0.81,
        lowerFaceUniformity: actor.maskPresent ? 0.92 : 0.34,
        heuristicScore: actor.confidence,
        method: 'simulation_truth',
      },
    };
  });

  // Pairwise social-distancing check in normalized concourse space
  for (let i = 0; i < actors.length; i += 1) {
    for (let j = i + 1; j < actors.length; j += 1) {
      const dist = Math.hypot(actors[i].x - actors[j].x, (actors[i].y - actors[j].y) * 1.4);
      if (dist < 0.15) {
        assessments[i].proximityViolation = true;
        assessments[j].proximityViolation = true;
      }
    }
  }

  return assessments;
}

export function renderSimulationScene(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  actors: SimActor[],
  zoneId: ZoneId,
  pathogenProfile: PathogenRiskProfile,
  showOverlay: boolean,
  showDebug: boolean,
  timeSec: number,
): PersonPpeAssessment[] {
  // Architectural public-concourse backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, height);
  bg.addColorStop(0, '#0f1722');
  bg.addColorStop(0.46, '#142030');
  bg.addColorStop(1, '#0c131d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Overhead light panels / hallway archways
  ctx.fillStyle = 'rgba(148, 163, 184, 0.06)';
  ctx.fillRect(width * 0.08, 0, width * 0.84, height * 0.38);

  // Glass portal doorway frame
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.18)';
  ctx.lineWidth = 2;
  ctx.strokeRect(width * 0.16, height * 0.09, width * 0.68, height * 0.34);

  // Subtle floor horizon & perspective grid
  const horizonY = height * 0.43;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 10; i += 1) {
    const px = (width / 10) * i;
    ctx.beginPath();
    ctx.moveTo(width * 0.5 + (px - width * 0.5) * 0.38, horizonY);
    ctx.lineTo(px, height);
    ctx.stroke();
  }
  for (let j = 1; j <= 5; j += 1) {
    const t = j / 5;
    const gy = horizonY + t * t * (height - horizonY);
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(width, gy);
    ctx.stroke();
  }

  // Animated subtle scan beam across concourse
  const scanX = ((Math.sin(timeSec * 0.7) + 1) * 0.5) * width;
  const beam = ctx.createLinearGradient(scanX - 30, 0, scanX + 30, 0);
  beam.addColorStop(0, 'rgba(56, 189, 248, 0)');
  beam.addColorStop(0.5, 'rgba(56, 189, 248, 0.09)');
  beam.addColorStop(1, 'rgba(56, 189, 248, 0)');
  ctx.fillStyle = beam;
  ctx.fillRect(scanX - 30, 0, 60, height);

  // Draw proximity warning links first (under actors)
  const assessments = actorsToAssessments(actors);
  for (let i = 0; i < actors.length; i += 1) {
    for (let j = i + 1; j < actors.length; j += 1) {
      const dist = Math.hypot(actors[i].x - actors[j].x, (actors[i].y - actors[j].y) * 1.4);
      if (dist < 0.15) {
        const ax = actors[i].x * width;
        const ay = (actors[i].y + 0.12) * height;
        const bx = actors[j].x * width;
        const by = (actors[j].y + 0.12) * height;
        ctx.save();
        ctx.setLineDash([6, 5]);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  // Sort back-to-front by Y coordinate
  const ordered = actors
    .map((actor, index) => ({ actor, assessment: assessments[index] }))
    .sort((a, b) => a.actor.y - b.actor.y);

  for (const { actor, assessment } of ordered) {
    const cx = actor.x * width;
    const cy = actor.y * height;
    const s = actor.scale * (height / 500);
    const bob = Math.sin(timeSec * 3.5 + actor.x * 10) * 2.5;

    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 102 * s, 32 * s, 9 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Torso / Coat (or clinical gown tint)
    ctx.fillStyle = actor.gownPresent && zoneId === 'clinical_lab' ? '#0f4c5c' : actor.coatColor;
    ctx.beginPath();
    ctx.roundRect(cx - 28 * s, cy - 22 * s + bob, 56 * s, 86 * s, 14 * s);
    ctx.fill();

    // Legs
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(cx - 19 * s, cy + 60 * s + bob, 14 * s, 42 * s);
    ctx.fillRect(cx + 5 * s, cy + 60 * s + bob, 14 * s, 42 * s);

    // Hands / gloves
    ctx.fillStyle = actor.glovesPresent ? '#38bdf8' : actor.skinColor;
    ctx.beginPath();
    ctx.arc(cx - 30 * s, cy + 52 * s + bob, 7 * s, 0, Math.PI * 2);
    ctx.arc(cx + 30 * s, cy + 52 * s + bob, 7 * s, 0, Math.PI * 2);
    ctx.fill();

    // Head
    ctx.fillStyle = actor.skinColor;
    ctx.beginPath();
    ctx.ellipse(cx, cy - 48 * s + bob, 21 * s, 26 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hair cap
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 63 * s + bob, 21 * s, 11 * s, 0, Math.PI, Math.PI * 2);
    ctx.fill();

    // Eyes
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(cx - 7 * s, cy - 52 * s + bob, 2.3 * s, 0, Math.PI * 2);
    ctx.arc(cx + 7 * s, cy - 52 * s + bob, 2.3 * s, 0, Math.PI * 2);
    ctx.fill();

    // Mask rendering (honest visual correspondence to actor state)
    if (actor.maskPresent) {
      const maskY = actor.maskProperFit ? cy - 44 * s + bob : cy - 35 * s + bob;
      const maskH = actor.maskProperFit ? 22 * s : 12 * s;
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = actor.maskProperFit ? '#0284c7' : '#f59e0b';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - 17 * s, maskY, 34 * s, maskH, 6 * s);
      ctx.fill();
      ctx.stroke();
    } else {
      // Mouth hint when unmasked
      ctx.strokeStyle = '#7c2d12';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy - 33 * s + bob, 6 * s, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    }

    // Face shield visor overlay
    if (actor.faceShieldPresent && (zoneId === 'hospital_triage' || zoneId === 'clinical_lab')) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(cx - 24 * s, cy - 66 * s + bob, 48 * s, 44 * s, 8 * s);
      ctx.fill();
      ctx.stroke();
    }

    if (showOverlay) {
      const evalResult = evaluatePpeCompliance(assessment, zoneId, pathogenProfile, actor.confidence);
      const bx = assessment.bbox.x * width;
      const by = assessment.bbox.y * height;
      const bw = assessment.bbox.width * width;
      const bh = assessment.bbox.height * height;

      const color = evalResult.compliant
        ? '#10b981'
        : evalResult.severity === 'critical' || evalResult.severity === 'high'
          ? '#ef4444'
          : '#f59e0b';

      // Corner bracket reticle
      const corner = Math.min(18, bw * 0.22);
      ctx.strokeStyle = color;
      ctx.lineWidth = evalResult.compliant ? 2 : 2.5;
      ctx.strokeRect(bx, by, bw, bh);

      // Highlight corners
      ctx.lineWidth = 3.5;
      const corners: Array<[number, number, number, number]> = [
        [bx, by, corner, corner],
        [bx + bw, by, -corner, corner],
        [bx, by + bh, corner, -corner],
        [bx + bw, by + bh, -corner, -corner],
      ];
      for (const [x, y, dx, dy] of corners) {
        ctx.beginPath();
        ctx.moveTo(x + dx, y);
        ctx.lineTo(x, y);
        ctx.lineTo(x, y + dy);
        ctx.stroke();
      }

      // Label tag
      const tagText = evalResult.compliant
        ? `OK · ${actor.id}`
        : `${evalResult.severity.toUpperCase()} · ${evalResult.headline}`;
      ctx.font = '600 11px "JetBrains Mono", monospace';
      const tw = ctx.measureText(tagText).width + 12;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(bx, Math.max(4, by - 22), tw, 18, 4);
      ctx.fill();
      ctx.fillStyle = '#0b1117';
      ctx.fillText(tagText, bx + 6, Math.max(17, by - 9));

      if (showDebug && assessment.debug) {
        ctx.font = '500 10px "JetBrains Mono", monospace';
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        ctx.fillRect(bx, by + bh + 4, 152, 34);
        ctx.fillStyle = '#cbd5e1';
        ctx.fillText(`mouthSkin: ${assessment.debug.mouthSkinRatio}`, bx + 6, by + bh + 17);
        ctx.fillText(`noseSkin:  ${assessment.debug.noseSkinRatio}`, bx + 6, by + bh + 31);
      }
    }
  }

  return assessments;
}
