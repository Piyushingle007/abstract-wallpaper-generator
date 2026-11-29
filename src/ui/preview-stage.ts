import type { WallpaperConfig } from '../types/wallpaper.ts';
import { renderWallpaper } from '../utils/renderer.ts';

export interface PreviewStageCallbacks {
  onToggleLockScreen(enabled: boolean): void;
  onToggleMockupFrame(enabled: boolean): void;
}

export class PreviewStage {
  readonly element: HTMLElement;
  private readonly callbacks: PreviewStageCallbacks;

  private canvas!: HTMLCanvasElement;
  private mirrorImg!: HTMLImageElement;
  private screenBox!: HTMLDivElement;
  private deviceFrame!: HTMLDivElement;
  private lockOverlay!: HTMLDivElement;
  private dimBadge!: HTMLSpanElement;
  private lockBtn!: HTMLButtonElement;
  private frameBtn!: HTMLButtonElement;
  private stageBody!: HTMLDivElement;

  private showLockScreen = true;
  private showMockupFrame = true;
  private lastConfig: WallpaperConfig | null = null;
  private lastRenderedQuality: 'draft' | 'preview' = 'preview';

  private rafId: number | null = null;
  private sharpTimerId: number | null = null;
  private pendingConfig: WallpaperConfig | null = null;
  private pendingMode: 'scrub' | 'sharp' = 'sharp';

  private resizeObserver: ResizeObserver | null = null;

  constructor(callbacks: PreviewStageCallbacks) {
    this.callbacks = callbacks;
    this.element = document.createElement('section');
    this.element.className = 'preview-stage';
    this.buildDOM();
  }

  private buildDOM(): void {
    const toolbar = document.createElement('div');
    toolbar.className = 'preview-toolbar';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'preview-toolbar-group';

    this.dimBadge = document.createElement('span');
    this.dimBadge.className = 'dim-badge';
    this.dimBadge.textContent = '1290 × 2796';
    leftGroup.appendChild(this.dimBadge);

    const rightGroup = document.createElement('div');
    rightGroup.className = 'preview-toolbar-group';

    this.frameBtn = document.createElement('button');
    this.frameBtn.type = 'button';
    this.frameBtn.className = 'toggle-pill is-active';
    this.frameBtn.innerHTML = `<span class="pill-dot"></span><span>Device Frame</span>`;
    this.frameBtn.addEventListener('click', () => {
      this.showMockupFrame = !this.showMockupFrame;
      this.frameBtn.classList.toggle('is-active', this.showMockupFrame);
      this.callbacks.onToggleMockupFrame(this.showMockupFrame);
      this.updateFrameLayout();
    });

    this.lockBtn = document.createElement('button');
    this.lockBtn.type = 'button';
    this.lockBtn.className = 'toggle-pill is-active';
    this.lockBtn.innerHTML = `<span class="pill-dot"></span><span>Lock Screen</span>`;
    this.lockBtn.addEventListener('click', () => {
      this.showLockScreen = !this.showLockScreen;
      this.lockBtn.classList.toggle('is-active', this.showLockScreen);
      this.callbacks.onToggleLockScreen(this.showLockScreen);
      this.updateOverlayVisibility();
    });

    rightGroup.append(this.frameBtn, this.lockBtn);
    toolbar.append(leftGroup, rightGroup);

    this.stageBody = document.createElement('div');
    this.stageBody.className = 'preview-stage-body';

    this.deviceFrame = document.createElement('div');
    this.deviceFrame.className = 'device-mockup is-phone';

    this.screenBox = document.createElement('div');
    this.screenBox.className = 'device-screen';

    this.mirrorImg = document.createElement('img');
    this.mirrorImg.className = 'preview-mirror-img';
    this.mirrorImg.alt = 'Generated abstract wallpaper preview';

    this.canvas = document.createElement('canvas');
    this.canvas.className = 'preview-canvas';
    this.canvas.dataset.renderQuality = 'preview';

    // Lock-screen & safe area overlay
    this.lockOverlay = document.createElement('div');
    this.lockOverlay.className = 'lockscreen-overlay';
    this.lockOverlay.innerHTML = `
      <div class="lock-statusbar">
        <span class="lock-carrier">9:41</span>
        <div class="lock-dynamic-island" aria-hidden="true"></div>
        <span class="lock-status-icons" aria-hidden="true">
          <svg width="16" height="10" viewBox="0 0 16 10" fill="currentColor"><rect x="0" y="6" width="2.5" height="4" rx="0.6"/><rect x="4" y="4" width="2.5" height="6" rx="0.6"/><rect x="8" y="2" width="2.5" height="8" rx="0.6"/><rect x="12" y="0" width="2.5" height="10" rx="0.6"/></svg>
          <svg width="20" height="10" viewBox="0 0 20 10" fill="none"><rect x="0.7" y="0.7" width="16.6" height="8.6" rx="2.2" stroke="currentColor" stroke-width="1.2"/><rect x="2.2" y="2.2" width="12.5" height="5.6" rx="1" fill="currentColor"/><path d="M18.5 3.4V6.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
        </span>
      </div>
      <div class="lock-safe-zone" aria-hidden="true">
        <div class="lock-date">Sunday, November 29</div>
        <div class="lock-time">9:41</div>
        <div class="lock-safe-label">Clock Safe Area</div>
      </div>
      <div class="lock-bottom-controls" aria-hidden="true">
        <div class="lock-quick-btn">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M9 18h6M10 22h4M8 2h8l-1 6 2 3v3H7v-3l2-3-1-6z"/></svg>
        </div>
        <div class="lock-home-indicator"></div>
        <div class="lock-quick-btn">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
        </div>
      </div>
    `;

    this.screenBox.append(this.mirrorImg, this.canvas, this.lockOverlay);
    this.deviceFrame.appendChild(this.screenBox);
    this.stageBody.appendChild(this.deviceFrame);
    this.element.append(toolbar, this.stageBody);

    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => {
        this.updateFrameLayout();
        if (this.lastConfig && this.lastRenderedQuality === 'preview') {
          this.scheduleRender(this.lastConfig, 'sharp');
        }
      });
      this.resizeObserver.observe(this.stageBody);
    }
    window.addEventListener('resize', this.onWindowResize);
  }

  private readonly onWindowResize = (): void => {
    this.updateFrameLayout();
  };

  private updateFrameLayout(): void {
    if (!this.lastConfig) return;
    const { width, height } = this.lastConfig.output;
    const isPortrait = height >= width;
    const aspect = width / Math.max(1, height);

    this.deviceFrame.classList.toggle('is-phone', isPortrait && this.showMockupFrame);
    this.deviceFrame.classList.toggle('is-desktop', !isPortrait && this.showMockupFrame);
    this.deviceFrame.classList.toggle('is-frameless', !this.showMockupFrame);

    const rect = this.stageBody.getBoundingClientRect();
    const isNarrow = window.innerWidth < 960;
    const padX = this.showMockupFrame ? (isNarrow ? 22 : isPortrait ? 40 : 36) : 16;
    const padY = this.showMockupFrame ? (isNarrow ? 20 : isPortrait ? 40 : 44) : 16;
    const availW = Math.max(110, rect.width - padX);
    const availH = Math.max(110, rect.height - padY);

    let fitW = availW;
    let fitH = fitW / aspect;
    if (fitH > availH) {
      fitH = availH;
      fitW = fitH * aspect;
    }

    this.screenBox.style.width = `${Math.round(fitW)}px`;
    this.screenBox.style.height = `${Math.round(fitH)}px`;

    this.updateOverlayVisibility();
  }

  private updateOverlayVisibility(): void {
    const isPortrait = this.lastConfig
      ? this.lastConfig.output.height >= this.lastConfig.output.width
      : true;
    this.lockOverlay.classList.toggle('is-visible', this.showLockScreen);
    this.lockOverlay.classList.toggle('is-compact', !isPortrait);
  }

  scheduleRender(config: WallpaperConfig, mode: 'scrub' | 'sharp'): void {
    this.lastConfig = config;
    this.pendingConfig = config;
    this.pendingMode = mode;

    this.updateFrameLayout();

    if (mode === 'scrub') {
      if (this.sharpTimerId !== null) {
        window.clearTimeout(this.sharpTimerId);
      }
      if (this.rafId === null) {
        this.rafId = window.requestAnimationFrame(() => {
          this.rafId = null;
          if (this.pendingConfig) {
            this.drawNow(this.pendingConfig, 'draft');
          }
        });
      }
      // Automatically upgrade to sharp preview shortly after scrubbing pauses
      this.sharpTimerId = window.setTimeout(() => {
        this.sharpTimerId = null;
        if (this.pendingConfig) {
          this.drawNow(this.pendingConfig, 'preview');
        }
      }, 150);
      return;
    }

    // Immediate sharp release render
    if (this.sharpTimerId !== null) {
      window.clearTimeout(this.sharpTimerId);
      this.sharpTimerId = null;
    }
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      if (this.pendingConfig) {
        this.drawNow(this.pendingConfig, 'preview');
      }
    });
  }

  private drawNow(config: WallpaperConfig, quality: 'draft' | 'preview'): void {
    const outW = config.output.width;
    const outH = config.output.height;
    const aspect = outW / Math.max(1, outH);

    let targetMaxDim: number;
    if (quality === 'draft') {
      targetMaxDim = 420;
    } else {
      const boxW = this.screenBox.clientWidth || 420;
      const boxH = this.screenBox.clientHeight || 840;
      const dpr = Math.min(window.devicePixelRatio || 1, 2.25);
      targetMaxDim = Math.min(1600, Math.max(720, Math.round(Math.max(boxW, boxH) * dpr)));
    }

    const renderW =
      aspect >= 1
        ? Math.min(outW, targetMaxDim)
        : Math.max(120, Math.round(Math.min(outH, targetMaxDim) * aspect));
    const renderH =
      aspect >= 1
        ? Math.max(120, Math.round(Math.min(outW, targetMaxDim) / aspect))
        : Math.min(outH, targetMaxDim);

    if (this.canvas.width !== renderW || this.canvas.height !== renderH) {
      this.canvas.width = renderW;
      this.canvas.height = renderH;
    }

    const ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    renderWallpaper(ctx, config, { width: renderW, height: renderH, quality });
    this.lastRenderedQuality = quality;
    this.canvas.dataset.renderQuality = quality;
    this.dimBadge.textContent = `${outW}×${outH} · ${quality === 'draft' ? 'Draft' : 'Sharp'}`;

    // Sync mirror <img> on settled sharp renders (and lightweight JPEG on draft) for engines that composite <img>
    if (quality === 'preview') {
      this.mirrorImg.src = this.canvas.toDataURL('image/png');
    } else {
      this.mirrorImg.src = this.canvas.toDataURL('image/jpeg', 0.82);
    }
    void this.pendingMode;
  }

  destroy(): void {
    window.removeEventListener('resize', this.onWindowResize);
    this.resizeObserver?.disconnect();
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    if (this.sharpTimerId !== null) window.clearTimeout(this.sharpTimerId);
  }
}
