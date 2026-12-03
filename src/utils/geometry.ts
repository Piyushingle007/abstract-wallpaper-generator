import type { BackgroundSettings, CanvasLike2D } from '../types/wallpaper.ts';

export interface Point2D {
  x: number;
  y: number;
}

/** Rotates and translates points around (cx, cy) without relying on canvas transform stack. */
export function transformPoints(
  points: readonly Point2D[],
  cx: number,
  cy: number,
  angleDeg: number,
): Point2D[] {
  if (Math.abs(angleDeg) < 0.0001) {
    return points.map((p) => ({ x: cx + p.x, y: cy + p.y }));
  }
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return points.map((p) => ({
    x: cx + p.x * cos - p.y * sin,
    y: cy + p.x * sin + p.y * cos,
  }));
}

export function transformPoint(
  x: number,
  y: number,
  cx: number,
  cy: number,
  angleDeg: number,
): Point2D {
  if (Math.abs(angleDeg) < 0.0001) {
    return { x: cx + x, y: cy + y };
  }
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: cx + x * cos - y * sin,
    y: cy + x * sin + y * cos,
  };
}

/**
 * Evaluates Catmull-Rom cubic Bezier splines into dense sub-pixel polyline points.
 * Emitting evaluated cubic points via `lineTo` gives identical C1 smoothness across all browsers
 * and headless Canvas2D engines without depending on native `bezierCurveTo`.
 */
export function evaluateCatmullRom(
  points: readonly Point2D[],
  options: { tension?: number; subdivisions?: number } = {},
): Point2D[] {
  const n = points.length;
  if (n <= 2) return points.map((p) => ({ x: p.x, y: p.y }));

  const { tension = 1, subdivisions = 10 } = options;
  const k = tension / 6;
  const out: Point2D[] = [{ x: points[0].x, y: points[0].y }];

  for (let i = 0; i < n - 1; i++) {
    const p0 =
      i === 0 ? { x: 2 * points[0].x - points[1].x, y: 2 * points[0].y - points[1].y } : points[i - 1];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 =
      i + 2 < n
        ? points[i + 2]
        : { x: 2 * points[n - 1].x - points[n - 2].x, y: 2 * points[n - 1].y - points[n - 2].y };

    const cp1x = p1.x + (p2.x - p0.x) * k;
    const cp1y = p1.y + (p2.y - p0.y) * k;
    const cp2x = p2.x - (p3.x - p1.x) * k;
    const cp2y = p2.y - (p3.y - p1.y) * k;

    for (let s = 1; s <= subdivisions; s++) {
      const t = s / subdivisions;
      const inv = 1 - t;
      const inv2 = inv * inv;
      const t2 = t * t;
      const b0 = inv2 * inv;
      const b1 = 3 * inv2 * t;
      const b2 = 3 * inv * t2;
      const b3 = t2 * t;

      out.push({
        x: b0 * p1.x + b1 * cp1x + b2 * cp2x + b3 * p2.x,
        y: b0 * p1.y + b1 * cp1y + b2 * cp2y + b3 * p2.y,
      });
    }
  }

  return out;
}

/** Traces evaluated Catmull-Rom smooth curve points onto a Canvas2D context. */
export function traceCatmullRom(
  ctx: CanvasLike2D,
  points: readonly Point2D[],
  options: { moveToFirst?: boolean; tension?: number; subdivisions?: number } = {},
): void {
  const { moveToFirst = true, tension = 1, subdivisions = 10 } = options;
  const smooth = evaluateCatmullRom(points, { tension, subdivisions });
  if (smooth.length === 0) return;

  if (moveToFirst) {
    ctx.moveTo(smooth[0].x, smooth[0].y);
  } else {
    ctx.lineTo(smooth[0].x, smooth[0].y);
  }

  for (let i = 1; i < smooth.length; i++) {
    ctx.lineTo(smooth[i].x, smooth[i].y);
  }
}

/** Traces a closed band bounded by `topPoints` (left->right) and `bottomPoints` (left->right). */
export function traceClosedBand(
  ctx: CanvasLike2D,
  topPoints: readonly Point2D[],
  bottomPoints: readonly Point2D[],
): void {
  if (topPoints.length === 0 || bottomPoints.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(topPoints[0].x, topPoints[0].y);
  for (let i = 1; i < topPoints.length; i++) {
    ctx.lineTo(topPoints[i].x, topPoints[i].y);
  }
  for (let i = bottomPoints.length - 1; i >= 0; i--) {
    ctx.lineTo(bottomPoints[i].x, bottomPoints[i].y);
  }
  ctx.closePath();
}

/** Computes directional gradient endpoints covering the full canvas for any angle in degrees. */
export function angleGradientCoords(
  width: number,
  height: number,
  angleDeg: number,
): { x0: number; y0: number; x1: number; y1: number } {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  const dx = Math.cos(rad);
  const dy = Math.sin(rad);
  const cx = width * 0.5;
  const cy = height * 0.5;
  const halfProj = (Math.abs(width * dx) + Math.abs(height * dy)) * 0.5;
  return {
    x0: cx - dx * halfProj,
    y0: cy - dy * halfProj,
    x1: cx + dx * halfProj,
    y1: cy + dy * halfProj,
  };
}

/** Paints solid, linear, or radial gradient background covering the exact canvas. */
export function paintBackground(
  ctx: CanvasLike2D,
  bg: BackgroundSettings,
  width: number,
  height: number,
): void {
  if (bg.mode === 'solid') {
    ctx.fillStyle = bg.primary;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  if (bg.mode === 'radial') {
    const rad = ((bg.angle - 90) * Math.PI) / 180;
    const fx = width * (0.5 + Math.cos(rad) * 0.14);
    const fy = height * (0.45 + Math.sin(rad) * 0.14);
    const radius = Math.hypot(width, height) * 0.62;
    const rGrad = ctx.createRadialGradient(fx, fy, 0, width * 0.5, height * 0.5, radius);
    rGrad.addColorStop(0, bg.primary);
    rGrad.addColorStop(1, bg.secondary);
    ctx.fillStyle = rGrad;
    ctx.fillRect(0, 0, width, height);
    return;
  }

  const { x0, y0, x1, y1 } = angleGradientCoords(width, height, bg.angle);
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  grad.addColorStop(0, bg.primary);
  grad.addColorStop(1, bg.secondary);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);
}

/** Builds smooth rounded-rectangle / stadium capsule vertices centered around (cx, cy). */
export function buildRoundedRectPoints(
  cx: number,
  cy: number,
  w: number,
  h: number,
  radius: number,
  arcSegments = 20,
): Point2D[] {
  const maxR = Math.min(w, h) * 0.5;
  const r = Math.max(0, Math.min(radius, maxR));
  if (r <= 0.5) {
    const hw = w * 0.5;
    const hh = h * 0.5;
    return [
      { x: cx - hw, y: cy - hh },
      { x: cx + hw, y: cy - hh },
      { x: cx + hw, y: cy + hh },
      { x: cx - hw, y: cy + hh },
    ];
  }

  const hw = w * 0.5;
  const hh = h * 0.5;
  const corners = [
    { x: cx + hw - r, y: cy - hh + r, start: -Math.PI * 0.5, end: 0 },
    { x: cx + hw - r, y: cy + hh - r, start: 0, end: Math.PI * 0.5 },
    { x: cx - hw + r, y: cy + hh - r, start: Math.PI * 0.5, end: Math.PI },
    { x: cx - hw + r, y: cy - hh + r, start: Math.PI, end: Math.PI * 1.5 },
  ];

  const pts: Point2D[] = [];
  for (const c of corners) {
    for (let s = 0; s <= arcSegments; s++) {
      const a = c.start + ((c.end - c.start) * s) / arcSegments;
      pts.push({
        x: c.x + Math.cos(a) * r,
        y: c.y + Math.sin(a) * r,
      });
    }
  }
  return pts;
}

/** Computes expanded drawing span for a rotated canvas of size (width, height). */
export function rotatedSpan(width: number, height: number, rotationDeg: number): {
  spanW: number;
  spanH: number;
} {
  const rad = (rotationDeg * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  return {
    spanW: width * c + height * s,
    spanH: width * s + height * c,
  };
}
