import { z } from 'zod';
import { CanvasElementSchema, ConnectionSchema, type Asset, type CanvasElement, type Connection } from './canvas';

/**
 * Contenido completo del lienzo de un espacio de trabajo: lo que el editor
 * carga al abrirlo y guarda (de forma automática) mientras se trabaja.
 */
export const CanvasViewSchema = z.object({
  zoom: z.number().min(0.05).max(10),
  offsetX: z.number(),
  offsetY: z.number(),
});
export type CanvasView = z.infer<typeof CanvasViewSchema>;

export const CanvasDocSchema = z.object({
  elements: z.array(CanvasElementSchema).max(50_000),
  connections: z.array(ConnectionSchema).max(50_000),
  viewport: CanvasViewSchema.nullable(),
});
export interface CanvasDoc {
  elements: CanvasElement[];
  connections: Connection[];
  viewport: CanvasView | null;
}

// ---------- Recursos importables ----------

export type AssetKind = 'image' | 'audio';

interface AssetFormat {
  mime: string;
  kind: AssetKind;
}

/** Formatos que se pueden importar, por extensión. */
export const ASSET_FORMATS: Record<string, AssetFormat> = {
  png: { mime: 'image/png', kind: 'image' },
  jpg: { mime: 'image/jpeg', kind: 'image' },
  jpeg: { mime: 'image/jpeg', kind: 'image' },
  gif: { mime: 'image/gif', kind: 'image' },
  webp: { mime: 'image/webp', kind: 'image' },
  bmp: { mime: 'image/bmp', kind: 'image' },
  mp3: { mime: 'audio/mpeg', kind: 'audio' },
  wav: { mime: 'audio/wav', kind: 'audio' },
  ogg: { mime: 'audio/ogg', kind: 'audio' },
  oga: { mime: 'audio/ogg', kind: 'audio' },
  opus: { mime: 'audio/ogg', kind: 'audio' },
  m4a: { mime: 'audio/mp4', kind: 'audio' },
  aac: { mime: 'audio/aac', kind: 'audio' },
  flac: { mime: 'audio/flac', kind: 'audio' },
  weba: { mime: 'audio/webm', kind: 'audio' },
};

/** Tamaño máximo por archivo, en bytes. */
export const ASSET_MAX_BYTES: Record<AssetKind, number> = {
  image: 40 * 1024 * 1024,
  audio: 300 * 1024 * 1024,
};

export const ASSET_FOLDERS: Record<AssetKind, string> = {
  image: 'assets/images',
  audio: 'assets/audio',
};

export function extensionOf(fileName: string): string {
  const m = /\.([a-z0-9]+)$/i.exec(fileName);
  return m ? m[1]!.toLowerCase() : '';
}

export function assetFormatOf(fileName: string): (AssetFormat & { ext: string }) | null {
  const ext = extensionOf(fileName);
  const format = ASSET_FORMATS[ext];
  return format ? { ...format, ext } : null;
}

export function extensionsFor(kind: AssetKind): string[] {
  return Object.entries(ASSET_FORMATS)
    .filter(([, f]) => f.kind === kind)
    .map(([ext]) => ext);
}

export function assetKindOf(asset: Pick<Asset, 'mimeType'>): AssetKind | 'document' {
  if (asset.mimeType.startsWith('image/')) return 'image';
  if (asset.mimeType.startsWith('audio/')) return 'audio';
  return 'document';
}
