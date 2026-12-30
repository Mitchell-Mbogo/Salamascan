import type { SeverityLevel } from '@shared/types';

let audioCtx: AudioContext | null = null;

function getContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {
      // Autoplay blocked until user interaction
    });
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  gainPeak: number,
  type: OscillatorType = 'sine',
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
  gain.gain.exponentialRampToValueAtTime(gainPeak, ctx.currentTime + startOffset + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(ctx.currentTime + startOffset);
  osc.stop(ctx.currentTime + startOffset + duration + 0.02);
}

/** Synthesizes short non-fatiguing alert chimes using Web Audio API. */
export function playAlertChime(severity: SeverityLevel): void {
  const ctx = getContext();
  if (!ctx) return;

  if (severity === 'critical' || severity === 'high') {
    playTone(ctx, 740, 0, 0.14, 0.11, 'triangle');
    playTone(ctx, 587, 0.16, 0.16, 0.1, 'triangle');
    playTone(ctx, 740, 0.34, 0.22, 0.12, 'triangle');
  } else {
    playTone(ctx, 523.25, 0, 0.16, 0.07, 'sine');
    playTone(ctx, 659.25, 0.17, 0.2, 0.06, 'sine');
  }
}
