/**
 * Reproductor de audios de la computadora: una lista de archivos de audio (música, grabaciones,
 * podcasts…) elegidos por la persona, que suena mientras trabaja. No forma parte de ningún
 * proyecto: los archivos quedan donde están y la lista se guarda junto a las preferencias.
 */
export interface PlayerTrack {
  id: string;
  /** Nombre del archivo sin la extensión. */
  name: string;
  /** Extensión en minúsculas (mp3, wav…). */
  ext: string;
  /** true si el archivo ya no está donde estaba (se movió o se borró). */
  missing: boolean;
}

/** Esquema propio con el que Electron sirve los audios del reproductor. */
export const MEDIA_SCHEME = 'eyi-media';

export type RepeatMode = 'off' | 'all' | 'one';

/**
 * Próxima pista. Con «repetir todo» vuelve al principio; sin repetir, termina al final (null).
 * Con «aleatorio», cualquier otra pista que exista. Salta los archivos que ya no están.
 */
export function nextTrackId(
  tracks: readonly PlayerTrack[],
  currentId: string | null,
  options: { repeat: RepeatMode; shuffle: boolean; direction?: 1 | -1; random?: () => number },
): string | null {
  const playable = tracks.filter((t) => !t.missing);
  if (playable.length === 0) return null;
  if (options.repeat === 'one' && currentId && playable.some((t) => t.id === currentId)) return currentId;
  if (options.shuffle && playable.length > 1) {
    const others = playable.filter((t) => t.id !== currentId);
    const r = options.random ?? Math.random;
    return others[Math.floor(r() * others.length) % others.length]!.id;
  }
  const dir = options.direction ?? 1;
  const index = playable.findIndex((t) => t.id === currentId);
  if (index === -1) return playable[dir === 1 ? 0 : playable.length - 1]!.id;
  const next = index + dir;
  if (next >= 0 && next < playable.length) return playable[next]!.id;
  return options.repeat === 'all' || dir === -1 ? playable[(next + playable.length) % playable.length]!.id : null;
}
