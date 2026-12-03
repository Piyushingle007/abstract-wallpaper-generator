import type { CanvasLike2D, RenderDimensions, WallpaperConfig, WallpaperGenerator } from '../types/wallpaper.ts';
import { clamp, mixHex, rgba, samplePalette, shiftTone } from '../utils/color.ts';
import {
  buildRoundedRectPoints,
  paintBackground,
  transformPoint,
  transformPoints,
  type Point2D,
} from '../utils/geometry.ts';
import { createPRNG } from '../utils/prng.ts';

function tracePolygon(ctx: CanvasLike2D, pts: readonly Point2D[]): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

/**
 * Paints a multi-step soft directional drop shadow behind a capsule polygon
 * without ctx.shadowBlur (works identically across Chrome, Safari, and Obscura).
 */
function paintCapsuleShadow(
  ctx: CanvasLike2D,
  centerX: number,
  centerY: number,
  capW: number,
  capH: number,
  cornerRadius: number,
  shiftX: number,
  shiftY: number,
  spreadPx: number,
  strength: number,
  shadowHex: string,
  canvasCx: number,
  canvasCy: number,
  rotDeg: number,
  arcSegs: number,
): void {
  if (strength <= 0.01 || spreadPx <= 0.5) return;

  const steps = 9;
  for (let s = steps; s >= 1; s--) {
    const frac = s / steps;
    const grow = spreadPx * frac * 0.42;
    const ox = shiftX * (0.28 + 0.72 * frac);
    const oy = shiftY * (0.28 + 0.72 * frac);
    const alpha = strength * 0.145 * Math.pow(1 - frac * 0.82, 1.45);
    const localPts = buildRoundedRectPoints(
      centerX + ox,
      centerY + oy,
      capW + grow,
      capH + grow * 0.85,
      cornerRadius + grow * 0.5,
      arcSegs,
    );
    const worldPts = transformPoints(localPts, canvasCx, canvasCy, rotDeg);
    tracePolygon(ctx, worldPts);
    ctx.fillStyle = rgba(shadowHex, clamp(alpha, 0, 0.35));
    ctx.fill();
  }
}

export const stackedCapsulesGenerator: WallpaperGenerator = {
  id: 'stacked-capsules',
  name: 'Stacked Capsules',
  tagline: 'Overlapping rounded pills with layered shadows or flat fills',
  defaultSceneId: 'ref-mono-capsules',
  capabilities: {
    supportsRibbonControls: false,
    supportsCapsuleControls: true,
    supportsWaveControls: true,
    supportsBandThickness: true,
  },
  render(ctx: CanvasLike2D, config: WallpaperConfig, dims: RenderDimensions): void {
    const { width, height } = dims;
    paintBackground(ctx, config.background, width, height);

    const count = clamp(Math.round(config.layerCount), 2, 18);
    const capCfg = config.capsule;
    const scaleNorm = clamp(capCfg.scale / 100, 0.3, 1.35);
    const overlapNorm = clamp(capCfg.overlap / 100, -0.3, 0.8);
    const roundNorm = clamp(capCfg.cornerRadius / 100, 0, 1);
    const shadowStrength = clamp(capCfg.shadowStrength / 100, 0, 1);
    const aspectBoost = clamp(config.bandThickness, 0.25, 2.4);
    const arcSegs = dims.quality === 'draft' ? 8 : 20;

    // Anchor center with horizonPosition and universal offset controls
    const cx = width * (0.5 + clamp(config.offsetX, -40, 40) / 100);
    const cy = height * (clamp(config.horizonPosition, 0.12, 0.88) + clamp(config.offsetY, -40, 40) / 100);

    const minDim = Math.min(width, height);
    const isVerticalStack = capCfg.direction === 'vertical';
    const isDiagonal = capCfg.direction === 'diagonal';
    const isFan = capCfg.direction === 'fan';

    // Base capsule proportions matching the uploaded 16:9 reference artworks, adapting cleanly to portrait phones
    let capW = minDim * 0.22 * scaleNorm;
    let capH = capW * (2.35 * (0.55 + 0.45 * aspectBoost));

    if (isVerticalStack) {
      // Wide sleek pills stacked vertically (great for phone lockscreens)
      capW = minDim * 0.48 * scaleNorm;
      capH = capW * (0.46 * (0.6 + 0.4 * aspectBoost));
    }

    const stepFrac = 1 - overlapNorm;
    let stepX = isVerticalStack ? 0 : capW * stepFrac;
    let stepY = isVerticalStack ? capH * stepFrac : isDiagonal ? capH * stepFrac * 0.28 : 0;

    // Auto-fit into canvas margins so horizontal stacks never overflow narrow portrait viewports
    const totalSpanX = capW + Math.abs(stepX) * (count - 1);
    const totalSpanY = capH + Math.abs(stepY) * (count - 1);
    const maxW = width * 0.84 * scaleNorm;
    const maxH = height * 0.84 * scaleNorm;
    const fitRatio = Math.min(1, maxW / Math.max(1, totalSpanX), maxH / Math.max(1, totalSpanY));

    capW *= fitRatio;
    capH *= fitRatio;
    stepX *= fitRatio;
    stepY *= fitRatio;

    const cornerRadius = Math.min(capW, capH) * 0.5 * roundNorm;
    const prng = createPRNG(config.seed);
    const organicAmp = (config.waveAmplitude / 100) * minDim * 0.085;
    const organicFreq = config.frequency;
    const phase = prng.range(0, Math.PI * 2);

    interface CapsuleItem {
      index: number;
      x: number;
      y: number;
      rotDeg: number;
      color: string;
    }

    const items: CapsuleItem[] = [];
    for (let i = 0; i < count; i++) {
      const centeredIdx = i - (count - 1) * 0.5;
      const t = count === 1 ? 0.5 : i / (count - 1);
      const color = samplePalette(config.palette, t);

      let lx = centeredIdx * stepX;
      let ly = centeredIdx * stepY;
      let localRot = config.rotation;

      if (isFan) {
        const fanAngle = centeredIdx * (5.5 + overlapNorm * 4);
        const rad = (fanAngle * Math.PI) / 180;
        const radius = capH * 0.42;
        lx = Math.sin(rad) * radius + centeredIdx * stepX * 0.42;
        ly = (1 - Math.cos(rad)) * radius * 0.45;
        localRot += fanAngle;
      }

      if (organicAmp > 0.2) {
        const wave = Math.sin(t * Math.PI * organicFreq * 1.4 + phase) * organicAmp;
        const jitter = prng.range(-0.18, 0.18) * organicAmp;
        if (isVerticalStack) {
          lx += wave + jitter;
        } else {
          ly += wave + jitter;
        }
      }

      items.push({ index: i, x: lx, y: ly, rotDeg: localRot, color });
    }

    // Painter's order: draw back items first so front items overlap cleanly
    const drawIndices: number[] = [];
    if (capCfg.reverseOrder) {
      for (let i = 0; i < count; i++) drawIndices.push(i);
    } else {
      for (let i = count - 1; i >= 0; i--) drawIndices.push(i);
    }

    const spreadPx = Math.min(capW, capH) * (0.28 + 0.34 * shadowStrength);
    const dirSign = capCfg.reverseOrder ? -1 : 1;
    const shadowShiftX = isVerticalStack ? 0 : Math.min(capW, capH) * 0.18 * dirSign * shadowStrength;
    const shadowShiftY = isVerticalStack
      ? Math.min(capW, capH) * 0.18 * dirSign * shadowStrength
      : isDiagonal
        ? Math.min(capW, capH) * 0.08 * dirSign * shadowStrength
        : 0;

    for (let pos = 0; pos < drawIndices.length; pos++) {
      const idx = drawIndices[pos];
      const item = items[idx];

      // Cast soft directional shadow onto the capsule directly behind it
      if (shadowStrength > 0.01 && pos > 0) {
        const behindColor = items[drawIndices[pos - 1]].color;
        const shadowHex = shiftTone(behindColor, -0.58, 0.55);
        paintCapsuleShadow(
          ctx,
          item.x,
          item.y,
          capW,
          capH,
          cornerRadius,
          shadowShiftX,
          shadowShiftY,
          spreadPx,
          shadowStrength,
          shadowHex,
          cx,
          cy,
          item.rotDeg,
          arcSegs,
        );
      }

      const localPts = buildRoundedRectPoints(item.x, item.y, capW, capH, cornerRadius, arcSegs);
      const worldPts = transformPoints(localPts, cx, cy, item.rotDeg);
      tracePolygon(ctx, worldPts);

      if (capCfg.fillMode === 'sheen') {
        const g0 = transformPoint(item.x - capW * 0.35, item.y - capH * 0.45, cx, cy, item.rotDeg);
        const g1 = transformPoint(item.x + capW * 0.4, item.y + capH * 0.48, cx, cy, item.rotDeg);
        const grad = ctx.createLinearGradient(g0.x, g0.y, g1.x, g1.y);
        grad.addColorStop(0, shiftTone(item.color, 0.08, 1.02));
        grad.addColorStop(0.5, item.color);
        grad.addColorStop(1, shiftTone(item.color, -0.14, 0.96));
        ctx.fillStyle = grad;
        ctx.fill();
      } else if (capCfg.fillMode === 'outline') {
        ctx.fillStyle = rgba(item.color, 0.24);
        ctx.fill();
        ctx.strokeStyle = mixHex(item.color, '#F4F7FA', 0.2);
        ctx.lineWidth = Math.max(1.5, minDim * 0.004);
        ctx.stroke();
      } else {
        ctx.fillStyle = item.color;
        ctx.fill();
      }
    }
  },
};
