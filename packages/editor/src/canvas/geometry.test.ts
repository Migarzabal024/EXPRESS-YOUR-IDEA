import { describe, expect, it } from 'vitest';
import {
  edgePoint,
  normalizeStroke,
  resizeRect,
  screenToWorld,
  simplify,
  smoothPath,
  worldToScreen,
  zoomAt,
} from './geometry';

describe('vista', () => {
  it('convierte entre pantalla y lienzo', () => {
    const view = { x: 100, y: 50, zoom: 2 };
    expect(screenToWorld({ x: 300, y: 250 }, view)).toEqual({ x: 100, y: 100 });
    expect(worldToScreen({ x: 100, y: 100 }, view)).toEqual({ x: 300, y: 250 });
  });

  it('el zoom mantiene fijo el punto bajo el cursor y respeta los límites', () => {
    const view = { x: 0, y: 0, zoom: 1 };
    const next = zoomAt(view, 2, { x: 200, y: 100 });
    expect(worldToScreen(screenToWorld({ x: 200, y: 100 }, view), next)).toEqual({ x: 200, y: 100 });
    expect(zoomAt(view, 50, { x: 0, y: 0 }).zoom).toBe(4);
    expect(zoomAt(view, 0.001, { x: 0, y: 0 }).zoom).toBe(0.1);
  });
});

describe('flechas', () => {
  const r = { x: 0, y: 0, w: 100, h: 50 };
  it('salen del borde del rectángulo', () => {
    expect(edgePoint(r, { x: 500, y: 25 })).toEqual({ x: 100, y: 25 });
    expect(edgePoint(r, { x: 50, y: -300 })).toEqual({ x: 50, y: 0 });
  });
  it('y del borde de la elipse', () => {
    const p = edgePoint(r, { x: 500, y: 25 }, true);
    expect(p.x).toBeCloseTo(100);
    expect(p.y).toBeCloseTo(25);
  });
});

describe('trazos', () => {
  it('normaliza con margen y simplifica puntos cercanos', () => {
    const { rect, points } = normalizeStroke([10, 10, 30, 20], 2);
    expect(rect).toEqual({ x: 8, y: 8, w: 24, h: 14 });
    expect(points).toEqual([2, 2, 22, 12]);
    expect(simplify([0, 0, 0.5, 0, 1, 0, 10, 0, 20, 0], 3)).toEqual([0, 0, 10, 0, 20, 0]);
    expect(smoothPath([0, 0, 10, 10])).toBe('M0 0 L10 10');
  });
});

describe('redimensionar', () => {
  const start = { x: 0, y: 0, w: 100, h: 50 };
  it('desde la esquina inferior derecha', () => {
    expect(resizeRect(start, 'se', 20, 10, false)).toEqual({ x: 0, y: 0, w: 120, h: 60 });
  });
  it('desde la izquierda mueve el origen', () => {
    expect(resizeRect(start, 'w', 30, 0, false)).toEqual({ x: 30, y: 0, w: 70, h: 50 });
  });
  it('mantiene la proporción y un tamaño mínimo', () => {
    expect(resizeRect(start, 'se', 100, 0, true)).toEqual({ x: 0, y: 0, w: 200, h: 100 });
    expect(resizeRect(start, 'se', -500, -500, false).w).toBe(16);
  });
});
