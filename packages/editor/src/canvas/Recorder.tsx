import { useEffect, useRef, useState } from 'react';
import { Check, Mic, Pause, Play, Trash2 } from 'lucide-react';
import { create } from 'zustand';
import type { EyiApi } from '@eyi/core';
import { errorMessage, useApi } from '../api-context';
import { useAppStore } from '../state/app-store';
import { formatClock } from '../player/audio-duration';
import { pausePlayer } from '../player/player-store';
import { useCanvasStore } from './canvas-store';
import { placeAssets } from './media';

/**
 * Grabador de audio: graba con el micrófono y deja la grabación en el lienzo como un audio más
 * (se guarda en la carpeta del proyecto y se reproduce con el mismo reproductor de los audios).
 */
type Status = 'idle' | 'starting' | 'recording' | 'paused' | 'saving';

interface RecorderState {
  status: Status;
  /** Segundos grabados (sin contar las pausas). */
  elapsed: number;
  /** Nivel de la voz, de 0 a 1, para el medidor. */
  level: number;
}

export const useRecorder = create<RecorderState>(() => ({ status: 'idle', elapsed: 0, level: 0 }));

interface Session {
  stream: MediaStream;
  recorder: MediaRecorder;
  chunks: Blob[];
  context: AudioContext;
  frame: number;
  timer: number;
  /** Momento del último arranque o reanudación, y lo acumulado antes. */
  resumedAt: number;
  accumulated: number;
  mime: string;
}

let session: Session | null = null;

function pickMime(): string {
  const options = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  return options.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? '';
}

/** Mensaje claro cuando no se puede usar el micrófono. */
function micError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Windows no dejó usar el micrófono. Abre Configuración › Privacidad y seguridad › Micrófono y activa «Permitir que las aplicaciones de escritorio accedan al micrófono».';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'No se encontró un micrófono. Conecta uno y vuelve a intentarlo.';
  if (name === 'NotReadableError') return 'El micrófono está ocupado por otro programa (por ejemplo, una videollamada). Ciérralo y vuelve a intentarlo.';
  return 'No se pudo empezar a grabar. Revisa que el micrófono esté conectado.';
}

function stopSession(): Blob | null {
  const s = session;
  if (!s) return null;
  session = null;
  cancelAnimationFrame(s.frame);
  clearInterval(s.timer);
  s.stream.getTracks().forEach((t) => t.stop());
  void s.context.close().catch(() => undefined);
  return s.chunks.length ? new Blob(s.chunks, { type: s.mime || 'audio/webm' }) : null;
}

function elapsedOf(s: Session): number {
  return s.accumulated + (s.recorder.state === 'recording' ? (performance.now() - s.resumedAt) / 1000 : 0);
}

export async function startRecording(): Promise<string | null> {
  if (session || useRecorder.getState().status !== 'idle') return null;
  useRecorder.setState({ status: 'starting', elapsed: 0, level: 0 });
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (err) {
    useRecorder.setState({ status: 'idle' });
    return micError(err);
  }
  // Mientras se graba no suena música, para que no se cuele en la grabación.
  pausePlayer();
  document.querySelectorAll('audio').forEach((a) => a.pause());

  const mime = pickMime();
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 128_000 } : undefined);
  const context = new AudioContext();
  void context.resume().catch(() => undefined);
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  context.createMediaStreamSource(stream).connect(analyser);
  const data = new Uint8Array(analyser.fftSize);

  const s: Session = {
    stream,
    recorder,
    chunks: [],
    context,
    frame: 0,
    timer: 0,
    resumedAt: performance.now(),
    accumulated: 0,
    mime: recorder.mimeType || mime,
  };
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) s.chunks.push(e.data);
  };
  const meter = () => {
    analyser.getByteTimeDomainData(data);
    let peak = 0;
    for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
    useRecorder.setState({ level: recorder.state === 'recording' ? Math.min(1, peak * 1.6) : 0 });
    s.frame = requestAnimationFrame(meter);
  };
  s.frame = requestAnimationFrame(meter);
  s.timer = window.setInterval(() => useRecorder.setState({ elapsed: elapsedOf(s) }), 250);
  recorder.start(1000);
  session = s;
  useRecorder.setState({ status: 'recording' });
  return null;
}

export function togglePause(): void {
  const s = session;
  if (!s) return;
  if (s.recorder.state === 'recording') {
    s.accumulated = elapsedOf(s);
    s.recorder.pause();
    useRecorder.setState({ status: 'paused', elapsed: s.accumulated, level: 0 });
  } else if (s.recorder.state === 'paused') {
    s.resumedAt = performance.now();
    s.recorder.resume();
    useRecorder.setState({ status: 'recording' });
  }
}

export function discardRecording(): void {
  const s = session;
  if (s && s.recorder.state !== 'inactive') s.recorder.stop();
  stopSession();
  useRecorder.setState({ status: 'idle', elapsed: 0, level: 0 });
}

function recordingName(): string {
  const d = new Date();
  const two = (n: number) => String(n).padStart(2, '0');
  return `Grabación ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`;
}

/** Termina la grabación, la guarda en el proyecto y la pone en el centro de la vista. */
export async function saveRecording(api: EyiApi): Promise<void> {
  const s = session;
  const ctx = useCanvasStore.getState().ctx;
  if (!s || !ctx) return;
  useRecorder.setState({ status: 'saving', level: 0 });
  const stopped = new Promise<void>((resolve) => {
    s.recorder.addEventListener('stop', () => resolve(), { once: true });
  });
  if (s.recorder.state !== 'inactive') s.recorder.stop();
  await stopped;
  const blob = stopSession();
  try {
    if (!blob || blob.size === 0) throw new Error('La grabación quedó vacía.');
    const ext = s.mime.includes('ogg') ? 'ogg' : 'weba';
    const asset = await api.assets.importData(ctx.folderPath, `${recordingName()}.${ext}`, await blob.arrayBuffer());
    const at = useCanvasStore.getState().controls?.viewCenter() ?? { x: 0, y: 0 };
    await placeAssets(api, [asset], at);
  } finally {
    useRecorder.setState({ status: 'idle', elapsed: 0, level: 0 });
  }
}

/** Botón del micrófono en la barra de herramientas. */
export function RecordButton() {
  const status = useRecorder((st) => st.status);
  const notify = useAppStore((st) => st.notify);
  const busy = status !== 'idle';
  return (
    <button
      className={`tool${busy ? ' tool--recording' : ''}`}
      aria-pressed={busy}
      aria-label="Grabar audio con el micrófono (G)"
      title="Grabar audio con el micrófono (G)"
      onClick={async () => {
        if (busy) return;
        const problem = await startRecording();
        if (problem) notify(problem, 'error');
      }}
    >
      <Mic size={18} />
    </button>
  );
}

/** Barra que aparece arriba del lienzo mientras se graba. */
export function RecorderBar() {
  const api = useApi();
  const notify = useAppStore((st) => st.notify);
  const { status, elapsed, level } = useRecorder();
  const saveBtn = useRef<HTMLButtonElement>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  // Si se sale del espacio mientras se graba, se descarta (el micrófono no queda abierto).
  useEffect(() => () => discardRecording(), []);
  useEffect(() => {
    if (status === 'recording') saveBtn.current?.focus({ preventScroll: true });
    if (status === 'idle') setConfirmDiscard(false);
  }, [status]);

  if (status === 'idle') return null;

  const save = async () => {
    try {
      await saveRecording(api);
      notify('Grabación guardada en el lienzo', 'info');
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  return (
    <div
      className={`recorder${status === 'paused' ? ' recorder--paused' : ''}`}
      role="region"
      aria-label="Grabando audio"
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') setConfirmDiscard(true);
      }}
    >
      <span className="recorder__dot" aria-hidden />
      <span className="recorder__label" aria-live="polite">
        {status === 'starting' ? 'Preparando el micrófono…' : status === 'saving' ? 'Guardando…' : status === 'paused' ? 'En pausa' : 'Grabando'}
      </span>
      <span className="recorder__time">{formatClock(elapsed)}</span>
      <span className="recorder__meter" aria-hidden>
        {[0.08, 0.2, 0.35, 0.5, 0.65, 0.8].map((t) => (
          <span key={t} className={level > t ? 'is-on' : undefined} />
        ))}
      </span>
      {confirmDiscard ? (
        <>
          <span className="recorder__ask">¿Descartar la grabación?</span>
          <button className="btn btn--danger btn--sm" onClick={discardRecording}>
            Descartar
          </button>
          <button className="btn btn--ghost btn--sm" onClick={() => setConfirmDiscard(false)}>
            Seguir
          </button>
        </>
      ) : (
        <>
          <button
            className="icon-btn icon-btn--sm"
            onClick={togglePause}
            disabled={status !== 'recording' && status !== 'paused'}
            aria-label={status === 'paused' ? 'Seguir grabando' : 'Pausar la grabación'}
            title={status === 'paused' ? 'Seguir grabando' : 'Pausar'}
          >
            {status === 'paused' ? <Play size={15} /> : <Pause size={15} />}
          </button>
          <button
            className="icon-btn icon-btn--sm"
            onClick={() => setConfirmDiscard(true)}
            disabled={status === 'saving' || status === 'starting'}
            aria-label="Descartar la grabación"
            title="Descartar"
          >
            <Trash2 size={15} />
          </button>
          <button ref={saveBtn} className="btn btn--primary btn--sm" onClick={save} disabled={status === 'saving' || status === 'starting'}>
            <Check size={14} aria-hidden /> Terminar y guardar
          </button>
        </>
      )}
    </div>
  );
}
