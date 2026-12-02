import { describe, expect, it } from 'vitest';
import { nextTrackId, type PlayerTrack } from './player';

const t = (id: string, missing = false): PlayerTrack => ({ id, name: id, ext: 'mp3', missing });
const list = [t('a'), t('b'), t('x', true), t('c')];

describe('reproductor: próxima pista', () => {
  it('avanza en orden y salta los archivos que faltan', () => {
    expect(nextTrackId(list, 'a', { repeat: 'off', shuffle: false })).toBe('b');
    expect(nextTrackId(list, 'b', { repeat: 'off', shuffle: false })).toBe('c');
  });

  it('al final se detiene, o vuelve al principio con «repetir todo»', () => {
    expect(nextTrackId(list, 'c', { repeat: 'off', shuffle: false })).toBeNull();
    expect(nextTrackId(list, 'c', { repeat: 'all', shuffle: false })).toBe('a');
  });

  it('anterior desde la primera va a la última', () => {
    expect(nextTrackId(list, 'a', { repeat: 'off', shuffle: false, direction: -1 })).toBe('c');
  });

  it('«repetir una» repite la misma; aleatorio elige otra', () => {
    expect(nextTrackId(list, 'b', { repeat: 'one', shuffle: false })).toBe('b');
    const picked = nextTrackId(list, 'a', { repeat: 'off', shuffle: true, random: () => 0.99 });
    expect(['b', 'c']).toContain(picked);
  });

  it('sin pistas reproducibles no hay próxima', () => {
    expect(nextTrackId([t('x', true)], null, { repeat: 'all', shuffle: false })).toBeNull();
    expect(nextTrackId(list, null, { repeat: 'off', shuffle: false })).toBe('a');
  });
});
