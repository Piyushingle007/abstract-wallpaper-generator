import type { CanvasLike2D, RenderDimensions, WallpaperConfig, WallpaperGenerator } from '../types/wallpaper.ts';
import { clamp, samplePalette } from '../utils/color.ts';
import {
  evaluateCatmullRom,
  paintBackground,
  rotatedSpan,
  transformPoint,
  transformPoints,
  type Point2D,
} from '../utils/geometry.ts';
import { createPRNG } from '../utils/prng.ts';

export const layeredWavesGenerator: WallpaperGenerator = {
  id: 'layered-waves',
  name: 'Layered Waves',
  tagline: 'Flat stacked wave bands with crisp Bezier horizons',
  defaultSceneId: 'ref-layered-waves',
  capabilities: {
    supportsRibbonControls: false,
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

    const prng = createPRNG(config.seed);
    const layers = Math.max(2, Math.round(config.layerCount));
    const startY = (clamp(config.horizonPosition, 0.04, 0.92) - 0.5) * spanH;
    const availableSpan = Math.max(spanH * 0.16, spanH * 0.52 - startY);
    const thicknessScale = clamp(config.bandThickness, 0.2, 2.5);
    const baseStep = (availableSpan / Math.max(1, layers - 0.2)) * (0.58 + 0.42 * thicknessScale);

    const amp = (config.waveAmplitude / 100) * refScale * 0.15;
    const freq = config.frequency;
    const detailFactor = Math.pow(clamp(1 - config.smoothness / 100, 0, 1), 1.4);
    const pointCount = 64;
    const subdivs = dims.quality === 'draft' ? 5 : 10;

    const globalPhase = prng.range(0, Math.PI * 2);
    const globalSlope = prng.range(-0.04, 0.04);

    for (let i = 0; i < layers; i++) {
      const layerPrng = prng.fork(`wave-band-${i}`);
      const t = layers === 1 ? 0.5 : i / (layers - 1);
      const bandColor = samplePalette(config.palette, t);

      const jitterY = layerPrng.range(-0.1, 0.1) * baseStep;
      const baseY = startY + i * baseStep + jitterY;

      const phase1 = globalPhase + i * 0.62 + layerPrng.range(-0.35, 0.35);
      const phase2 = layerPrng.range(0, Math.PI * 2);
      const phase3 = layerPrng.range(0, Math.PI * 2);
      const freqScale = layerPrng.range(0.88, 1.15);
      const layerAmp = amp * layerPrng.range(0.82, 1.18);
      const tilt = globalSlope + layerPrng.range(-0.045, 0.045);

      const pts: Point2D[] = [];
      for (let k = 0; k <= pointCount; k++) {
        const u = k / pointCount;
        const centered = u - 0.5;
        const x = centered * drawW;
        const theta = u * Math.PI * 2 * freq * freqScale;

        const w1 = Math.sin(theta + phase1);
        const w2 = Math.sin(theta * 1.92 + phase2) * (0.2 + 0.36 * detailFactor);
        const w3 = Math.cos(theta * 3.15 + phase3) * (0.04 + 0.2 * detailFactor);

        const y = baseY + centered * drawW * tilt + layerAmp * (w1 + w2 + w3);
        pts.push({ x, y });
      }

      const worldCurve = transformPoints(
        evaluateCatmullRom(pts, { tension: 1, subdivisions: subdivs }),
        cx,
        cy,
        config.rotation,
      );
      const br = transformPoint(pts[pts.length - 1].x + spanW * 0.05, bottomLimit, cx, cy, config.rotation);
      const bl = transformPoint(pts[0].x - spanW * 0.05, bottomLimit, cx, cy, config.rotation);

      ctx.beginPath();
      ctx.moveTo(worldCurve[0].x, worldCurve[0].y);
      for (let p = 1; p < worldCurve.length; p++) {
        ctx.lineTo(worldCurve[p].x, worldCurve[p].y);
      }
      ctx.lineTo(br.x, br.y);
      ctx.lineTo(bl.x, bl.y);
      ctx.closePath();

      ctx.fillStyle = bandColor;
      ctx.fill();
    }
  },
};
