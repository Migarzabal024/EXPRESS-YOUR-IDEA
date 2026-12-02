import { existsSync } from 'node:fs';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { basename, extname, isAbsolute } from 'node:path';
import { protocol } from 'electron';
import { z } from 'zod';
import { ASSET_FORMATS, MEDIA_SCHEME, newId, type PlayerTrack } from '@eyi/core';
import { fileResponse } from './asset-protocol';
import { logError } from './logger';

/**
 * Lista del reproductor: audios de la computadora que la persona eligió con el selector de
 * archivos. Se guarda en `reproductor.json` (carpeta de datos de la app). Los archivos no se
 * copian ni se mueven. La interfaz solo conoce un id por pista: nunca ve rutas del disco ni puede
 * pedir otro archivo que no esté en esta lista.
 */
const StoredSchema = z.object({
  version: z.literal(1),
  tracks: z.array(z.object({ id: z.string().min(1), path: z.string().min(1) })).max(5000),
});

interface StoredTrack {
  id: string;
  path: string;
}

export const MAX_TRACKS = 2000;

function isAudioPath(path: string): boolean {
  const ext = extname(path).slice(1).toLowerCase();
  return isAbsolute(path) && ASSET_FORMATS[ext]?.kind === 'audio';
}

export class AudioLibrary {
  private tracks: StoredTrack[] = [];

  constructor(private readonly file: string) {}

  async load(): Promise<void> {
    try {
      const parsed = StoredSchema.safeParse(JSON.parse(await readFile(this.file, 'utf8')));
      // Solo se aceptan rutas absolutas a archivos de audio, aunque el archivo se haya editado a mano.
      if (parsed.success) this.tracks = parsed.data.tracks.filter((t) => isAudioPath(t.path));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') logError('reproductor: no se pudo leer la lista', err);
    }
  }

  list(): PlayerTrack[] {
    return this.tracks.map((t) => {
      const ext = extname(t.path).slice(1).toLowerCase();
      return { id: t.id, name: basename(t.path, extname(t.path)), ext, missing: !existsSync(t.path) };
    });
  }

  /** Suma archivos (sin repetir los que ya están). Devuelve cuántos se sumaron. */
  async add(paths: string[]): Promise<number> {
    const known = new Set(this.tracks.map((t) => t.path.toLowerCase()));
    let added = 0;
    for (const path of paths) {
      if (this.tracks.length >= MAX_TRACKS) break;
      if (!isAudioPath(path) || known.has(path.toLowerCase())) continue;
      this.tracks.push({ id: newId(), path });
      known.add(path.toLowerCase());
      added += 1;
    }
    if (added) await this.save();
    return added;
  }

  async remove(id: string): Promise<void> {
    const before = this.tracks.length;
    this.tracks = this.tracks.filter((t) => t.id !== id);
    if (this.tracks.length !== before) await this.save();
  }

  /** Reordena según los ids recibidos; los que falten quedan al final en su orden. */
  async reorder(ids: string[]): Promise<void> {
    const byId = new Map(this.tracks.map((t) => [t.id, t]));
    const ordered = ids.map((id) => byId.get(id)).filter((t): t is StoredTrack => !!t);
    const rest = this.tracks.filter((t) => !ids.includes(t.id));
    this.tracks = [...new Set([...ordered, ...rest])];
    await this.save();
  }

  pathOf(id: string): string | undefined {
    return this.tracks.find((t) => t.id === id)?.path;
  }

  private async save(): Promise<void> {
    // Escritura atómica: primero a un archivo temporal y después se reemplaza.
    const tmp = `${this.file}.tmp`;
    await writeFile(tmp, JSON.stringify({ version: 1, tracks: this.tracks }, null, 2), 'utf8');
    await rename(tmp, this.file);
  }
}

/** Sirve eyi-media://track/<id> con el archivo de esa pista (con Range para adelantar). */
export function handleMediaProtocol(library: AudioLibrary): void {
  protocol.handle(MEDIA_SCHEME, async (request) => {
    let url: URL;
    try {
      url = new URL(request.url);
    } catch {
      return new Response('No encontrado', { status: 404 });
    }
    const id = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
    const path = url.hostname === 'track' ? library.pathOf(id) : undefined;
    if (!path) return new Response('No encontrado', { status: 404 });
    const ext = extname(path).slice(1).toLowerCase();
    return fileResponse(request, path, ASSET_FORMATS[ext]?.mime ?? 'application/octet-stream');
  });
}
