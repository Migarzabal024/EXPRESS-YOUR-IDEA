import type { CanvasElement } from '@eyi/core';
import type { View } from './model';

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;

export const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export function screenToWorld(p: Point, view: View): Point {
  return { x: (p.x - view.x) / view.zoom, y: (p.y - view.y) / view.zoom };
}

export function worldToScreen(p: Point, view: View): Point {
  return { x: p.x * view.zoom + view.x, y: p.y * view.zoom + view.y };
}

/** Cambia el zoom manteniendo fijo el punto de pantalla `anchor`. */
export function zoomAt(view: View, nextZoom: number, anchor: Point): View {
  const zoom = clampZoom(nextZoom);
  const world = screenToWorld(anchor, view);
  return { zoom, x: anchor.x - world.x * zoom, y: anchor.y - world.y * zoom };
}

export function elementRect(el: Pick<CanvasElement, 'positionX' | 'positionY' | 'width' | 'height'>): Rect {
  return { x: el.positionX, y: el.positionY, w: el.width, h: el.height };
}

export function rectFromPoints(a: Point, b: Point): Rect {
  return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;
}

export function unionRect(rects: Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const r of rects) {
    x1 = Math.min(x1, r.x);
    y1 = Math.min(y1, r.y);
    x2 = Math.max(x2, r.x + r.w);
    y2 = Math.max(y2, r.y + r.h);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

export const center = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/**
 * Punto donde el segmento que sale del centro de `r` hacia `toward` cruza el borde
 * del rectángulo (o de la elipse inscrita). Así las flechas empiezan y terminan
 * en el borde de cada figura y no en su centro.
 */
export function edgePoint(r: Rect, toward: Point, outline: boolean | 'rect' | 'ellipse' | 'diamond' = false, gap = 0): Point {
  const ellipse = outline === true || outline === 'ellipse';
  const c = center(r);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (dx === 0 && dy === 0) return c;
  const hw = r.w / 2 + gap;
  const hh = r.h / 2 + gap;
  let t: number;
  if (ellipse) {
    t = 1 / Math.sqrt((dx * dx) / (hw * hw || 1) + (dy * dy) / (hh * hh || 1));
  } else if (outline === 'diamond') {
    t = 1 / (Math.abs(dx) / (hw || 1) + Math.abs(dy) / (hh || 1));
  } else {
    const tx = dx !== 0 ? hw / Math.abs(dx) : Infinity;
    const ty = dy !== 0 ? hh / Math.abs(dy) : Infinity;
    t = Math.min(tx, ty);
  }
  return { x: c.x + dx * t, y: c.y + dy * t };
}

/** Puntos de una punta de flecha triangular en `tip`, apuntando desde `from`. */
export function arrowHead(from: Point, tip: Point, size: number): Point[] {
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const spread = Math.PI / 7;
  return [
    tip,
    { x: tip.x - size * Math.cos(angle - spread), y: tip.y - size * Math.sin(angle - spread) },
    { x: tip.x - size * Math.cos(angle + spread), y: tip.y - size * Math.sin(angle + spread) },
  ];
}

/** Trazo suavizado (curvas cuadráticas por los puntos medios) a partir de [x0,y0,x1,y1,...]. */
export function smoothPath(points: number[], sx = 1, sy = 1): string {
  const n = Math.floor(points.length / 2);
  if (n === 0) return '';
  const X = (i: number) => points[i * 2]! * sx;
  const Y = (i: number) => points[i * 2 + 1]! * sy;
  if (n === 1) return `M${X(0)} ${Y(0)} l0.01 0`;
  if (n === 2) return `M${X(0)} ${Y(0)} L${X(1)} ${Y(1)}`;
  let d = `M${X(0)} ${Y(0)}`;
  for (let i = 1; i < n - 1; i++) {
    const mx = (X(i) + X(i + 1)) / 2;
    const my = (Y(i) + Y(i + 1)) / 2;
    d += ` Q${X(i)} ${Y(i)} ${mx} ${my}`;
  }
  d += ` L${X(n - 1)} ${Y(n - 1)}`;
  return d;
}

/**
 * Convierte puntos absolutos del lienzo en un recuadro y puntos relativos a él,
 * con un margen para que el grosor del trazo no quede cortado.
 */
export function normalizeStroke(points: number[], margin: number): { rect: Rect; points: number[] } {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (let i = 0; i < points.length; i += 2) {
    x1 = Math.min(x1, points[i]!);
    y1 = Math.min(y1, points[i + 1]!);
    x2 = Math.max(x2, points[i]!);
    y2 = Math.max(y2, points[i + 1]!);
  }
  const rect = { x: x1 - margin, y: y1 - margin, w: x2 - x1 + margin * 2, h: y2 - y1 + margin * 2 };
  const rel = points.map((v, i) => Math.round((v - (i % 2 === 0 ? rect.x : rect.y)) * 10) / 10);
  return { rect, points: rel };
}

/** Quita puntos demasiado cercanos para que los trazos no pesen de más. */
export function simplify(points: number[], minDist: number): number[] {
  if (points.length <= 4) return points;
  const out = [points[0]!, points[1]!];
  for (let i = 2; i < points.length - 2; i += 2) {
    const dx = points[i]! - out[out.length - 2]!;
    const dy = points[i + 1]! - out[out.length - 1]!;
    if (dx * dx + dy * dy >= minDist * minDist) out.push(points[i]!, points[i + 1]!);
  }
  out.push(points[points.length - 2]!, points[points.length - 1]!);
  return out;
}

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

/** Nuevo recuadro al arrastrar una manija de redimensionado. */
export function resizeRect(start: Rect, handle: Handle, dx: number, dy: number, keepRatio: boolean, min = 16): Rect {
  let { x, y, w, h } = start;
  if (handle.includes('e')) w = start.w + dx;
  if (handle.includes('w')) {
    w = start.w - dx;
    x = start.x + dx;
  }
  if (handle.includes('s')) h = start.h + dy;
  if (handle.includes('n')) {
    h = start.h - dy;
    y = start.y + dy;
  }
  if (keepRatio && start.w > 0 && start.h > 0) {
    const ratio = start.w / start.h;
    if (handle === 'n' || handle === 's') w = h * ratio;
    else if (handle === 'e' || handle === 'w') h = w / ratio;
    else if (Math.abs(w / start.w) > Math.abs(h / start.h)) h = w / ratio;
    else w = h * ratio;
    if (handle.includes('w')) x = start.x + start.w - w;
    if (handle.includes('n')) y = start.y + start.h - h;
    if (handle === 'n' || handle === 's') x = start.x + (start.w - w) / 2;
    if (handle === 'e' || handle === 'w') y = start.y + (start.h - h) / 2;
  }
  if (w < min) {
    if (handle.includes('w')) x -= min - w;
    w = min;
  }
  if (h < min) {
    if (handle.includes('n')) y -= min - h;
    h = min;
  }
  return { x, y, w, h };
}

// ---------- Rotación ----------

const RAD = Math.PI / 180;

/** Ángulo en el rango (-180, 180], redondeado a décimas. */
export function normalizeAngle(deg: number): number {
  let a = ((deg % 360) + 360) % 360;
  if (a > 180) a -= 360;
  return Math.round(a * 10) / 10;
}

export function rotatePoint(p: Point, pivot: Point, deg: number): Point {
  if (!deg) return p;
  const c = Math.cos(deg * RAD);
  const s = Math.sin(deg * RAD);
  const dx = p.x - pivot.x;
  const dy = p.y - pivot.y;
  return { x: pivot.x + dx * c - dy * s, y: pivot.y + dx * s + dy * c };
}

/** Recuadro alineado a los ejes que ocupa un rectángulo girado `deg` grados sobre su centro. */
export function rotatedBounds(r: Rect, deg: number): Rect {
  if (!deg) return r;
  const c = center(r);
  const corners = [
    { x: r.x, y: r.y },
    { x: r.x + r.w, y: r.y },
    { x: r.x + r.w, y: r.y + r.h },
    { x: r.x, y: r.y + r.h },
  ].map((p) => rotatePoint(p, c, deg));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export function elementBounds(el: Pick<CanvasElement, 'positionX' | 'positionY' | 'width' | 'height' | 'rotation'>): Rect {
  return rotatedBounds(elementRect(el), el.rotation ?? 0);
}

/**
 * Gira un elemento alrededor de `pivot`: su centro se mueve y su ángulo aumenta `delta`.
 * Con el pivote en el propio centro, solo cambia el ángulo.
 */
export function rotateAround(
  origin: { x: number; y: number; w: number; h: number; rotation: number },
  pivot: Point,
  delta: number,
): { positionX: number; positionY: number; rotation: number } {
  const c = rotatePoint({ x: origin.x + origin.w / 2, y: origin.y + origin.h / 2 }, pivot, delta);
  return {
    positionX: Math.round((c.x - origin.w / 2) * 10) / 10,
    positionY: Math.round((c.y - origin.h / 2) * 10) / 10,
    rotation: normalizeAngle(origin.rotation + delta),
  };
}

/**
 * Redimensiona un elemento girado: el desplazamiento del puntero se interpreta en los ejes
 * propios del elemento y el lado opuesto a la manija queda fijo en el lienzo.
 */
export function resizeRotated(start: Rect, rotation: number, handle: Handle, dx: number, dy: number, keepRatio: boolean, min = 16): Rect {
  if (!rotation) return resizeRect(start, handle, dx, dy, keepRatio, min);
  const local = rotatePoint({ x: dx, y: dy }, { x: 0, y: 0 }, -rotation);
  const r = resizeRect({ x: 0, y: 0, w: start.w, h: start.h }, handle, local.x, local.y, keepRatio, min);
  // Desplazamiento del centro en ejes locales, llevado al lienzo.
  const shift = rotatePoint({ x: r.x + r.w / 2 - start.w / 2, y: r.y + r.h / 2 - start.h / 2 }, { x: 0, y: 0 }, rotation);
  const c = { x: start.x + start.w / 2 + shift.x, y: start.y + start.h / 2 + shift.y };
  return { x: c.x - r.w / 2, y: c.y - r.h / 2, w: r.w, h: r.h };
}

/** Ángulo (en grados) desde `pivot` hasta `p`, con 0° hacia arriba. */
export function angleFrom(pivot: Point, p: Point): number {
  return Math.atan2(p.y - pivot.y, p.x - pivot.x) / RAD + 90;
}
