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

describe('rotación', () => {
  it('normaliza ángulos y gira puntos', async () => {
    const { normalizeAngle, rotatePoint } = await import('./geometry');
    expect(normalizeAngle(270)).toBe(-90);
    expect(normalizeAngle(-190)).toBe(170);
    const p = rotatePoint({ x: 10, y: 0 }, { x: 0, y: 0 }, 90);
    expect(p.x).toBeCloseTo(0);
    expect(p.y).toBeCloseTo(10);
  });

  it('el recuadro de un elemento girado 90° intercambia ancho y alto', async () => {
    const { rotatedBounds } = await import('./geometry');
    const b = rotatedBounds({ x: 0, y: 0, w: 100, h: 50 }, 90);
    expect(b.w).toBeCloseTo(50);
    expect(b.h).toBeCloseTo(100);
    expect(b.x).toBeCloseTo(25);
    expect(b.y).toBeCloseTo(-25);
  });

  it('girar alrededor de otro punto mueve el centro', async () => {
    const { rotateAround } = await import('./geometry');
    const r = rotateAround({ x: 90, y: -10, w: 20, h: 20, rotation: 0 }, { x: 0, y: 0 }, 90);
    expect(r.positionX).toBeCloseTo(-10);
    expect(r.positionY).toBeCloseTo(90);
    expect(r.rotation).toBe(90);
  });

  it('redimensionar un elemento girado deja fijo el lado opuesto', async () => {
    const { resizeRotated, rotatePoint } = await import('./geometry');
    const start = { x: 0, y: 0, w: 100, h: 50 };
    // Girado 90°: estirar hacia la "derecha local" es estirar hacia abajo en el lienzo.
    const r = resizeRotated(start, 90, 'e', 0, 40, false);
    expect(r.w).toBeCloseTo(140);
    expect(r.h).toBeCloseTo(50);
    // El borde oeste (local) no se movió: su punto medio queda donde estaba.
    const westBefore = rotatePoint({ x: 0, y: 25 }, { x: 50, y: 25 }, 90);
    const westAfter = rotatePoint({ x: r.x, y: r.y + r.h / 2 }, { x: r.x + r.w / 2, y: r.y + r.h / 2 }, 90);
    expect(westAfter.x).toBeCloseTo(westBefore.x);
    expect(westAfter.y).toBeCloseTo(westBefore.y);
  });
});
