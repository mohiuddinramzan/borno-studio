import type { AnimationConfig, AnimationType } from '@/types';

export interface AnimationFrameState {
  opacity: number; // 0..1
  scaleX: number;
  scaleY: number;
  offsetX: number; // px (at 1080p scale)
  offsetY: number; // px (at 1080p scale)
  rotationDelta: number; // degrees
  visibleGraphemeRatio: number; // 0..1 for typewriter / letter-by-letter
  visibleWordRatio: number; // 0..1 for word-by-word
  highlightSweepProgress: number; // -1 if inactive, 0..1 if active
  letterStaggerActive: boolean;
  inProgress: number; // 0..1
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function easeOutBounce(t: number): number {
  const n1 = 7.5625;
  const d1 = 2.75;
  if (t < 1 / d1) return n1 * t * t;
  if (t < 2 / d1) {
    const x = t - 1.5 / d1;
    return n1 * x * x + 0.75;
  }
  if (t < 2.5 / d1) {
    const x = t - 2.25 / d1;
    return n1 * x * x + 0.9375;
  }
  const x = t - 2.625 / d1;
  return n1 * x * x + 0.984375;
}

export const ANIMATION_LABELS: Record<AnimationType, { bn: string; en: string }> = {
  none: { bn: 'কোনোটি নয়', en: 'None' },
  'fade-in': { bn: 'ফেড ইন', en: 'Fade In' },
  'fade-out': { bn: 'ফেড আউট', en: 'Fade Out' },
  'pop-up': { bn: 'পপ আপ', en: 'Pop Up' },
  bounce: { bn: 'বাউন্স', en: 'Bounce' },
  'slide-up': { bn: 'স্লাইড আপ', en: 'Slide Up' },
  'slide-down': { bn: 'স্লাইড ডাউন', en: 'Slide Down' },
  'zoom-in': { bn: 'জুম ইন', en: 'Zoom In' },
  typewriter: { bn: 'টাইপরাইটার', en: 'Typewriter' },
  'word-by-word': { bn: 'শব্দে শব্দে', en: 'Word by Word' },
  'letter-by-letter': { bn: 'বর্ণে বর্ণে', en: 'Letter by Letter' },
  'highlight-sweep': { bn: 'হাইলাইট সুইপ', en: 'Highlight Sweep' },
  shake: { bn: 'শেক', en: 'Shake' },
};

/**
 * Computes exact deterministic animation transforms for a subtitle at `currentTime`.
 * Used identically by BOTH the real-time Canvas preview AND the MP4 export compositor.
 */
export function evaluateSubtitleAnimation(
  animation: AnimationConfig,
  startTime: number,
  endTime: number,
  currentTime: number
): AnimationFrameState {
  const totalDuration = Math.max(0.05, endTime - startTime);
  const elapsed = currentTime - startTime - Math.max(0, animation.delay || 0);
  const remaining = endTime - currentTime;
  const animDur = Math.max(0.05, Math.min(animation.duration || 0.35, totalDuration * 0.85));
  const intensity = Math.max(0.1, Math.min(2.0, animation.intensity ?? 1));

  const state: AnimationFrameState = {
    opacity: 1,
    scaleX: 1,
    scaleY: 1,
    offsetX: 0,
    offsetY: 0,
    rotationDelta: 0,
    visibleGraphemeRatio: 1,
    visibleWordRatio: 1,
    highlightSweepProgress: -1,
    letterStaggerActive: false,
    inProgress: 1,
  };

  if (elapsed < 0) {
    state.opacity = 0;
    state.visibleGraphemeRatio = 0;
    state.visibleWordRatio = 0;
    return state;
  }

  // Entry animation
  const pIn = clamp01(elapsed / animDur);
  state.inProgress = pIn;

  switch (animation.inType) {
    case 'fade-in':
      state.opacity *= easeOutCubic(pIn);
      break;
    case 'pop-up': {
      const s = 0.45 + 0.55 * easeOutBack(pIn);
      state.scaleX *= s;
      state.scaleY *= s;
      state.opacity *= clamp01(pIn * 2.5);
      break;
    }
    case 'bounce': {
      const b = easeOutBounce(pIn);
      state.offsetY -= (1 - b) * 65 * intensity;
      state.scaleX *= 0.8 + 0.2 * b;
      state.scaleY *= 0.8 + 0.2 * b;
      state.opacity *= clamp01(pIn * 3);
      break;
    }
    case 'slide-up': {
      const e = easeOutCubic(pIn);
      state.offsetY += (1 - e) * 60 * intensity;
      state.opacity *= e;
      break;
    }
    case 'slide-down': {
      const e = easeOutCubic(pIn);
      state.offsetY -= (1 - e) * 60 * intensity;
      state.opacity *= e;
      break;
    }
    case 'zoom-in': {
      const e = easeOutCubic(pIn);
      const scale = 0.25 + 0.75 * e;
      state.scaleX *= scale;
      state.scaleY *= scale;
      state.opacity *= e;
      break;
    }
    case 'typewriter': {
      // Reveal across the active clip duration (up to 75% of clip)
      const revealDur = Math.max(animDur, totalDuration * 0.65);
      state.visibleGraphemeRatio = clamp01(elapsed / revealDur);
      break;
    }
    case 'word-by-word': {
      const revealDur = Math.max(animDur, totalDuration * 0.72);
      state.visibleWordRatio = clamp01(elapsed / revealDur);
      break;
    }
    case 'letter-by-letter': {
      const revealDur = Math.max(animDur, totalDuration * 0.65);
      state.visibleGraphemeRatio = clamp01(elapsed / revealDur);
      state.letterStaggerActive = true;
      break;
    }
    case 'highlight-sweep': {
      const sweepDur = Math.max(animDur, totalDuration * 0.85);
      state.highlightSweepProgress = clamp01(elapsed / sweepDur);
      state.opacity *= clamp01(pIn * 2);
      break;
    }
    case 'shake': {
      if (pIn < 1) {
        const decay = 1 - pIn;
        state.offsetX += Math.sin(pIn * Math.PI * 8) * 14 * intensity * decay;
        state.rotationDelta += Math.sin(pIn * Math.PI * 6) * 2.5 * intensity * decay;
      }
      break;
    }
    case 'fade-out':
    case 'none':
    default:
      break;
  }

  // Exit animation
  if (animation.outType && animation.outType !== 'none' && remaining < animDur) {
    const pOut = clamp01(remaining / animDur); // 1 -> 0 as clip ends
    switch (animation.outType) {
      case 'fade-out':
      case 'fade-in':
        state.opacity *= easeOutCubic(pOut);
        break;
      case 'slide-down':
        state.offsetY += (1 - easeOutCubic(pOut)) * 55 * intensity;
        state.opacity *= pOut;
        break;
      case 'slide-up':
        state.offsetY -= (1 - easeOutCubic(pOut)) * 55 * intensity;
        state.opacity *= pOut;
        break;
      case 'pop-up':
      case 'zoom-in': {
        const s = 0.5 + 0.5 * easeOutCubic(pOut);
        state.scaleX *= s;
        state.scaleY *= s;
        state.opacity *= pOut;
        break;
      }
      case 'shake': {
        state.offsetX += Math.sin((1 - pOut) * Math.PI * 6) * 10 * intensity;
        state.opacity *= pOut;
        break;
      }
      default:
        state.opacity *= pOut;
        break;
    }
  }

  return state;
}
