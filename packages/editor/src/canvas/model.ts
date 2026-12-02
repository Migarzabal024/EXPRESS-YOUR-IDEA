import type { CanvasElement, Connection } from '@eyi/core';

/**
 * Modelo del lienzo en el editor. Los elementos usan el CanvasElement del dominio;
 * sus propiedades específicas viven en `properties` (ver tipos de abajo).
 */

export type ToolId =
  | 'select'
  | 'hand'
  | 'text'
  | 'note'
  | 'rect'
  | 'ellipse'
  | 'shape'
  | 'arrow'
  | 'pen'
  | 'highlighter';

export type ShapeKind =
  | 'rect'
  | 'rounded'
  | 'ellipse'
  | 'diamond'
  | 'parallelogram'
  | 'triangle'
  | 'hexagon'
  | 'cylinder'
  | 'document'
  | 'cube'
  | 'star'
  | 'blockArrow'
  | 'arrow';

/** 'ink' = color de tinta del tema (oscuro en tema claro, claro en tema oscuro). */
export type ColorValue = string;

export interface TextProps {
  html?: string;
  plainText?: string;
  color?: ColorValue;
  fontSize?: number;
  /** Id de la tipografía (ver FONTS). */
  fontFamily?: string;
  align?: 'left' | 'center' | 'right';
  /** Intensidad del texto, de 0.2 a 1 (1 = normal). */
  textOpacity?: number;
}

export interface NoteProps extends TextProps {
  fill?: string;
  /** Opacidad del fondo, de 0 a 1 (1 = opaco). Con menos, se ve lo que hay debajo. */
  fillOpacity?: number;
}

export interface ShapeProps extends TextProps {
  shape: ShapeKind;
  fill?: string;
  /** Opacidad del relleno, de 0 a 1. */
  fillOpacity?: number;
  stroke?: ColorValue;
  strokeWidth?: number;
  /** Solo flechas libres: extremos en coordenadas internas (vw × vh). */
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  vw?: number;
  vh?: number;
  dashed?: boolean;
}

export interface StrokeProps {
  /** Lista plana [x0, y0, x1, y1, ...] en coordenadas internas (vw × vh). */
  points: number[];
  vw: number;
  vh: number;
  color: ColorValue;
  width: number;
}

export interface MediaProps {
  assetId: string;
  relativePath: string;
  title: string;
  mimeType?: string;
}

export interface ConnectionProps {
  color?: ColorValue;
  dashed?: boolean;
  width?: number;
}

export interface Doc {
  elements: Record<string, CanvasElement>;
  connections: Record<string, Connection>;
}

export interface View {
  x: number;
  y: number;
  zoom: number;
}

export const EMPTY_DOC: Doc = { elements: {}, connections: {} };

// ---------- Paletas ----------

export const NOTE_COLORS = [
  { value: '#FFE58A', name: 'Amarillo' },
  { value: '#FFCFA3', name: 'Naranja' },
  { value: '#FFB8D2', name: 'Rosa' },
  { value: '#D9C6FF', name: 'Violeta' },
  { value: '#B6DBFF', name: 'Celeste' },
  { value: '#B8F0C6', name: 'Verde' },
  { value: '#E3E6EB', name: 'Gris' },
  { value: '#FFFFFF', name: 'Blanco' },
];

export const INK_COLORS = [
  { value: 'ink', name: 'Tinta' },
  { value: '#E5484D', name: 'Rojo' },
  { value: '#F76B15', name: 'Naranja' },
  { value: '#E2A400', name: 'Mostaza' },
  { value: '#30A46C', name: 'Verde' },
  { value: '#0090FF', name: 'Azul' },
  { value: '#8E4EC6', name: 'Violeta' },
  { value: '#8B8D98', name: 'Gris' },
];

export const FILL_COLORS = [{ value: 'none', name: 'Sin relleno' }, ...NOTE_COLORS];

export const HIGHLIGHTER_COLORS = [
  { value: '#FFD84D', name: 'Amarillo' },
  { value: '#7CE38B', name: 'Verde' },
  { value: '#FF8FC7', name: 'Rosa' },
  { value: '#7CC4FF', name: 'Celeste' },
  { value: '#FFB061', name: 'Naranja' },
];

export const PEN_WIDTHS = [2, 4, 8];

/**
 * Tipografías incluidas en la aplicación (funcionan sin internet). El id se guarda en
 * `properties.fontFamily`; si falta, se usa la primera.
 */
export const FONTS = [
  { id: 'moderna', name: 'Moderna', css: "'Bricolage Grotesque Variable', system-ui, sans-serif" },
  { id: 'sencilla', name: 'Sencilla', css: "'Inter Variable', system-ui, sans-serif" },
  { id: 'redondeada', name: 'Redondeada', css: "'Nunito Variable', system-ui, sans-serif" },
  { id: 'libro', name: 'Libro', css: "'Lora Variable', Georgia, serif" },
  { id: 'titular', name: 'Titular', css: "'Playfair Display Variable', Georgia, serif" },
  { id: 'condensada', name: 'Condensada', css: "'Oswald Variable', 'Arial Narrow', sans-serif" },
  { id: 'manuscrita', name: 'Manuscrita', css: "'Caveat Variable', 'Segoe Print', cursive" },
  { id: 'marcador', name: 'Marcador', css: "'Permanent Marker', 'Segoe Print', cursive" },
  { id: 'codigo', name: 'Código', css: "'JetBrains Mono Variable', Consolas, monospace" },
] as const;

export function fontCss(id: string | undefined): string {
  return (FONTS.find((f) => f.id === id) ?? FONTS[0]).css;
}
export const HIGHLIGHTER_WIDTHS = [12, 20, 32];
export const FONT_SIZES = [14, 18, 24, 32, 48];

const NOTE_SET = new Set(NOTE_COLORS.map((c) => c.value.toUpperCase()));

/**
 * Color CSS de un valor guardado. Los colores de nota se mezclan con el papel del tema
 * (`--note-mix`): en los temas oscuros se ven un poco más apagados y teñidos del tema, sin cambiar
 * lo que se guarda en el proyecto.
 */
/**
 * Tinta para el texto sobre un relleno: sobre el blanco (la hoja del tema) va la tinta del tema.
 * Con un relleno muy transparente se ve sobre todo el fondo del lienzo, así que también.
 */
export function inkOnFill(fill: ColorValue | undefined, opacity?: unknown): string {
  if (!fill || fill === 'none' || clampOpacity(opacity) < 0.6) return 'var(--ink)';
  return fill.toUpperCase() === '#FFFFFF' ? 'var(--ink)' : 'var(--note-ink)';
}

/** Opacidad válida (entre min y 1); sin valor, 1. */
export function clampOpacity(value: unknown, min = 0): number {
  const v = typeof value === 'number' && Number.isFinite(value) ? value : 1;
  return Math.min(1, Math.max(min, v));
}

/** Color de relleno con su opacidad: con menos de 100 % deja ver lo que hay debajo. */
export function fillCss(fill: ColorValue | undefined, opacity: unknown): string {
  const color = cssColor(fill ?? 'none');
  const o = clampOpacity(opacity);
  if (color === 'transparent' || o >= 1) return color;
  return `color-mix(in srgb, ${color} ${Math.round(o * 100)}%, transparent)`;
}

export function cssColor(value: ColorValue | undefined, fallback = 'var(--ink)'): string {
  if (!value || value === 'ink') return fallback;
  if (value === 'none') return 'transparent';
  // El blanco es «el color de la hoja»: en cada tema toma el color de sus paneles.
  if (value.toUpperCase() === '#FFFFFF') return 'var(--sheet)';
  if (NOTE_SET.has(value.toUpperCase())) return `color-mix(in srgb, ${value} var(--note-mix, 100%), var(--paper))`;
  return value;
}

/** Estilo con el que se crean los elementos nuevos de cada herramienta. */
export interface ToolStyle {
  noteFill: string;
  shapeFill: string;
  shapeStroke: ColorValue;
  textColor: ColorValue;
  fontSize: number;
  fontFamily: string;
  /** Figura que crea la herramienta «Formas». */
  shapeKind: ShapeKind;
  penColor: ColorValue;
  penWidth: number;
  highlighterColor: string;
  highlighterWidth: number;
  arrowColor: ColorValue;
}

export const DEFAULT_TOOL_STYLE: ToolStyle = {
  noteFill: '#FFE58A',
  shapeFill: '#FFFFFF',
  shapeStroke: 'ink',
  textColor: 'ink',
  fontSize: 18,
  fontFamily: 'moderna',
  shapeKind: 'diamond',
  penColor: 'ink',
  penWidth: 4,
  highlighterColor: '#FFD84D',
  highlighterWidth: 20,
  arrowColor: 'ink',
};

export function isTextual(el: CanvasElement): boolean {
  if (el.type === 'text' || el.type === 'note') return true;
  return el.type === 'shape' && (el.properties as unknown as ShapeProps).shape !== 'arrow';
}
