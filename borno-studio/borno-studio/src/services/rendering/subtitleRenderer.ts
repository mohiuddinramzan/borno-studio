import type { SubtitleItem, SubtitleStyle, SubtitleTrack, WordStyleOverride } from '@/types';
import { evaluateSubtitleAnimation } from '@/features/animation/animationEngine';
import { containsBengaliScript, splitBengaliGraphemes } from '@/utils/validation';

function hexToRgba(hex: string, alpha: number): string {
  if (!hex) return `rgba(0,0,0,${alpha})`;
  if (hex.startsWith('rgba') || hex.startsWith('rgb')) return hex;
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
) {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function buildFontString(style: SubtitleStyle, fontSizePx: number, override?: WordStyleOverride): string {
  const italic = override?.italic ?? style.italic ? 'italic ' : '';
  const weight = override?.bold ? Math.max(800, style.fontWeight) : style.fontWeight;
  const primaryFamily = override?.fontFamily || style.fontFamily;
  const family = `"${primaryFamily}", "Noto Sans Bengali", "Hind Siliguri", sans-serif`;
  return `${italic}${weight} ${fontSizePx}px ${family}`;
}

/**
 * Safely computes Canvas2D letterSpacing.
 * IMPORTANT: Non-zero letterSpacing breaks Bengali HarfBuzz/CoreText conjuncts (যুক্তাক্ষর/কার/ফলা)
 * on Canvas2D, so Bengali text is always rendered with 0px letterSpacing.
 */
export function resolveSafeLetterSpacing(text: string, requestedPx: number, scaleFactor: number): number {
  if (!requestedPx || Math.abs(requestedPx) < 0.1) return 0;
  if (containsBengaliScript(text)) return 0;
  return requestedPx * scaleFactor;
}

interface TokenWord {
  text: string;
  wordIndex: number;
  override?: WordStyleOverride;
}

export function renderSubtitlesOnCanvas(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  subtitles: SubtitleItem[],
  tracks: SubtitleTrack[],
  currentTime: number
): void {
  if (canvasWidth <= 0 || canvasHeight <= 0) return;

  const trackOrderMap = new Map<string, number>();
  const visibleTrackIds = new Set<string>();
  for (const tr of tracks) {
    trackOrderMap.set(tr.id, tr.order);
    if (tr.visible) visibleTrackIds.add(tr.id);
  }

  const active = subtitles
    .filter(
      (sub) =>
        visibleTrackIds.has(sub.trackId) &&
        currentTime >= sub.startTime &&
        currentTime <= sub.endTime &&
        sub.text.trim().length > 0
    )
    .sort((a, b) => {
      const orderDiff = (trackOrderMap.get(a.trackId) ?? 0) - (trackOrderMap.get(b.trackId) ?? 0);
      if (orderDiff !== 0) return orderDiff;
      return a.startTime - b.startTime;
    });

  const scaleFactor = canvasHeight / 1080;

  for (const sub of active) {
    renderSingleSubtitle(ctx, canvasWidth, canvasHeight, scaleFactor, sub, currentTime);
  }
}

function renderSingleSubtitle(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  scaleFactor: number,
  sub: SubtitleItem,
  currentTime: number
): void {
  const { style, animation } = sub;
  const anim = evaluateSubtitleAnimation(animation, sub.startTime, sub.endTime, currentTime);
  if (anim.opacity <= 0.005) return;

  let displayText = sub.text;
  let showTypewriterCursor = false;
  if (anim.visibleGraphemeRatio < 1) {
    const graphemes = splitBengaliGraphemes(sub.text);
    const count = Math.ceil(graphemes.length * anim.visibleGraphemeRatio);
    if (count <= 0) return;
    displayText = graphemes.slice(0, count).join('');
    showTypewriterCursor = animation.inType === 'typewriter' && count < graphemes.length;
  }

  const safeLetterSpacingPx = resolveSafeLetterSpacing(displayText, style.letterSpacing, scaleFactor);
  const rawLines = displayText.split('\n');
  const wordStyleMap = new Map<number, WordStyleOverride>();
  for (const ws of sub.wordStyles) {
    wordStyleMap.set(ws.wordIndex, ws);
  }

  const baseFontSize = Math.max(12, style.fontSize * scaleFactor);
  const lineHeightPx = baseFontSize * (style.lineHeight || 1.35);
  const maxTextWidth = canvasWidth * 0.88;

  const wrappedLines: TokenWord[][] = [];
  let globalWordIndex = 0;

  const totalWordsCount = sub.text.trim().split(/\s+/).filter(Boolean).length;
  const maxVisibleWords =
    anim.visibleWordRatio < 1
      ? Math.ceil(totalWordsCount * anim.visibleWordRatio)
      : Number.MAX_SAFE_INTEGER;

  for (const rawLine of rawLines) {
    const words = rawLine.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      wrappedLines.push([]);
      continue;
    }

    let currentLine: TokenWord[] = [];
    let currentLineWidth = 0;

    for (const w of words) {
      const wIdx = globalWordIndex++;
      if (wIdx >= maxVisibleWords) break;

      const override = wordStyleMap.get(wIdx);
      const wordFontSize = baseFontSize * (override?.fontSizeScale ?? 1);
      ctx.font = buildFontString(style, wordFontSize, override);
      const spaceWidth = currentLine.length > 0 ? ctx.measureText(' ').width : 0;
      const wordWidth = ctx.measureText(w).width + safeLetterSpacingPx * 0.5;

      if (currentLine.length > 0 && currentLineWidth + spaceWidth + wordWidth > maxTextWidth) {
        wrappedLines.push(currentLine);
        currentLine = [{ text: w, wordIndex: wIdx, override }];
        currentLineWidth = wordWidth;
      } else {
        currentLine.push({ text: w, wordIndex: wIdx, override });
        currentLineWidth += spaceWidth + wordWidth;
      }
    }

    if (currentLine.length > 0) {
      wrappedLines.push(currentLine);
    }
  }

  if (wrappedLines.length === 0) return;

  const measuredLines = wrappedLines.map((tokens) => {
    let totalW = 0;
    const tokenMetrics = tokens.map((tok, i) => {
      const fSize = baseFontSize * (tok.override?.fontSizeScale ?? 1);
      ctx.font = buildFontString(style, fSize, tok.override);
      const w = ctx.measureText(tok.text).width;
      const sp = i < tokens.length - 1 ? ctx.measureText(' ').width : 0;
      totalW += w + sp;
      return { tok, fSize, width: w, spaceWidth: sp };
    });
    return { tokenMetrics, width: totalW };
  });

  const blockWidth = Math.max(...measuredLines.map((l) => l.width), 10);
  const blockHeight = measuredLines.length * lineHeightPx;

  const anchorX = (style.positionX / 100) * canvasWidth + anim.offsetX * scaleFactor;
  let anchorYPercent = style.positionY;
  if (style.positionPreset === 'top') anchorYPercent = 14;
  else if (style.positionPreset === 'center') anchorYPercent = 50;
  else if (style.positionPreset === 'bottom') anchorYPercent = 85;
  const anchorY = (anchorYPercent / 100) * canvasHeight + anim.offsetY * scaleFactor;

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, style.textOpacity * anim.opacity));
  ctx.translate(anchorX, anchorY);
  const totalRot = ((style.rotation || 0) + anim.rotationDelta) * (Math.PI / 180);
  if (totalRot !== 0) ctx.rotate(totalRot);

  // Subtle vertical pulse on letter-by-letter reveal without splitting Bengali ligatures
  const staggerScale = anim.letterStaggerActive && anim.visibleGraphemeRatio < 1 ? 1.03 : 1;
  if (anim.scaleX !== 1 || anim.scaleY !== 1 || staggerScale !== 1) {
    ctx.scale(anim.scaleX * staggerScale, anim.scaleY * staggerScale);
  }

  if ('letterSpacing' in ctx) {
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing =
      `${safeLetterSpacingPx}px`;
  }

  const padX = (style.paddingX || 0) * scaleFactor;
  const padY = (style.paddingY || 0) * scaleFactor;
  const boxX = -blockWidth / 2 - padX;
  const boxY = -blockHeight / 2 - padY;
  const boxW = blockWidth + padX * 2;
  const boxH = blockHeight + padY * 2;

  if (style.backgroundEnabled) {
    ctx.save();
    ctx.fillStyle = hexToRgba(style.backgroundColor, style.backgroundOpacity);
    drawRoundedRect(ctx, boxX, boxY, boxW, boxH, (style.borderRadius || 0) * scaleFactor);
    ctx.fill();
    ctx.restore();
  }

  if (anim.highlightSweepProgress >= 0) {
    ctx.save();
    const sweepW = boxW * anim.highlightSweepProgress;
    ctx.fillStyle = hexToRgba(style.gradientStartColor || '#facc15', 0.35);
    drawRoundedRect(
      ctx,
      boxX,
      boxY,
      Math.max(4, sweepW),
      boxH,
      (style.borderRadius || 4) * scaleFactor
    );
    ctx.fill();
    ctx.restore();
  }

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';

  const topY = -blockHeight / 2 + lineHeightPx / 2;

  measuredLines.forEach((line, lineIdx) => {
    const y = topY + lineIdx * lineHeightPx;
    let startX = -line.width / 2;
    if (style.textAlign === 'left') startX = -blockWidth / 2;
    else if (style.textAlign === 'right') startX = blockWidth / 2 - line.width;

    let cursorX = startX;
    const hasWordOverride = line.tokenMetrics.some((m) => m.tok.override !== undefined);

    if (!hasWordOverride && line.tokenMetrics.length > 0) {
      const fullLineText = line.tokenMetrics.map((m) => m.tok.text).join(' ');
      ctx.font = buildFontString(style, baseFontSize);
      drawStyledTextRun(ctx, fullLineText, cursorX, y, line.width, baseFontSize, style, scaleFactor);
      cursorX += line.width;
    } else {
      for (const m of line.tokenMetrics) {
        const { tok, fSize, width, spaceWidth } = m;
        ctx.font = buildFontString(style, fSize, tok.override);

        if (tok.override?.highlightColor) {
          ctx.save();
          ctx.fillStyle = tok.override.highlightColor;
          drawRoundedRect(
            ctx,
            cursorX - 4 * scaleFactor,
            y - fSize * 0.62,
            width + 8 * scaleFactor,
            fSize * 1.24,
            6 * scaleFactor
          );
          ctx.fill();
          ctx.restore();
        }

        drawStyledTextRun(ctx, tok.text, cursorX, y, width, fSize, style, scaleFactor, tok.override);
        cursorX += width + spaceWidth;
      }
    }

    if (showTypewriterCursor && lineIdx === measuredLines.length - 1) {
      ctx.save();
      ctx.fillStyle = style.textColor;
      ctx.fillRect(cursorX + 3 * scaleFactor, y - baseFontSize * 0.45, Math.max(2, 3 * scaleFactor), baseFontSize * 0.9);
      ctx.restore();
    }
  });

  ctx.restore();
}

function drawStyledTextRun(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  width: number,
  fontSize: number,
  style: SubtitleStyle,
  scaleFactor: number,
  override?: WordStyleOverride
) {
  if (style.glowEnabled) {
    ctx.save();
    ctx.shadowColor = style.glowColor;
    ctx.shadowBlur = Math.max(4, style.glowBlur * scaleFactor);
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.fillStyle = override?.color || style.textColor;
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  ctx.save();
  if (style.shadowEnabled) {
    ctx.shadowColor = style.shadowColor;
    ctx.shadowBlur = Math.max(0, style.shadowBlur * scaleFactor);
    ctx.shadowOffsetX = style.shadowOffsetX * scaleFactor;
    ctx.shadowOffsetY = style.shadowOffsetY * scaleFactor;
  }

  if (style.outlineEnabled && style.outlineWidth > 0) {
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = Math.max(1, style.outlineWidth * 2 * scaleFactor);
    ctx.strokeStyle = style.outlineColor;
    ctx.strokeText(text, x, y);
  }

  if (override?.color) {
    ctx.fillStyle = override.color;
  } else if (style.gradientEnabled) {
    let grad: CanvasGradient;
    if (style.gradientDirection === 'vertical') {
      grad = ctx.createLinearGradient(x, y - fontSize / 2, x, y + fontSize / 2);
    } else if (style.gradientDirection === 'diagonal') {
      grad = ctx.createLinearGradient(x, y - fontSize / 2, x + width, y + fontSize / 2);
    } else {
      grad = ctx.createLinearGradient(x, y, x + Math.max(1, width), y);
    }
    grad.addColorStop(0, style.gradientStartColor);
    grad.addColorStop(1, style.gradientEndColor);
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = style.textColor;
  }

  ctx.fillText(text, x, y);

  if (override?.underline ?? style.underline) {
    ctx.shadowBlur = 0;
    ctx.fillRect(x, y + fontSize * 0.45, width, Math.max(1.5, fontSize * 0.06));
  }

  ctx.restore();
}
