import type { CanvasLike2D, RenderDimensions, WallpaperConfig, WallpaperGenerator } from '../types/wallpaper.ts';
import { clamp, mixHex, rgba, samplePalette, shiftTone } from '../utils/color.ts';
import {
  evaluateCatmullRom,
  paintBackground,
  rotatedSpan,
  traceClosedBand,
  transformPoint,
  transformPoints,
  type Point2D,
} from '../utils/geometry.ts';
import { createPRNG, type PRNG } from '../utils/prng.ts';

interface RibbonCurveSample {
  x: number;
  y: number;
  slope: number;
  curvature: number;
}

/**
 * Generates an organic, flowing paper-ribbon contour with optional S-lean curl shear
 * and fold modulation across [-drawW/2, +drawW/2].
 */
function sampleRibbonContour(
  prng: PRNG,
  layerIdx: number,
  layerCount: number,
  baseY: number,
  drawW: number,
  refScale: number,
  config: WallpaperConfig,
  phaseShift = 0,
  ampScale = 1,
): RibbonCurveSample[] {
  const count = 96;
  const freq = config.frequency;
  const amp = (config.waveAmplitude / 100) * refScale * 0.175 * ampScale;
  const foldAmp = (config.ribbon.foldDepth / 100) * refScale * 0.125 * ampScale;
  const curlPush = (config.ribbon.curlSize / 100) * refScale * 0.11;
  const detailFactor = Math.pow(clamp(1 - config.smoothness / 100, 0, 1), 1.35);

  const phase1 = prng.range(0, Math.PI * 2) + layerIdx * 0.64 + phaseShift;
  const phase2 = prng.range(0, Math.PI * 2) - layerIdx * 0.42 + phaseShift * 0.6;
  const phase3 = prng.range(0, Math.PI * 2) + layerIdx * 0.85;
  const freqJitter = prng.range(0.88, 1.14);
  const tiltSlope = prng.range(-0.085, 0.085) * (1 + (layerIdx / Math.max(1, layerCount)) * 0.28);

  const rawPoints: Point2D[] = [];
  for (let i = 0; i <= count; i++) {
    const u = i / count;
    const t = u - 0.5;
    const wAngle = u * Math.PI * 2 * freq * freqJitter;

    // Gentle S-shear shifts crests diagonally so waves lean like curling paper folds
    const xBase = t * drawW;
    const xShear = curlPush * (Math.sin(wAngle * 0.9 + phase2) * 0.62 + Math.cos(wAngle * 1.65 + phase1) * 0.18);
    const x = xBase + xShear;

    const primaryWave = Math.sin(wAngle + phase1);
    const foldWave = Math.cos(wAngle * 1.38 + phase2) * 0.48 * (foldAmp / Math.max(1, amp + foldAmp));
    const secondaryWave =
      Math.sin(wAngle * 2.1 + phase3) * (0.14 + 0.3 * detailFactor) +
      Math.cos(wAngle * 3.15 + phase1 * 0.7) * (0.04 + 0.18 * detailFactor);

    const y =
      baseY +
      t * drawW * tiltSlope +
      amp * primaryWave +
      foldAmp * foldWave +
      (amp + foldAmp * 0.45) * secondaryWave;

    rawPoints.push({ x, y });
  }

  const samples: RibbonCurveSample[] = [];
  for (let i = 0; i <= count; i++) {
    const prev = rawPoints[Math.max(0, i - 1)];
    const curr = rawPoints[i];
    const next = rawPoints[Math.min(count, i + 1)];
    const dx = Math.max(1e-4, next.x - prev.x);
    const dy = next.y - prev.y;
    const slope = dy / dx;

    let curvature = 0;
    if (i > 0 && i < count) {
      const s1 = (curr.y - prev.y) / Math.max(1e-4, curr.x - prev.x);
      const s2 = (next.y - curr.y) / Math.max(1e-4, next.x - curr.x);
      curvature = Math.abs(s2 - s1);
    }

    samples.push({ x: curr.x, y: curr.y, slope, curvature });
  }

  return samples;
}

/** Offsets a polyline along its local normal (+offset moves inward toward +Y, -offset moves outward toward -Y). */
function offsetCurveNormal(worldCurve: readonly Point2D[], offsetPx: number, rotDeg: number): Point2D[] {
  const rad = (rotDeg * Math.PI) / 180;
  const downX = -Math.sin(rad);
  const downY = Math.cos(rad);
  const n = worldCurve.length;
  const out: Point2D[] = new Array(n);

  for (let i = 0; i < n; i++) {
    const pPrev = worldCurve[Math.max(0, i - 3)];
    const pNext = worldCurve[Math.min(n - 1, i + 3)];
    const tx = pNext.x - pPrev.x;
    const ty = pNext.y - pPrev.y;
    const len = Math.hypot(tx, ty) || 1;
    let nx = -ty / len;
    let ny = tx / len;
    if (nx * downX + ny * downY < 0) {
      nx = -nx;
      ny = -ny;
    }
    out[i] = {
      x: worldCurve[i].x + nx * offsetPx,
      y: worldCurve[i].y + ny * offsetPx,
    };
  }
  return out;
}

/**
 * Paints a soft feathered cast shadow above a ribbon edge using nested filled bands
 * (no ctx.stroke artifacts, 100% deterministic across all Canvas2D engines).
 */
function paintCastShadowBands(
  ctx: CanvasLike2D,
  worldCurve: readonly Point2D[],
  spreadPx: number,
  strength: number,
  shadowColor: string,
  rotDeg: number,
): void {
  if (strength <= 0.02 || spreadPx <= 1 || worldCurve.length < 2) return;

  // Nested outward shadow bands rising upward from the ribbon top edge
  const rings = [
    { dist: spreadPx * 1.55, alpha: 0.045 },
    { dist: spreadPx * 1.15, alpha: 0.075 },
    { dist: spreadPx * 0.78, alpha: 0.11 },
    { dist: spreadPx * 0.48, alpha: 0.14 },
    { dist: spreadPx * 0.24, alpha: 0.16 },
  ];

  // Anchor slightly below the edge so there are no gaps between shadow and ribbon body
  const baseInside = offsetCurveNormal(worldCurve, Math.max(2, spreadPx * 0.15), rotDeg);

  for (const ring of rings) {
    const outer = offsetCurveNormal(worldCurve, -ring.dist, rotDeg);
    traceClosedBand(ctx, outer, baseInside);
    ctx.fillStyle = rgba(shadowColor, strength * ring.alpha);
    ctx.fill();
  }
}

/** Paints crisp top-edge highlight strips strictly inside the top contour. */
function paintTopEdgeHighlight(
  ctx: CanvasLike2D,
  worldCurve: readonly Point2D[],
  baseColor: string,
  hlWidth: number,
  hlIntensity: number,
  rotDeg: number,
): void {
  if (hlWidth <= 0.05 || hlIntensity <= 0.01 || worldCurve.length < 2) return;

  const hlColor = mixHex(baseColor, '#FFF8EC', 0.85);
  const hlSoft = mixHex(baseColor, '#FFEAD0', 0.52);
  const first = worldCurve[0];
  const last = worldCurve[worldCurve.length - 1];

  // Subtle inner catchlight glow directly beneath the top edge
  const softBottom = offsetCurveNormal(worldCurve, Math.max(3.6, hlWidth * 3.8), rotDeg);
  traceClosedBand(ctx, worldCurve, softBottom);
  ctx.fillStyle = rgba(hlSoft, hlIntensity * 0.24);
  ctx.fill();

  // Crisp luminous paper-edge highlight (min 1.7px prevents diagonal stair-step gaps on previews)
  const rimBottom = offsetCurveNormal(worldCurve, Math.max(1.7, hlWidth * 1.35), rotDeg);
  traceClosedBand(ctx, worldCurve, rimBottom);
  const hlGrad = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
  hlGrad.addColorStop(0, rgba(hlColor, hlIntensity * 0.72));
  hlGrad.addColorStop(0.32, rgba('#FFFDF8', hlIntensity * 0.96));
  hlGrad.addColorStop(0.68, rgba(hlColor, hlIntensity * 0.84));
  hlGrad.addColorStop(1, rgba(hlSoft, hlIntensity * 0.62));
  ctx.fillStyle = hlGrad;
  ctx.fill();
}

/**
 * Paints smooth darker shaded bend walls inside steep ribbon slopes.
 * Uses vertical-to-transparent taper down from the ribbon top edge so walls blend seamlessly into the body.
 */
function paintBoundedBendWalls(
  ctx: CanvasLike2D,
  samples: readonly RibbonCurveSample[],
  bottomY: number,
  baseColor: string,
  shadowStrength: number,
  foldFactor: number,
  cx: number,
  cy: number,
  rotDeg: number,
  refScale: number,
  subdivs: number,
): void {
  if (shadowStrength <= 0.02 && foldFactor <= 0.02) return;

  const shadeTone = shiftTone(baseColor, -0.34 - 0.18 * shadowStrength, 0.86);
  const weights = samples.map((s) => {
    const lightTilt = s.slope * 0.82;
    const bendMag = clamp(Math.abs(s.slope) * 0.92 + s.curvature * 3.8, 0, 1.4);
    return clamp((lightTilt + bendMag * 0.45) * (0.42 + 0.58 * foldFactor), 0, 1);
  });

  let i = 0;
  while (i < samples.length) {
    if (weights[i] <= 0.14) {
      i++;
      continue;
    }
    const start = Math.max(0, i - 3);
    let end = i;
    let peak = weights[i];
    while (end < samples.length - 1 && weights[end + 1] > 0.12) {
      end++;
      if (weights[end] > peak) peak = weights[end];
    }
    const clampedEnd = Math.min(samples.length - 1, end + 3);
    i = clampedEnd + 1;

    if (clampedEnd - start < 4) continue;

    const wallSubdivs = Math.max(3, Math.floor(subdivs * 0.65));
    const baseAlpha = clamp(peak * shadowStrength * 0.56, 0, 0.62);
    const maxDrop = refScale * (0.2 + 0.28 * foldFactor);
    const spanLen = clampedEnd - start;

    // 3 nested zero-tapered arches produce smooth 2D Gaussian-like bend shading with zero side seams
    const layersCfg = [
      { inset: 0, depthScale: 1.0, alphaMul: 0.34 },
      { inset: 0.16, depthScale: 0.84, alphaMul: 0.36 },
      { inset: 0.32, depthScale: 0.66, alphaMul: 0.34 },
    ];

    for (const lcfg of layersCfg) {
      const sIdx = Math.min(clampedEnd - 2, Math.round(start + spanLen * lcfg.inset));
      const eIdx = Math.max(sIdx + 2, Math.round(clampedEnd - spanLen * lcfg.inset));
      const subSpan = eIdx - sIdx;
      if (subSpan < 2) continue;

      const topLocal: Point2D[] = [];
      const botLocal: Point2D[] = [];
      let minWallY = Infinity;
      let maxWallY = -Infinity;

      for (let k = sIdx; k <= eIdx; k++) {
        const frac = (k - sIdx) / subSpan;
        const arch = Math.sin(frac * Math.PI);
        const smoothArch = arch * arch;
        const drop = smoothArch * maxDrop * lcfg.depthScale;
        const p = samples[k];
        const by = Math.min(bottomY, p.y + drop);
        if (p.y < minWallY) minWallY = p.y;
        if (by > maxWallY) maxWallY = by;
        topLocal.push({ x: p.x, y: p.y });
        botLocal.push({ x: p.x, y: by });
      }

      const topWorld = transformPoints(
        evaluateCatmullRom(topLocal, { tension: 1, subdivisions: wallSubdivs }),
        cx,
        cy,
        rotDeg,
      );
      const botWorld = transformPoints(
        evaluateCatmullRom(botLocal, { tension: 1, subdivisions: wallSubdivs }),
        cx,
        cy,
        rotDeg,
      );

      traceClosedBand(ctx, topWorld, botWorld);
      const alpha = baseAlpha * lcfg.alphaMul;
      const midX = (topLocal[0].x + topLocal[topLocal.length - 1].x) * 0.5;
      const vg0 = transformPoint(midX, minWallY, cx, cy, rotDeg);
      const vg1 = transformPoint(midX, maxWallY, cx, cy, rotDeg);
      const vGrad = ctx.createLinearGradient(vg0.x, vg0.y, vg1.x, vg1.y);
      vGrad.addColorStop(0, rgba(shadeTone, alpha));
      vGrad.addColorStop(0.52, rgba(shadeTone, alpha * 0.6));
      vGrad.addColorStop(1, rgba(shadeTone, 0));
      ctx.fillStyle = vGrad;
      ctx.fill();
    }
  }
}

function renderRibbonSheet(
  ctx: CanvasLike2D,
  samples: readonly RibbonCurveSample[],
  bottomY: number,
  baseColor: string,
  layerProgress: number,
  drawW: number,
  refScale: number,
  cx: number,
  cy: number,
  subdivs: number,
  config: WallpaperConfig,
  options: { highlightScale?: number; shadowScale?: number; castShadow?: boolean } = {},
): void {
  const { highlightScale = 1, shadowScale = 1, castShadow = true } = options;
  const shadowStrength = clamp((config.ribbon.shadowStrength / 100) * shadowScale, 0, 1);
  const foldFactor = clamp(config.ribbon.foldDepth / 100, 0, 1);
  const hlWidth = clamp(config.ribbon.edgeHighlightWidth, 0, 10) * (refScale / 1080) * highlightScale;
  const hlIntensity = clamp(config.ribbon.edgeHighlightIntensity / 100, 0, 1);

  let minY = Infinity;
  for (const p of samples) {
    if (p.y < minY) minY = p.y;
  }
  const sheetSpanY = Math.max(refScale * 0.25, Math.min(bottomY - minY, refScale * 0.88));

  const worldCurve = transformPoints(
    evaluateCatmullRom(samples, { tension: 1, subdivisions: subdivs }),
    cx,
    cy,
    config.rotation,
  );
  const br = transformPoint(samples[samples.length - 1].x + drawW * 0.05, bottomY, cx, cy, config.rotation);
  const bl = transformPoint(samples[0].x - drawW * 0.05, bottomY, cx, cy, config.rotation);

  // 1. Soft upward cast shadow band behind the top edge
  if (castShadow) {
    const shadowSpread = refScale * (0.014 + 0.032 * shadowStrength) * (0.65 + 0.5 * foldFactor);
    const deepShadowHex = shiftTone(baseColor, -0.46, 0.72);
    paintCastShadowBands(ctx, worldCurve, shadowSpread, shadowStrength * 0.9, deepShadowHex, config.rotation);
  }

  // 2. Main ribbon body with soft surface gradient
  ctx.beginPath();
  ctx.moveTo(worldCurve[0].x, worldCurve[0].y);
  for (let i = 1; i < worldCurve.length; i++) {
    ctx.lineTo(worldCurve[i].x, worldCurve[i].y);
  }
  ctx.lineTo(br.x, br.y);
  ctx.lineTo(bl.x, bl.y);
  ctx.closePath();

  const crestTone = shiftTone(baseColor, 0.08 + 0.04 * (1 - layerProgress), 1.02);
  const midTone = baseColor;
  const deepTone = shiftTone(baseColor, -0.18 - 0.16 * layerProgress - 0.1 * shadowStrength, 0.94);

  const gTop = transformPoint(-drawW * 0.05, minY, cx, cy, config.rotation);
  const gBot = transformPoint(drawW * 0.05, minY + sheetSpanY, cx, cy, config.rotation);
  const baseGrad = ctx.createLinearGradient(gTop.x, gTop.y, gBot.x, gBot.y);
  baseGrad.addColorStop(0, crestTone);
  baseGrad.addColorStop(0.42, midTone);
  baseGrad.addColorStop(1, deepTone);
  ctx.fillStyle = baseGrad;
  ctx.fill();

  // 3. Darker shaded walls along bends
  paintBoundedBendWalls(
    ctx,
    samples,
    bottomY,
    baseColor,
    shadowStrength,
    foldFactor,
    cx,
    cy,
    config.rotation,
    refScale,
    subdivs,
  );

  // 4. Thin bright highlight along the top edge
  paintTopEdgeHighlight(ctx, worldCurve, baseColor, hlWidth, hlIntensity, config.rotation);
}

export const foldedRibbonGenerator: WallpaperGenerator = {
  id: 'folded-ribbon',
  name: 'Folded Ribbon',
  tagline: 'Sculptural curling paper layers with edge catchlights and shaded folds',
  defaultSceneId: 'ref-folded-ribbon',
  capabilities: {
    supportsRibbonControls: true,
    supportsCapsuleControls: false,
    supportsWaveControls: true,
    supportsBandThickness: true,
  },
  render(ctx: CanvasLike2D, config: WallpaperConfig, dims: RenderDimensions): void {
    const { width, height } = dims;
    paintBackground(ctx, config.background, width, height);

    const cx = width * (0.5 + clamp(config.offsetX, -40, 40) / 100);
    const cy = height * (0.5 + clamp(config.offsetY, -40, 40) / 100);
    const refScale = Math.min(width, height);
    const { spanW, spanH } = rotatedSpan(width, height, config.rotation);
    const margin = Math.max(width, height) * 0.52;
    const drawW = spanW + margin * 2;
    const bottomLimit = spanH * 0.5 + margin * 1.25;
    const subdivs = dims.quality === 'draft' ? 4 : 9;

    const prng = createPRNG(config.seed);
    const layers = Math.max(2, Math.round(config.layerCount));
    const startY = (clamp(config.horizonPosition, 0.04, 0.92) - 0.5) * spanH;
    const availableSpan = Math.max(spanH * 0.18, spanH * 0.52 - startY);
    const thicknessScale = clamp(config.bandThickness, 0.2, 2.5);
    const stepY = (availableSpan / Math.max(1, layers - 0.25)) * (0.65 + 0.35 * thicknessScale);

    const curlNorm = clamp(config.ribbon.curlSize / 100, 0, 1);
    const foldNorm = clamp(config.ribbon.foldDepth / 100, 0, 1);

    for (let i = 0; i < layers; i++) {
      const layerPrng = prng.fork(`ribbon-layer-${i}`);
      const t = layers === 1 ? 0.5 : i / (layers - 1);
      const baseColor = samplePalette(config.palette, t);
      const jitter = layerPrng.range(-0.14, 0.14) * stepY;
      const baseY = startY + i * stepY + jitter;

      // When curlSize & foldDepth are active, draw a recessed darker back-wall curl crest behind the front fold!
      // Because both curves span edge-to-edge smoothly, folds tuck and weave over each other with zero clipped ends.
      if (i > 0 && curlNorm > 0.12 && foldNorm > 0.12) {
        const backOffset = stepY * (0.28 + 0.22 * foldNorm);
        const backSamples = sampleRibbonContour(
          layerPrng.fork('back-fold'),
          i,
          layers,
          baseY - backOffset * 0.35,
          drawW,
          refScale,
          config,
          (i % 2 === 0 ? 1 : -1) * (0.65 + 0.7 * curlNorm),
          0.95 + 0.2 * foldNorm,
        );
        const wallColor = shiftTone(baseColor, -0.18 - 0.12 * (config.ribbon.shadowStrength / 100), 0.9);
        renderRibbonSheet(
          ctx,
          backSamples,
          bottomLimit,
          wallColor,
          clamp(t + 0.12, 0, 1),
          drawW,
          refScale,
          cx,
          cy,
          subdivs,
          config,
          {
            highlightScale: 0.55,
            shadowScale: 1.05,
            castShadow: i > 1,
          },
        );
      }

      const samples = sampleRibbonContour(
        layerPrng,
        i,
        layers,
        baseY,
        drawW,
        refScale,
        config,
      );

      renderRibbonSheet(
        ctx,
        samples,
        bottomLimit,
        baseColor,
        t,
        drawW,
        refScale,
        cx,
        cy,
        subdivs,
        config,
        {
          highlightScale: 1,
          shadowScale: 1,
          castShadow: i > 0, // Keep top sky-to-first-ribbon rim clean against cream background
        },
      );
    }

    // Rich dark bottom vignette characteristic of Folded Ribbon aesthetic
    const depthStrength = clamp(0.42 + (config.ribbon.shadowStrength / 100) * 0.42, 0.24, 0.86);
    const bottomGrad = ctx.createLinearGradient(0, height * 0.54, 0, height);
    bottomGrad.addColorStop(0, 'rgba(12, 4, 2, 0)');
    bottomGrad.addColorStop(0.55, `rgba(14, 4, 2, ${(depthStrength * 0.26).toFixed(3)})`);
    bottomGrad.addColorStop(1, `rgba(10, 3, 1, ${(depthStrength * 0.78).toFixed(3)})`);
    ctx.fillStyle = bottomGrad;
    ctx.fillRect(0, 0, width, height);
  },
};
