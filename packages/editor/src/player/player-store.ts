import { create } from 'zustand';
import { nextTrackId, type EyiApi, type PlayerTrack, type RepeatMode } from '@eyi/core';
import { readDuration, pauseCanvasAudios } from './audio-duration';

/**
 * Reproductor de audios de la computadora. Un único elemento de audio para toda la app, fuera de
 * las pantallas: la música sigue sonando al cambiar de proyecto o de espacio.
 */
interface PlayerState {
  tracks: PlayerTrack[];
  currentId: string | null;
  playing: boolean;
  time: number;
  duration: number;
  volume: number;
  repeat: RepeatMode;
  shuffle: boolean;
  open: boolean;
  error: string | null;

  init(api: EyiApi): Promise<void>;
  add(): Promise<number>;
  remove(id: string): Promise<void>;
  move(id: string, delta: -1 | 1): Promise<void>;
  play(id?: string): void;
  pause(): void;
  toggle(): void;
  next(): void;
  previous(): void;
  seek(seconds: number): void;
  setVolume(v: number): void;
  cycleRepeat(): void;
  toggleShuffle(): void;
  setOpen(open: boolean): void;
}

const PREFS_KEY = 'eyi.reproductor';

interface Prefs {
  volume: number;
  repeat: RepeatMode;
  shuffle: boolean;
}

function readPrefs(): Prefs {
  const fallback: Prefs = { volume: 0.8, repeat: 'all', shuffle: false };
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<Prefs> | null;
    if (!raw) return fallback;
    return {
      volume: typeof raw.volume === 'number' ? Math.min(1, Math.max(0, raw.volume)) : fallback.volume,
      repeat: raw.repeat === 'off' || raw.repeat === 'one' || raw.repeat === 'all' ? raw.repeat : fallback.repeat,
      shuffle: raw.shuffle === true,
    };
  } catch {
    return fallback;
  }
}

function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // Sin almacenamiento disponible: las preferencias duran hasta cerrar la app.
  }
}

let api: EyiApi | null = null;
let audio: HTMLAudioElement | null = null;

function element(): HTMLAudioElement {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = 'metadata';
  const set = usePlayer.setState;
  audio.addEventListener('play', () => set({ playing: true, error: null }));
  audio.addEventListener('pause', () => set({ playing: false }));
  audio.addEventListener('timeupdate', () => set({ time: audio!.currentTime }));
  audio.addEventListener('loadedmetadata', () => readDuration(audio!, (d) => set({ duration: d })));
  audio.addEventListener('ended', () => {
    const { tracks, currentId, repeat, shuffle } = usePlayer.getState();
    const next = nextTrackId(tracks, currentId, { repeat, shuffle });
    if (next) usePlayer.getState().play(next);
    else set({ playing: false, time: 0 });
  });
  audio.addEventListener('error', () => {
    const track = usePlayer.getState().tracks.find((t) => t.id === usePlayer.getState().currentId);
    set({ playing: false, error: `No se pudo reproducir «${track?.name ?? 'el audio'}». Puede que el archivo esté dañado o se haya movido.` });
  });
  return audio;
}

function updateMediaSession(track: PlayerTrack | undefined) {
  if (!('mediaSession' in navigator) || !track) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: track.name, artist: 'Express Your Idea' });
  } catch {
    // Algunos entornos no lo permiten; no es necesario para reproducir.
  }
}

function setupMediaKeys() {
  if (!('mediaSession' in navigator)) return;
  const s = () => usePlayer.getState();
  // Teclas multimedia del teclado y controles de Windows.
  const handlers: [MediaSessionAction, () => void][] = [
    ['play', () => s().play()],
    ['pause', () => s().pause()],
    ['nexttrack', () => s().next()],
    ['previoustrack', () => s().previous()],
  ];
  for (const [action, run] of handlers) {
    try {
      navigator.mediaSession.setActionHandler(action, run);
    } catch {
      // Acción no disponible.
    }
  }
}

const prefs = readPrefs();

export const usePlayer = create<PlayerState>((set, get) => ({
  tracks: [],
  currentId: null,
  playing: false,
  time: 0,
  duration: 0,
  volume: prefs.volume,
  repeat: prefs.repeat,
  shuffle: prefs.shuffle,
  open: false,
  error: null,

  init: async (a) => {
    api = a;
    setupMediaKeys();
    try {
      set({ tracks: await a.player.list() });
    } catch {
      // Si no se puede leer la lista, el reproductor arranca vacío.
    }
  },

  add: async () => {
    if (!api) return 0;
    const before = get().tracks.length;
    const tracks = await api.player.add();
    set({ tracks });
    return tracks.length - before;
  },

  remove: async (id) => {
    if (!api) return;
    if (get().currentId === id) {
      element().pause();
      element().removeAttribute('src');
      set({ currentId: null, time: 0, duration: 0 });
    }
    set({ tracks: await api.player.remove(id) });
  },

  move: async (id, delta) => {
    if (!api) return;
    const ids = get().tracks.map((t) => t.id);
    const i = ids.indexOf(id);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    set({ tracks: await api.player.reorder(ids) });
  },

  play: (id) => {
    if (!api) return;
    const { tracks, currentId, repeat, shuffle } = get();
    const target = id ?? currentId ?? nextTrackId(tracks, null, { repeat, shuffle });
    const track = tracks.find((t) => t.id === target);
    if (!track || track.missing) {
      if (track?.missing) set({ error: `No se encuentra «${track.name}». Puede que se haya movido o borrado.` });
      return;
    }
    const a = element();
    a.volume = get().volume;
    if (target !== currentId || !a.src) {
      a.src = api.player.url(track.id);
      set({ currentId: track.id, time: 0, duration: 0 });
    }
    // Solo suena una cosa a la vez: se pausan los audios del lienzo.
    pauseCanvasAudios();
    updateMediaSession(track);
    void a.play().catch(() => undefined);
  },

  pause: () => audio?.pause(),

  toggle: () => (get().playing ? get().pause() : get().play()),

  next: () => {
    const { tracks, currentId, shuffle } = get();
    // Con «repetir una», los botones igual cambian de pista.
    const id = nextTrackId(tracks, currentId, { repeat: 'all', shuffle });
    if (id) get().play(id);
  },

  previous: () => {
    const a = audio;
    // Como en cualquier reproductor: si ya avanzó unos segundos, vuelve al principio.
    if (a && a.currentTime > 3) {
      a.currentTime = 0;
      return;
    }
    const { tracks, currentId } = get();
    const id = nextTrackId(tracks, currentId, { repeat: 'all', shuffle: false, direction: -1 });
    if (id) get().play(id);
  },

  seek: (seconds) => {
    if (audio && Number.isFinite(seconds)) audio.currentTime = Math.max(0, seconds);
  },

  setVolume: (v) => {
    const volume = Math.min(1, Math.max(0, v));
    if (audio) audio.volume = volume;
    set({ volume });
    savePrefs({ volume, repeat: get().repeat, shuffle: get().shuffle });
  },

  cycleRepeat: () => {
    const order: RepeatMode[] = ['all', 'one', 'off'];
    const repeat = order[(order.indexOf(get().repeat) + 1) % order.length]!;
    set({ repeat });
    savePrefs({ volume: get().volume, repeat, shuffle: get().shuffle });
  },

  toggleShuffle: () => {
    const shuffle = !get().shuffle;
    set({ shuffle });
    savePrefs({ volume: get().volume, repeat: get().repeat, shuffle });
  },

  setOpen: (open) => set({ open }),
}));

/** Para que un audio del lienzo pause el reproductor al empezar a sonar. */
export function pausePlayer(): void {
  audio?.pause();
}
