import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { protocol } from 'electron';
import { ASSET_SCHEME, MEDIA_SCHEME, assetFormatOf } from '@eyi/core';

/**
 * Sirve las imágenes y los audios de cada proyecto a la interfaz con
 * direcciones del tipo eyi-asset://<idProyecto>/assets/images/<archivo>.
 * La interfaz nunca ve rutas del disco ni puede pedir archivos fuera de assets/.
 * Admite pedidos parciales (Range) para poder adelantar y retroceder los audios.
 */
export class AssetRoots {
  private readonly roots = new Map<string, string>();

  register(projectId: string, folderPath: string): void {
    this.roots.set(projectId.toLowerCase(), folderPath);
  }

  resolve(projectId: string): string | undefined {
    return this.roots.get(projectId.toLowerCase());
  }
}

/**
 * Debe llamarse una sola vez, antes de que la aplicación esté lista. Registra los esquemas de los
 * recursos de proyectos (eyi-asset) y del reproductor (eyi-media).
 */
export function registerAssetScheme(): void {
  const privileges = { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true };
  protocol.registerSchemesAsPrivileged([
    { scheme: ASSET_SCHEME, privileges },
    { scheme: MEDIA_SCHEME, privileges },
  ]);
}

const SAFE_PATH = /^assets\/(images|audio|documents)\/[^/\\]+$/;

export function handleAssetProtocol(roots: AssetRoots): void {
  protocol.handle(ASSET_SCHEME, async (request) => {
    const notFound = () => new Response('No encontrado', { status: 404 });
    let url: URL;
    try {
      url = new URL(request.url);
    } catch {
      return notFound();
    }
    const folder = roots.resolve(url.hostname);
    const rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if (!folder || !SAFE_PATH.test(rel) || rel.includes('..')) return notFound();

    return fileResponse(request, join(folder, ...rel.split('/')), assetFormatOf(rel)?.mime ?? 'application/octet-stream');
  });
}

/**
 * Respuesta con el contenido de un archivo, con soporte de pedidos parciales (Range) para poder
 * adelantar y retroceder audios. La usan los recursos de proyectos y el reproductor.
 */
export async function fileResponse(request: Request, file: string, mime: string): Promise<Response> {
  let size: number;
  try {
    size = (await stat(file)).size;
  } catch {
    return new Response('No encontrado', { status: 404 });
  }

  const headers: Record<string, string> = {
    'Content-Type': mime,
    'Accept-Ranges': 'bytes',
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': 'no-cache',
  };

  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') ?? '');
  if (range && size > 0) {
    let start = range[1] ? Number(range[1]) : NaN;
    let end = range[2] ? Number(range[2]) : size - 1;
    if (Number.isNaN(start)) {
      // "bytes=-500": los últimos 500 bytes.
      start = Math.max(0, size - end);
      end = size - 1;
    }
    end = Math.min(end, size - 1);
    if (start > end || start >= size) {
      return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
    }
    const body = Readable.toWeb(createReadStream(file, { start, end })) as ReadableStream;
    return new Response(body, {
      status: 206,
      headers: { ...headers, 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) },
    });
  }

  const body = Readable.toWeb(createReadStream(file)) as ReadableStream;
  return new Response(body, { status: 200, headers: { ...headers, 'Content-Length': String(size) } });
}
