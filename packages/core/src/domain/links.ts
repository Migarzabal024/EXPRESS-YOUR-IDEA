/**
 * Hipervínculos a páginas web. Solo se aceptan direcciones http y https: así un link guardado en
 * un proyecto (aunque el archivo se haya modificado fuera de la app) nunca puede abrir un
 * programa ni un archivo de la computadora.
 */
export const MAX_URL_LENGTH = 2048;

/**
 * Devuelve la dirección lista para abrir, o null si no es una página web válida.
 * «ejemplo.com» o «www.ejemplo.com/ruta» se completan con https://.
 */
export function normalizeWebUrl(input: string | null | undefined): string | null {
  const raw = (input ?? '').trim();
  if (!raw || raw.length > MAX_URL_LENGTH || /\s/.test(raw)) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  // «localhost:3000» parece un esquema pero no lo es.
  const candidate = hasScheme && !/^[^/:]+:\d+(\/|$)/.test(raw) ? raw : `https://${raw.replace(/^\/+/, '')}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname || (!url.hostname.includes('.') && url.hostname !== 'localhost')) return null;
  if (url.username || url.password) return null;
  return url.href;
}

/** Texto corto para mostrar un link: el sitio sin «www.». */
export function linkLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
