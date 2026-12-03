import { styleRegistry } from '../generators/index.ts';
import type { CanvasLike2D, RenderDimensions, WallpaperConfig } from '../types/wallpaper.ts';
import { applyFinishingPipeline } from './finishing.ts';

export interface RenderPipelineOptions {
  onProgress?: (percent: number, stage: string) => void;
}

export function usesGradientSurface(config: WallpaperConfig): boolean {
  const hasCapsuleShading =
    config.styleId === 'stacked-capsules' &&
    (config.capsule.shadowStrength > 0.5 || config.capsule.fillMode !== 'solid');

  return (
    config.styleId === 'folded-ribbon' ||
    hasCapsuleShading ||
    config.background.mode !== 'solid' ||
    config.finishing.vignette > 0.5 ||
    config.finishing.softBlur > 0.2
  );
}

/**
 * Unified deterministic rendering pipeline shared by live preview (DOM Canvas)
 * and ultra-HD background export (OffscreenCanvas Web Worker).
 */
export function renderWallpaper(
  ctx: CanvasLike2D,
  config: WallpaperConfig,
  dims: RenderDimensions,
  options: RenderPipelineOptions = {},
): void {
  const { width, height, quality } = dims;
  const { onProgress } = options;

  onProgress?.(8, 'Generating geometry...');
  ctx.save();
  ctx.clearRect(0, 0, width, height);

  const generator = styleRegistry.require(config.styleId);
  generator.render(ctx, config, dims);
  ctx.restore();

  onProgress?.(50, 'Applying finishing & anti-banding...');

  const isGradientSurface = usesGradientSurface(config);

  const finishing =
    quality === 'draft' && config.finishing.softBlur > 5
      ? { ...config.finishing, softBlur: 5 }
      : config.finishing;

  applyFinishingPipeline(ctx, width, height, {
    seed: config.seed,
    finishing,
    enableAntiBandingDither: quality !== 'draft' && isGradientSurface,
    ensureOpaqueAlpha: isGradientSurface,
    onProgress: (frac) => {
      onProgress?.(50 + Math.round(frac * 38), 'Applying finishing & anti-banding...');
    },
  });

  onProgress?.(90, 'Finalizing pixels...');
}
