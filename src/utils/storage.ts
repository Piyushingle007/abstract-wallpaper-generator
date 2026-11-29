import { styleRegistry } from '../generators/index.ts';
import type { RecentCreation, WallpaperConfig } from '../types/wallpaper.ts';
import { renderWallpaper } from './renderer.ts';
import { sanitizeConfig } from './share.ts';

const DRAFT_KEY = 'awg:draft-config:v1';
const RECENT_KEY = 'awg:recent-creations:v1';
const MAX_RECENTS = 12;

export function loadDraftConfig(): WallpaperConfig | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return sanitizeConfig(parsed);
  } catch {
    return null;
  }
}

export function saveDraftConfig(config: WallpaperConfig): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota or private-mode restriction
  }
}

export function loadRecentCreations(): RecentCreation[] {
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: RecentCreation[] = [];
    for (const item of parsed) {
      if (item && typeof item === 'object' && 'config' in item && 'id' in item) {
        const rec = item as Record<string, unknown>;
        valid.push({
          id: String(rec.id),
          createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : Date.now(),
          name: typeof rec.name === 'string' ? rec.name : 'Saved Creation',
          thumbnailDataUrl:
            typeof rec.thumbnailDataUrl === 'string' ? rec.thumbnailDataUrl : '',
          config: sanitizeConfig(rec.config),
        });
      }
    }
    return valid.slice(0, MAX_RECENTS);
  } catch {
    return [];
  }
}

function createThumbnailDataUrl(config: WallpaperConfig): string {
  try {
    const aspect = config.output.width / Math.max(1, config.output.height);
    const maxThumb = 140;
    const w = aspect >= 1 ? maxThumb : Math.max(48, Math.round(maxThumb * aspect));
    const h = aspect >= 1 ? Math.max(48, Math.round(maxThumb / aspect)) : maxThumb;

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    renderWallpaper(ctx, config, { width: w, height: h, quality: 'draft' });
    return canvas.toDataURL('image/jpeg', 0.78);
  } catch {
    return '';
  }
}

export function saveRecentCreation(config: WallpaperConfig, label?: string): RecentCreation[] {
  const existing = loadRecentCreations();
  const styleName = styleRegistry.require(config.styleId).name;
  const entry: RecentCreation = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: Date.now(),
    name: label ?? `${styleName} #${config.seed}`,
    thumbnailDataUrl: createThumbnailDataUrl(config),
    config: sanitizeConfig(config),
  };

  // Deduplicate identical seed+style+palette at top if matching latest
  const filtered = existing.filter(
    (e) =>
      !(
        e.config.styleId === config.styleId &&
        e.config.seed === config.seed &&
        JSON.stringify(e.config.palette) === JSON.stringify(config.palette) &&
        e.config.layerCount === config.layerCount
      ),
  );
  const next = [entry, ...filtered].slice(0, MAX_RECENTS);

  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // If quota is full, trim older items
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next.slice(0, 6)));
    } catch {
      // Ignore
    }
  }
  return next;
}

export function deleteRecentCreation(id: string): RecentCreation[] {
  const next = loadRecentCreations().filter((item) => item.id !== id);
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next));
  } catch {
    // Ignore
  }
  return next;
}
