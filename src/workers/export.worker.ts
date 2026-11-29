import type { WallpaperConfig } from '../types/wallpaper.ts';
import { renderWallpaper } from '../utils/renderer.ts';

interface ExportRequestMessage {
  jobId: number;
  config: WallpaperConfig;
}

interface WorkerScope {
  onmessage: ((ev: MessageEvent<ExportRequestMessage>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
}

const scope = globalThis as unknown as WorkerScope;

scope.onmessage = async (event: MessageEvent<ExportRequestMessage>) => {
  const { jobId, config } = event.data;
  const { width, height, format, jpgQuality } = config.output;

  try {
    if (typeof OffscreenCanvas === 'undefined') {
      scope.postMessage({
        type: 'error',
        jobId,
        message: 'OffscreenCanvas is unavailable in this browser worker.',
      });
      return;
    }

    scope.postMessage({ type: 'progress', jobId, percent: 4, stage: 'Allocating offscreen canvas...' });

    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      scope.postMessage({
        type: 'error',
        jobId,
        message: 'Failed to initialize 2D context on OffscreenCanvas.',
      });
      return;
    }

    renderWallpaper(
      ctx,
      config,
      { width, height, quality: 'export' },
      {
        onProgress: (percent, stage) => {
          scope.postMessage({ type: 'progress', jobId, percent, stage });
        },
      },
    );

    scope.postMessage({
      type: 'progress',
      jobId,
      percent: 93,
      stage: format === 'png' ? 'Encoding lossless PNG...' : 'Encoding JPEG...',
    });

    const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
    const quality = format === 'jpg' ? Math.max(0.5, Math.min(1, jpgQuality / 100)) : undefined;
    const blob = await canvas.convertToBlob({ type: mimeType, quality });
    if (!blob || blob.size === 0) {
      throw new Error('OffscreenCanvas convertToBlob returned empty image.');
    }
    const buffer = await blob.arrayBuffer();

    scope.postMessage({ type: 'progress', jobId, percent: 100, stage: 'Complete' });
    scope.postMessage(
      {
        type: 'done',
        jobId,
        mimeType,
        width,
        height,
        buffer,
      },
      [buffer],
    );
  } catch (err) {
    scope.postMessage({
      type: 'error',
      jobId,
      message: err instanceof Error ? err.message : 'Unexpected export error.',
    });
  }
};
