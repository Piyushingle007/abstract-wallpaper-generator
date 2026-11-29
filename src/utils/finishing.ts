import type { CanvasLike2D, FinishingSettings } from '../types/wallpaper.ts';
import { clamp } from './color.ts';
import { hashSeed, spatialHash01 } from './prng.ts';

export interface FinishingOptions {
  seed: string;
  finishing: FinishingSettings;
  enableAntiBandingDither: boolean;
  ensureOpaqueAlpha?: boolean;
  onProgress?: (fraction: number) => void;
}

/**
 * Performs fast separable 3-pass box blur (Gaussian approximation) in-place on an RGBA buffer.
 * Zero browser-specific ctx.filter dependency, deterministic across Chrome/Safari/OffscreenCanvas.
 */
export function applySeparableBlur(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  radiusPx: number,
): void {
  const r = Math.max(1, Math.round(radiusPx));
  if (r <= 0 || width <= 1 || height <= 1) return;

  // Compute 3 box sizes whose variance approximates Gaussian sigma = radiusPx
  const boxes = boxesForGauss(radiusPx, 3);
  const temp = new Uint8ClampedArray(data.length);

  for (let pass = 0; pass < 3; pass++) {
    const rawR = Math.max(0, Math.floor((boxes[pass] - 1) / 2));
    const rH = Math.min(rawR, Math.max(0, Math.floor((width - 1) / 2)));
    const rV = Math.min(rawR, Math.max(0, Math.floor((height - 1) / 2)));
    if (rH > 0) boxBlurH(data, temp, width, height, rH);
    else temp.set(data);
    if (rV > 0) boxBlurV(temp, data, width, height, rV);
    else data.set(temp);
  }
}

function boxesForGauss(sigma: number, n: number): number[] {
  const wIdeal = Math.sqrt((12 * sigma * sigma) / n + 1);
  let wl = Math.floor(wIdeal);
  if (wl % 2 === 0) wl--;
  const wu = wl + 2;
  const mIdeal = (12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4);
  const m = Math.round(mIdeal);
  const sizes: number[] = [];
  for (let i = 0; i < n; i++) {
    sizes.push(i < m ? wl : wu);
  }
  return sizes;
}

function boxBlurH(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  w: number,
  h: number,
  r: number,
): void {
  const iarr = 1 / (r + r + 1);
  for (let y = 0; y < h; y++) {
    const rowOffset = y * w * 4;
    let ri = rowOffset;
    let li = rowOffset;
    let ti = rowOffset;

    const fvR = src[rowOffset];
    const fvG = src[rowOffset + 1];
    const fvB = src[rowOffset + 2];
    const lvOffset = rowOffset + (w - 1) * 4;
    const lvR = src[lvOffset];
    const lvG = src[lvOffset + 1];
    const lvB = src[lvOffset + 2];

    let valR = (r + 1) * fvR;
    let valG = (r + 1) * fvG;
    let valB = (r + 1) * fvB;

    for (let j = 0; j < r; j++) {
      const idx = rowOffset + Math.min(j, w - 1) * 4;
      valR += src[idx];
      valG += src[idx + 1];
      valB += src[idx + 2];
    }

    for (let j = 0; j <= r; j++) {
      const clampedRi = Math.min(rowOffset + (w - 1) * 4, rowOffset + (j + r) * 4);
      const srcIdx = j + r < w ? clampedRi : lvOffset;
      valR += src[srcIdx] - fvR;
      valG += src[srcIdx + 1] - fvG;
      valB += src[srcIdx + 2] - fvB;

      dst[ti] = Math.round(valR * iarr);
      dst[ti + 1] = Math.round(valG * iarr);
      dst[ti + 2] = Math.round(valB * iarr);
      dst[ti + 3] = 255;
      ti += 4;
    }

    ri = rowOffset + (2 * r + 1) * 4;
    for (let j = r + 1; j < w - r; j++) {
      valR += src[ri] - src[li];
      valG += src[ri + 1] - src[li + 1];
      valB += src[ri + 2] - src[li + 2];

      dst[ti] = Math.round(valR * iarr);
      dst[ti + 1] = Math.round(valG * iarr);
      dst[ti + 2] = Math.round(valB * iarr);
      dst[ti + 3] = 255;

      li += 4;
      ri += 4;
      ti += 4;
    }

    for (let j = Math.max(w - r, r + 1); j < w; j++) {
      const subIdx = rowOffset + Math.max(0, j - r - 1) * 4;
      valR += lvR - src[subIdx];
      valG += lvG - src[subIdx + 1];
      valB += lvB - src[subIdx + 2];

      dst[ti] = Math.round(valR * iarr);
      dst[ti + 1] = Math.round(valG * iarr);
      dst[ti + 2] = Math.round(valB * iarr);
      dst[ti + 3] = 255;
      ti += 4;
    }
  }
}

function boxBlurV(
  src: Uint8ClampedArray,
  dst: Uint8ClampedArray,
  w: number,
  h: number,
  r: number,
): void {
  const iarr = 1 / (r + r + 1);
  const stride = w * 4;

  for (let x = 0; x < w; x++) {
    const colOffset = x * 4;
    let ti = colOffset;
    let li = colOffset;
    let ri = colOffset;

    const fvR = src[colOffset];
    const fvG = src[colOffset + 1];
    const fvB = src[colOffset + 2];
    const lvOffset = colOffset + (h - 1) * stride;
    const lvR = src[lvOffset];
    const lvG = src[lvOffset + 1];
    const lvB = src[lvOffset + 2];

    let valR = (r + 1) * fvR;
    let valG = (r + 1) * fvG;
    let valB = (r + 1) * fvB;

    for (let j = 0; j < r; j++) {
      const idx = colOffset + Math.min(j, h - 1) * stride;
      valR += src[idx];
      valG += src[idx + 1];
      valB += src[idx + 2];
    }

    for (let j = 0; j <= r; j++) {
      const srcIdx = j + r < h ? colOffset + (j + r) * stride : lvOffset;
      valR += src[srcIdx] - fvR;
      valG += src[srcIdx + 1] - fvG;
      valB += src[srcIdx + 2] - fvB;

      dst[ti] = Math.round(valR * iarr);
      dst[ti + 1] = Math.round(valG * iarr);
      dst[ti + 2] = Math.round(valB * iarr);
      dst[ti + 3] = 255;
      ti += stride;
    }

    ri = colOffset + (2 * r + 1) * stride;
    for (let j = r + 1; j < h - r; j++) {
      valR += src[ri] - src[li];
      valG += src[ri + 1] - src[li + 1];
      valB += src[ri + 2] - src[li + 2];

      dst[ti] = Math.round(valR * iarr);
      dst[ti + 1] = Math.round(valG * iarr);
      dst[ti + 2] = Math.round(valB * iarr);
      dst[ti + 3] = 255;

      li += stride;
      ri += stride;
      ti += stride;
    }

    for (let j = Math.max(h - r, r + 1); j < h; j++) {
      const subIdx = colOffset + Math.max(0, j - r - 1) * stride;
      valR += lvR - src[subIdx];
      valG += lvG - src[subIdx + 1];
      valB += lvB - src[subIdx + 2];

      dst[ti] = Math.round(valR * iarr);
      dst[ti + 1] = Math.round(valG * iarr);
      dst[ti + 2] = Math.round(valB * iarr);
      dst[ti + 3] = 255;
      ti += stride;
    }
  }
}

/**
 * Pure pixel-buffer color, vignette, deterministic grain, and TPDF anti-banding pass.
 * Works strip-by-strip (`yOffset` = global starting row) so output is identical regardless of strip chunk size.
 */
export function processFinishingStrip(
  data: Uint8ClampedArray,
  stripWidth: number,
  stripHeight: number,
  yOffset: number,
  fullWidth: number,
  fullHeight: number,
  options: FinishingOptions,
): void {
  const { finishing, seed, enableAntiBandingDither } = options;
  const brightOffset = finishing.brightness * 2.55;
  const contrastFactor = finishing.contrast / 100;
  const satFactor = finishing.saturation / 100;
  const vignetteStrength = clamp(finishing.vignette / 100, 0, 1);
  const grainAmp = (clamp(finishing.grain, 0, 100) / 100) * 26;
  const ditherAmp = enableAntiBandingDither ? 0.85 : 0;

  const hasColorAdj =
    Math.abs(brightOffset) > 0.01 ||
    Math.abs(contrastFactor - 1) > 0.001 ||
    Math.abs(satFactor - 1) > 0.001;
  const hasVignette = vignetteStrength > 0.001;
  const hasNoise = grainAmp > 0.01 || ditherAmp > 0;

  if (!hasColorAdj && !hasVignette && !hasNoise && !options.ensureOpaqueAlpha) {
    return;
  }

  const seedA = hashSeed(`${seed}::grainA`);
  const seedB = hashSeed(`${seed}::grainB`);
  const invHalfW = 2 / Math.max(1, fullWidth);
  const invHalfH = 2 / Math.max(1, fullHeight);
  const totalNoiseAmp = grainAmp + ditherAmp;

  for (let row = 0; row < stripHeight; row++) {
    const gy = yOffset + row;
    const ny = (gy + 0.5) * invHalfH - 1;
    const ny2 = ny * ny;
    const rowBase = row * stripWidth * 4;

    for (let col = 0; col < stripWidth; col++) {
      const idx = rowBase + col * 4;
      let r = data[idx];
      let g = data[idx + 1];
      let b = data[idx + 2];

      if (hasColorAdj) {
        if (brightOffset !== 0) {
          r += brightOffset;
          g += brightOffset;
          b += brightOffset;
        }
        if (contrastFactor !== 1) {
          r = (r - 127.5) * contrastFactor + 127.5;
          g = (g - 127.5) * contrastFactor + 127.5;
          b = (b - 127.5) * contrastFactor + 127.5;
        }
        if (satFactor !== 1) {
          const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          r = luma + (r - luma) * satFactor;
          g = luma + (g - luma) * satFactor;
          b = luma + (b - luma) * satFactor;
        }
      }

      if (hasVignette) {
        const nx = (col + 0.5) * invHalfW - 1;
        // Elliptical distance slightly lowered vertically for pleasing natural framing
        const d2 = nx * nx * 0.86 + (ny2 + ny * 0.08) * 1.05;
        const t = clamp((Math.sqrt(Math.max(0, d2)) - 0.35) / 1.05, 0, 1);
        const smooth = t * t * (3 - 2 * t);
        const shade = 1 - vignetteStrength * 0.78 * smooth;
        r *= shade;
        g *= shade;
        b *= shade;
      }

      if (hasNoise) {
        // Triangular PDF noise in [-1, +1] removes 8-bit quantization banding cleanly
        const n = spatialHash01(seedA, col, gy) - spatialHash01(seedB, col, gy);
        const delta = n * totalNoiseAmp;
        r += delta;
        g += delta;
        b += delta;
      }

      data[idx] = clamp(Math.round(r), 0, 255);
      data[idx + 1] = clamp(Math.round(g), 0, 255);
      data[idx + 2] = clamp(Math.round(b), 0, 255);
      data[idx + 3] = 255;
    }
  }
}

/**
 * Applies the complete finishing pipeline to a rendered Canvas2D / OffscreenCanvas context.
 * Uses horizontal strip processing when `softBlur === 0` (or padded strips for large blurs) to avoid OOM at 4K/8K.
 */
export function applyFinishingPipeline(
  ctx: CanvasLike2D,
  width: number,
  height: number,
  options: FinishingOptions,
): void {
  const { finishing, onProgress } = options;
  const blurRadius = Math.max(0, finishing.softBlur) * (Math.min(width, height) / 1080);

  // Fast check if finishing does nothing at all
  const needsBlur = blurRadius >= 0.6;
  const hasColorAdj =
    Math.abs(finishing.brightness) > 0.01 ||
    Math.abs(finishing.contrast - 100) > 0.01 ||
    Math.abs(finishing.saturation - 100) > 0.01;
  const hasVignette = finishing.vignette > 0.01;
  const hasGrainOrDither = finishing.grain > 0.01 || options.enableAntiBandingDither;

  if (!needsBlur && !hasColorAdj && !hasVignette && !hasGrainOrDither && !options.ensureOpaqueAlpha) {
    onProgress?.(1);
    return;
  }

  if (needsBlur) {
    const r = Math.min(Math.round(blurRadius * 1.4), 60);
    // Process blur in horizontal bands with 3*r overlap padding so even 8K blurs without OOM or seams
    const pad = Math.min(r * 3, 180);
    const maxStripRows = Math.max(128, Math.floor(4_000_000 / Math.max(1, width)));

    if (height <= maxStripRows) {
      const img = ctx.getImageData(0, 0, width, height);
      applySeparableBlur(img.data, width, height, blurRadius);
      processFinishingStrip(img.data, width, height, 0, width, height, options);
      ctx.putImageData(img, 0, 0);
      onProgress?.(1);
      return;
    }

    // Read source rows progressively via padded strips and write into an intermediate strip buffer
    // Note: since putImageData mutates the canvas, snapshot strips sequentially with small top-cache
    const totalRows = height;
    const step = maxStripRows;
    // Keep clean top overlap buffer before overwriting previous strip!
    let prevTail: Uint8ClampedArray | null = null;
    let prevTailStartRow = 0;
    let prevTailHeight = 0;

    for (let y = 0; y < totalRows; y += step) {
      const stripH = Math.min(step, totalRows - y);
      const srcTop = Math.max(0, y - pad);
      const srcBottom = Math.min(totalRows, y + stripH + pad);
      const srcH = srcBottom - srcTop;

      const paddedImg = ctx.getImageData(0, srcTop, width, srcH);
      // Restore unblurred top overlap from previous unblurred snapshot if needed
      if (prevTail && srcTop < y) {
        const overlapRows = y - srcTop;
        const copyOffset = (srcTop - prevTailStartRow) * width * 4;
        const byteCount = overlapRows * width * 4;
        if (copyOffset >= 0 && copyOffset + byteCount <= prevTail.length && prevTailHeight >= overlapRows) {
          paddedImg.data.set(prevTail.subarray(copyOffset, copyOffset + byteCount), 0);
        }
      }

      // Save the unblurred bottom region before mutating canvas for the next strip
      const nextOverlapStart = Math.max(srcTop, y + stripH - pad);
      const nextOverlapRows = y + stripH - nextOverlapStart;
      let nextTail: Uint8ClampedArray | null = null;
      if (y + stripH < totalRows && nextOverlapRows > 0) {
        const startByte = (nextOverlapStart - srcTop) * width * 4;
        const endByte = (y + stripH - srcTop) * width * 4;
        nextTail = paddedImg.data.slice(startByte, endByte);
      }

      applySeparableBlur(paddedImg.data, width, srcH, blurRadius);

      const coreStartRow = y - srcTop;
      const coreBytesStart = coreStartRow * width * 4;
      const coreBytesLen = stripH * width * 4;
      const coreSlice = paddedImg.data.slice(coreBytesStart, coreBytesStart + coreBytesLen);

      processFinishingStrip(coreSlice, width, stripH, y, width, totalRows, options);
      const outImg = ctx.createImageData(width, stripH);
      outImg.data.set(coreSlice);
      ctx.putImageData(outImg, 0, y);

      prevTail = nextTail;
      prevTailStartRow = nextOverlapStart;
      prevTailHeight = nextOverlapRows;
      onProgress?.((y + stripH) / totalRows);
    }
    return;
  }

  // Zero-blur strip pass: pure per-pixel transform, low memory footprint
  const stripRows = Math.max(128, Math.floor(2_500_000 / Math.max(1, width)));
  for (let y = 0; y < height; y += stripRows) {
    const h = Math.min(stripRows, height - y);
    const img = ctx.getImageData(0, y, width, h);
    processFinishingStrip(img.data, width, h, y, width, height, options);
    ctx.putImageData(img, 0, y);
    onProgress?.((y + h) / height);
  }
}
