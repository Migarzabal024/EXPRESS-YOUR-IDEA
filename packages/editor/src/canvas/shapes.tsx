import type { ShapeKind } from './model';

/**
 * Catálogo de figuras para diagramas de flujo. Rectángulo y círculo se dibujan con un `div`
 * (borde de CSS); el resto, con un trazado SVG que se ajusta al tamaño del elemento.
 */

export interface ShapeOutline {
  /** Contorno con relleno. */
  outline: string;
  /** Líneas interiores sin relleno (caras del prisma, tapa del cilindro). */
  details?: string;
}

export interface ShapeDef {
  kind: ShapeKind;
  name: string;
  /** Uso habitual en un diagrama de flujo (se muestra como ayuda). */
  hint: string;
  size: { w: number; h: number };
  /** Margen interior del texto, en % del tamaño: arriba, derecha, abajo, izquierda. */
  textInset: [number, number, number, number];
  /** null = se dibuja con CSS (rectángulo y círculo). */
  path: ((w: number, h: number) => ShapeOutline) | null;
}

const pts = (list: [number, number][]) => `M${list.map(([x, y]) => `${r(x)} ${r(y)}`).join(' L')} Z`;
const r = (n: number) => Math.round(n * 10) / 10;

function star(w: number, h: number): string {
  const out: [number, number][] = [];
  for (let i = 0; i < 10; i++) {
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? 0.5 : 0.21;
    out.push([w / 2 + Math.cos(angle) * w * rad, h * 0.53 + Math.sin(angle) * h * rad * 1.05]);
  }
  return pts(out);
}

export const SHAPES: ShapeDef[] = [
  { kind: 'rect', name: 'Rectángulo', hint: 'Proceso o paso', size: { w: 180, h: 110 }, textInset: [8, 8, 8, 8], path: null },
  {
    kind: 'rounded',
    name: 'Terminal',
    hint: 'Inicio o fin',
    size: { w: 180, h: 80 },
    textInset: [8, 14, 8, 14],
    path: (w, h) => {
      const rr = Math.min(h / 2, w / 2);
      return { outline: `M${rr} 0 H${w - rr} A${rr} ${rr} 0 0 1 ${w - rr} ${h} H${rr} A${rr} ${rr} 0 0 1 ${rr} 0 Z` };
    },
  },
  { kind: 'ellipse', name: 'Círculo', hint: 'Conector o idea central', size: { w: 140, h: 140 }, textInset: [16, 14, 16, 14], path: null },
  {
    kind: 'diamond',
    name: 'Rombo',
    hint: 'Decisión (sí / no)',
    size: { w: 170, h: 130 },
    textInset: [25, 22, 25, 22],
    path: (w, h) => ({ outline: pts([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]) }),
  },
  {
    kind: 'parallelogram',
    name: 'Paralelogramo',
    hint: 'Entrada o salida de datos',
    size: { w: 190, h: 100 },
    textInset: [10, 22, 10, 22],
    path: (w, h) => {
      const k = Math.min(w * 0.22, h * 0.6);
      return { outline: pts([[k, 0], [w, 0], [w - k, h], [0, h]]) };
    },
  },
  {
    kind: 'triangle',
    name: 'Triángulo',
    hint: 'Advertencia o jerarquía',
    size: { w: 150, h: 130 },
    textInset: [42, 24, 6, 24],
    path: (w, h) => ({ outline: pts([[w / 2, 0], [w, h], [0, h]]) }),
  },
  {
    kind: 'hexagon',
    name: 'Hexágono',
    hint: 'Preparación',
    size: { w: 180, h: 110 },
    textInset: [10, 20, 10, 20],
    path: (w, h) => {
      const k = Math.min(w * 0.22, h * 0.5);
      return { outline: pts([[k, 0], [w - k, 0], [w, h / 2], [w - k, h], [k, h], [0, h / 2]]) };
    },
  },
  {
    kind: 'cylinder',
    name: 'Cilindro',
    hint: 'Base de datos o archivo',
    size: { w: 140, h: 150 },
    textInset: [24, 10, 12, 10],
    path: (w, h) => {
      const ry = Math.min(h * 0.12, w * 0.25);
      return {
        outline: `M0 ${ry} A${w / 2} ${ry} 0 0 1 ${w} ${ry} V${h - ry} A${w / 2} ${ry} 0 0 1 0 ${h - ry} Z`,
        details: `M0 ${ry} A${w / 2} ${ry} 0 0 0 ${w} ${ry}`,
      };
    },
  },
  {
    kind: 'document',
    name: 'Documento',
    hint: 'Documento o informe',
    size: { w: 170, h: 120 },
    textInset: [8, 10, 22, 10],
    path: (w, h) => ({
      outline: `M0 0 H${w} V${r(h * 0.84)} C${r(w * 0.72)} ${r(h * 0.66)} ${r(w * 0.3)} ${r(h * 1.04)} 0 ${r(h * 0.86)} Z`,
    }),
  },
  {
    kind: 'cube',
    name: 'Prisma',
    hint: 'Bloque, módulo o sistema',
    size: { w: 160, h: 130 },
    textInset: [24, 22, 8, 8],
    path: (w, h) => {
      const d = Math.min(w, h) * 0.2;
      return {
        outline: pts([[0, d], [d, 0], [w, 0], [w, h - d], [w - d, h], [0, h]]),
        details: `M0 ${r(d)} H${r(w - d)} L${w} 0 M${r(w - d)} ${r(d)} V${h}`,
      };
    },
  },
  {
    kind: 'star',
    name: 'Estrella',
    hint: 'Algo importante',
    size: { w: 150, h: 150 },
    textInset: [36, 30, 30, 30],
    path: (w, h) => ({ outline: star(w, h) }),
  },
  {
    kind: 'blockArrow',
    name: 'Flecha gruesa',
    hint: 'Dirección o avance',
    size: { w: 190, h: 100 },
    textInset: [30, 32, 30, 6],
    path: (w, h) => {
      const head = Math.min(w * 0.38, h * 0.9);
      return { outline: pts([[0, h * 0.28], [w - head, h * 0.28], [w - head, 0], [w, h / 2], [w - head, h], [w - head, h * 0.72], [0, h * 0.72]]) };
    },
  },
];

export function shapeDef(kind: ShapeKind | undefined): ShapeDef {
  return SHAPES.find((s) => s.kind === kind) ?? SHAPES[0]!;
}

/** Ícono pequeño de una figura, para los selectores. */
export function ShapeIcon({ kind, size = 22 }: { kind: ShapeKind; size?: number }) {
  const w = size;
  const h = Math.round(size * 0.78);
  const def = shapeDef(kind);
  const common = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' as const };
  return (
    <svg width={w} height={size} viewBox={`-2 -2 ${w + 4} ${size + 4}`} aria-hidden>
      <g transform={`translate(0 ${(size - h) / 2})`}>
        {kind === 'rect' && <rect x={0} y={0} width={w} height={h} rx={2} {...common} />}
        {kind === 'ellipse' && <ellipse cx={w / 2} cy={h / 2} rx={h / 2} ry={h / 2} {...common} />}
        {def.path && (
          <>
            <path d={def.path(w, h).outline} {...common} />
            {def.path(w, h).details && <path d={def.path(w, h).details} {...common} />}
          </>
        )}
      </g>
    </svg>
  );
}
