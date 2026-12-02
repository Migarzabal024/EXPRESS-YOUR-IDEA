/**
 * Duración de un audio. Las grabaciones hechas con el micrófono (webm) no traen la duración en el
 * archivo y el navegador informa «Infinity»: en ese caso se salta al final para que la calcule y
 * se vuelve al principio. Así la barra de progreso funciona con cualquier audio.
 */
export function readDuration(audio: HTMLAudioElement, onDuration: (seconds: number) => void): void {
  if (Number.isFinite(audio.duration)) {
    onDuration(audio.duration);
    return;
  }
  const done = () => {
    if (!Number.isFinite(audio.duration)) return;
    audio.removeEventListener('durationchange', done);
    audio.removeEventListener('timeupdate', done);
    onDuration(audio.duration);
    audio.currentTime = 0;
  };
  audio.addEventListener('durationchange', done);
  audio.addEventListener('timeupdate', done);
  audio.currentTime = 1e101;
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

/** Pausa los audios del lienzo (para que no suenen dos cosas a la vez). */
export function pauseCanvasAudios(): void {
  document.querySelectorAll('audio').forEach((a) => a.pause());
}
