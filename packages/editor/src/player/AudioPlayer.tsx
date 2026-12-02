import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  FileAudio,
  Headphones,
  Pause,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { errorMessage, useApi } from '../api-context';
import { useAppStore } from '../state/app-store';
import { formatClock } from './audio-duration';
import { usePlayer } from './player-store';

/** Botón de los auriculares en la barra superior: abre y cierra el reproductor. */
export function PlayerButton() {
  const open = usePlayer((s) => s.open);
  const playing = usePlayer((s) => s.playing);
  const setOpen = usePlayer((s) => s.setOpen);
  return (
    <button
      className={`icon-btn player-btn${playing ? ' player-btn--on' : ''}`}
      onClick={() => setOpen(!open)}
      aria-label="Reproductor de audio"
      aria-expanded={open}
      title={playing ? 'Reproductor (sonando)' : 'Reproductor de audio'}
    >
      <Headphones size={18} />
    </button>
  );
}

const REPEAT_LABEL = {
  all: 'Repetir la lista',
  one: 'Repetir este audio',
  off: 'Sin repetir',
} as const;

/** Reproductor flotante. Abierto muestra la lista; cerrado y sonando, una barra mínima. */
export function AudioPlayer() {
  const api = useApi();
  const notify = useAppStore((s) => s.notify);
  const p = usePlayer();
  const current = p.tracks.find((t) => t.id === p.currentId);
  const [seeking, setSeeking] = useState<number | null>(null);

  useEffect(() => {
    void usePlayer.getState().init(api);
  }, [api]);

  const add = async () => {
    try {
      const added = await usePlayer.getState().add();
      if (added > 0) notify(added === 1 ? 'Se agregó 1 audio' : `Se agregaron ${added} audios`, 'info');
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  const remove = async (id: string) => {
    try {
      await usePlayer.getState().remove(id);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  if (!p.open) {
    if (!current) return null;
    return (
      <div className="miniplayer" role="region" aria-label="Reproductor">
        <button className="miniplayer__play" onClick={p.toggle} aria-label={p.playing ? 'Pausar' : 'Reproducir'} title={p.playing ? 'Pausar' : 'Reproducir'}>
          {p.playing ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" />}
        </button>
        <span className="miniplayer__title" title={current.name}>
          {current.name}
        </span>
        <button className="icon-btn icon-btn--sm" onClick={p.next} aria-label="Siguiente" title="Siguiente">
          <SkipForward size={14} />
        </button>
        <button className="icon-btn icon-btn--sm" onClick={() => p.setOpen(true)} aria-label="Abrir el reproductor" title="Abrir el reproductor">
          <ChevronUp size={16} />
        </button>
      </div>
    );
  }

  const shownTime = seeking ?? p.time;
  const VolumeIcon = p.volume === 0 ? VolumeX : p.volume < 0.5 ? Volume1 : Volume2;
  const RepeatIcon = p.repeat === 'one' ? Repeat1 : Repeat;

  return (
    <section className="player" aria-label="Reproductor de audio">
      <header className="player__head">
        <h2 className="player__title">
          <Headphones size={15} aria-hidden /> Reproductor
        </h2>
        <button className="icon-btn icon-btn--sm" onClick={() => p.setOpen(false)} aria-label="Minimizar el reproductor" title="Minimizar">
          <ChevronDown size={16} />
        </button>
      </header>

      <div className="player__now">
        <p className="player__track" title={current?.name}>
          {current ? current.name : p.tracks.length ? 'Elige un audio de la lista' : 'Todavía no hay audios'}
        </p>
        <input
          type="range"
          className="player__seek"
          min={0}
          max={Math.max(1, Math.floor(p.duration))}
          step={1}
          value={Math.floor(Math.min(shownTime, p.duration || 0))}
          disabled={!current || !p.duration}
          aria-label="Posición del audio"
          aria-valuetext={`${formatClock(shownTime)} de ${formatClock(p.duration)}`}
          onChange={(e) => setSeeking(Number(e.target.value))}
          onPointerUp={() => {
            if (seeking !== null) p.seek(seeking);
            setSeeking(null);
          }}
          onKeyUp={() => {
            if (seeking !== null) p.seek(seeking);
            setSeeking(null);
          }}
        />
        <div className="player__times">
          <span>{formatClock(shownTime)}</span>
          <span>{formatClock(p.duration)}</span>
        </div>

        <div className="player__controls">
          <button
            className={`icon-btn icon-btn--sm${p.shuffle ? ' is-on' : ''}`}
            onClick={p.toggleShuffle}
            aria-pressed={p.shuffle}
            aria-label="Orden aleatorio"
            title={p.shuffle ? 'Orden aleatorio: activado' : 'Orden aleatorio'}
          >
            <Shuffle size={15} />
          </button>
          <button className="icon-btn" onClick={p.previous} disabled={!p.tracks.length} aria-label="Anterior" title="Anterior">
            <SkipBack size={18} />
          </button>
          <button
            className="player__play"
            onClick={p.toggle}
            disabled={!p.tracks.some((t) => !t.missing)}
            aria-label={p.playing ? 'Pausar' : 'Reproducir'}
            title={p.playing ? 'Pausar' : 'Reproducir'}
          >
            {p.playing ? <Pause size={20} fill="currentColor" /> : <Play size={20} fill="currentColor" />}
          </button>
          <button className="icon-btn" onClick={p.next} disabled={!p.tracks.length} aria-label="Siguiente" title="Siguiente">
            <SkipForward size={18} />
          </button>
          <button
            className={`icon-btn icon-btn--sm${p.repeat !== 'off' ? ' is-on' : ''}`}
            onClick={p.cycleRepeat}
            aria-label={REPEAT_LABEL[p.repeat]}
            title={REPEAT_LABEL[p.repeat]}
          >
            <RepeatIcon size={15} />
          </button>
        </div>

        <label className="player__volume">
          <VolumeIcon size={15} aria-hidden />
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={Math.round(p.volume * 100)}
            aria-label="Volumen"
            aria-valuetext={`${Math.round(p.volume * 100)} %`}
            onChange={(e) => p.setVolume(Number(e.target.value) / 100)}
          />
        </label>
        {p.error && <p className="player__error">{p.error}</p>}
      </div>

      {p.tracks.length === 0 ? (
        <div className="player__empty">
          <FileAudio size={22} aria-hidden />
          <p>
            Suma audios de tu computadora: música, grabaciones, podcasts… (mp3, wav, ogg, m4a, flac). Siguen sonando mientras
            trabajas, aunque cambies de proyecto.
          </p>
        </div>
      ) : (
        <ol className="player__list" aria-label="Lista de audios">
          {p.tracks.map((t, i) => (
            <li key={t.id} className={`player__item${t.id === p.currentId ? ' is-current' : ''}${t.missing ? ' is-missing' : ''}`}>
              <button
                className="player__item-main"
                onClick={() => p.play(t.id)}
                disabled={t.missing}
                title={t.missing ? 'No se encuentra el archivo: puede que se haya movido o borrado' : `Reproducir ${t.name}`}
              >
                <span className="player__item-num" aria-hidden>
                  {t.id === p.currentId && p.playing ? <Volume2 size={13} /> : i + 1}
                </span>
                <span className="player__item-name">{t.name}</span>
                <span className="player__item-ext">{t.missing ? 'no está' : t.ext}</span>
              </button>
              <span className="player__item-tools">
                <button className="icon-btn icon-btn--sm" onClick={() => p.move(t.id, -1)} disabled={i === 0} aria-label={`Subir ${t.name}`} title="Subir">
                  <ChevronUp size={14} />
                </button>
                <button className="icon-btn icon-btn--sm" onClick={() => p.move(t.id, 1)} disabled={i === p.tracks.length - 1} aria-label={`Bajar ${t.name}`} title="Bajar">
                  <ChevronDown size={14} />
                </button>
                <button className="icon-btn icon-btn--sm" onClick={() => remove(t.id)} aria-label={`Quitar ${t.name} de la lista`} title="Quitar de la lista (el archivo no se borra)">
                  <X size={14} />
                </button>
              </span>
            </li>
          ))}
        </ol>
      )}

      <footer className="player__foot">
        <button className="btn btn--ghost btn--sm" onClick={add}>
          <Plus size={14} aria-hidden /> Agregar audios
        </button>
      </footer>
    </section>
  );
}
