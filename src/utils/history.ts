import { cloneConfig } from '../presets/scenes.ts';
import type { WallpaperConfig } from '../types/wallpaper.ts';

export class HistoryManager {
  private entries: WallpaperConfig[] = [];
  private index = -1;
  private readonly maxEntries: number;

  constructor(initial: WallpaperConfig, maxEntries = 60) {
    this.maxEntries = maxEntries;
    this.reset(initial);
  }

  reset(initial: WallpaperConfig): void {
    this.entries = [cloneConfig(initial)];
    this.index = 0;
  }

  push(config: WallpaperConfig): void {
    const serialized = JSON.stringify(config);
    const current = this.entries[this.index];
    if (current && JSON.stringify(current) === serialized) {
      return;
    }

    // Truncate redo branch
    this.entries = this.entries.slice(0, this.index + 1);
    this.entries.push(cloneConfig(config));

    if (this.entries.length > this.maxEntries) {
      const overflow = this.entries.length - this.maxEntries;
      this.entries.splice(0, overflow);
    }
    this.index = this.entries.length - 1;
  }

  canUndo(): boolean {
    return this.index > 0;
  }

  canRedo(): boolean {
    return this.index >= 0 && this.index < this.entries.length - 1;
  }

  undo(): WallpaperConfig | null {
    if (!this.canUndo()) return null;
    this.index -= 1;
    return cloneConfig(this.entries[this.index]);
  }

  redo(): WallpaperConfig | null {
    if (!this.canRedo()) return null;
    this.index += 1;
    return cloneConfig(this.entries[this.index]);
  }

  size(): number {
    return this.entries.length;
  }
}
