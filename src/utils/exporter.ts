import { styleRegistry } from '../generators/index.ts';
import type { ExportProgress, WallpaperConfig } from '../types/wallpaper.ts';
import { applyFinishingPipeline } from './finishing.ts';

export interface ExportResult {
  blob: Blob;
  filename: string;
  width: number;
  height: number;
}

type WorkerOutMessage =
  | { type: 'progress'; jobId: number; percent: number; stage: string }
  | { type: 'done'; jobId: number; mimeType: string; width: number; height: number; buffer: ArrayBuffer }
  | { type: 'error'; jobId: number; message: string };

let nextJobId = 1;

export function buildExportFilename(config: WallpaperConfig): string {
  const safeStyle = config.styleId.replace(/[^a-z0-9-]+/gi, '-');
  const safeSeed = config.seed.replace(/[^a-z0-9-]+/gi, '') || 'seed';
  const { width, height, format } = config.output;
  return `wallpaper-${safeStyle}-${safeSeed}-${width}x${height}.${format}`;
}

function dataUrlToBlob(dataUrl: string, mimeType: string): Blob {
  const parts = dataUrl.split(',');
  const b64 = parts[1] ?? '';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

function assertNotAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Export cancelled', 'AbortError');
  }
}

async function renderFallbackMainThread(
  config: WallpaperConfig,
  onProgress?: (p: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const { width, height, format, jpgQuality } = config.output;
  assertNotAborted(signal);
  onProgress?.({ percent: 10, stage: 'Rendering geometry...' });

  await new Promise((r) => setTimeout(r, 16));
  assertNotAborted(signal);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for export.');
  }

  ctx.save();
  ctx.clearRect(0, 0, width, height);
  const generator = styleRegistry.require(config.styleId);
  generator.render(ctx, config, { width, height, quality: 'export' });
  ctx.restore();

  onProgress?.({ percent: 52, stage: 'Applying finishing & anti-banding...' });
  await new Promise((r) => setTimeout(r, 16));
  assertNotAborted(signal);

  const isGradientSurface =
    config.styleId !== 'layered-waves' ||
    config.background.mode === 'gradient' ||
    config.finishing.vignette > 0.5 ||
    config.finishing.softBlur > 0.2;

  applyFinishingPipeline(ctx, width, height, {
    seed: config.seed,
    finishing: config.finishing,
    enableAntiBandingDither: isGradientSurface,
    ensureOpaqueAlpha: isGradientSurface,
    onProgress: (frac) => {
      onProgress?.({
        percent: 52 + Math.round(frac * 36),
        stage: 'Applying finishing & anti-banding...',
      });
    },
  });

  assertNotAborted(signal);
  onProgress?.({ percent: 92, stage: format === 'png' ? 'Encoding lossless PNG...' : 'Encoding JPEG...' });
  await new Promise((r) => setTimeout(r, 16));
  assertNotAborted(signal);

  const mimeType = format === 'png' ? 'image/png' : 'image/jpeg';
  const quality = format === 'jpg' ? Math.max(0.5, Math.min(1, jpgQuality / 100)) : undefined;

  let blob = await new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), mimeType, quality);
    } catch {
      resolve(null);
    }
  });

  if (!blob || blob.size === 0) {
    const dataUrl = canvas.toDataURL(mimeType, quality);
    blob = dataUrlToBlob(dataUrl, mimeType);
  }

  if (!blob || blob.size === 0) {
    throw new Error('Failed to encode exported image.');
  }

  onProgress?.({ percent: 100, stage: 'Complete' });
  return {
    blob,
    filename: buildExportFilename(config),
    width,
    height,
  };
}

export function exportWallpaper(
  config: WallpaperConfig,
  onProgress?: (progress: ExportProgress) => void,
  signal?: AbortSignal,
): Promise<ExportResult> {
  const supportsWorkerOffscreen =
    typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';

  if (!supportsWorkerOffscreen) {
    return renderFallbackMainThread(config, onProgress, signal);
  }

  const jobId = nextJobId++;
  const filename = buildExportFilename(config);

  return new Promise<ExportResult>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('../workers/export.worker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      renderFallbackMainThread(config, onProgress, signal).then(resolve, reject);
      return;
    }

    let settled = false;
    let receivedWorkerReply = false;
    let startupTimer: number | undefined;

    const cleanup = () => {
      if (startupTimer !== undefined) {
        window.clearTimeout(startupTimer);
        startupTimer = undefined;
      }
      signal?.removeEventListener('abort', onAbort);
      worker.terminate();
    };

    const fallbackToMain = () => {
      if (settled) return;
      settled = true;
      cleanup();
      renderFallbackMainThread(config, onProgress, signal).then(resolve, reject);
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException('Export cancelled', 'AbortError'));
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort);

    // If a browser/headless environment stalls spawning a module Worker, gracefully fall back without hanging at 2%
    startupTimer = window.setTimeout(() => {
      if (!receivedWorkerReply && !settled) {
        fallbackToMain();
      }
    }, 650);

    worker.onmessage = (ev: MessageEvent<WorkerOutMessage>) => {
      const msg = ev.data;
      if (!msg || msg.jobId !== jobId || settled) return;
      receivedWorkerReply = true;
      if (startupTimer !== undefined) {
        window.clearTimeout(startupTimer);
        startupTimer = undefined;
      }

      if (msg.type === 'progress') {
        onProgress?.({ percent: msg.percent, stage: msg.stage });
        return;
      }

      if (msg.type === 'done') {
        settled = true;
        cleanup();
        const blob = new Blob([msg.buffer], { type: msg.mimeType });
        if (blob.size === 0) {
          renderFallbackMainThread(config, onProgress, signal).then(resolve, reject);
          return;
        }
        resolve({
          blob,
          filename,
          width: msg.width,
          height: msg.height,
        });
        return;
      }

      if (msg.type === 'error') {
        fallbackToMain();
      }
    };

    worker.onerror = () => {
      fallbackToMain();
    };

    worker.postMessage({ jobId, config });
  });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
