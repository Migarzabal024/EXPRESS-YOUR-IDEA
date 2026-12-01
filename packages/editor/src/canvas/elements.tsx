import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Pause, Play, Music } from 'lucide-react';
import type { CanvasElement } from '@eyi/core';
import { useApi } from '../api-context';
import { useCanvasStore } from './canvas-store';
import { arrowHead, smoothPath, type Point } from './geometry';
import { shapeDef } from './shapes';
import {
  cssColor,
  fontCss,
  type MediaProps,
  type NoteProps,
  type ShapeProps,
  type StrokeProps,
  type TextProps,
} from './model';
import { sanitizeHtml } from './sanitize';

const DARK_INK = '#1D2433';

interface ElementViewProps {
  el: CanvasElement;
  editing: boolean;
  projectId: string;
  /** Bloqueado: se ve, pero no se puede seleccionar ni mover desde el lienzo. */
  locked?: boolean;
}

function baseStyle(el: CanvasElement): CSSProperties {
  return {
    left: el.positionX,
    top: el.positionY,
    width: el.width,
    height: el.height,
    zIndex: el.zIndex,
    // La rotación se aplica alrededor del centro del elemento.
    transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
  };
}

/** Un elemento del lienzo. Se vuelve a pintar solo si cambia ese elemento. */
export const ElementView = memo(function ElementView({ el, editing, projectId, locked }: ElementViewProps) {
  const node = renderElement(el, editing, projectId);
  // El contenedor no tiene posición propia: los elementos se ubican igual, pero ignoran el puntero.
  return locked ? <div className="el-lock">{node}</div> : node;
});

function renderElement(el: CanvasElement, editing: boolean, projectId: string) {
  switch (el.type) {
    case 'text':
      return (
        <div className="el el--text" data-el={el.id} style={{ ...baseStyle(el), height: 'auto', minHeight: 24 }}>
          <RichText el={el} editing={editing} autoHeight="exact" inkFallback="var(--ink)" />
        </div>
      );
    case 'note': {
      const p = el.properties as NoteProps;
      return (
        <div
          className="el el--note"
          data-el={el.id}
          style={{ ...baseStyle(el), background: p.fill ?? '#FFE58A' }}
        >
          <RichText el={el} editing={editing} autoHeight="grow" inkFallback={DARK_INK} padding={28} />
        </div>
      );
    }
    case 'shape': {
      const p = el.properties as unknown as ShapeProps;
      if (p.shape === 'arrow') return <FreeArrow el={el} />;
      const filled = p.fill && p.fill !== 'none';
      const def = shapeDef(p.shape);
      if (def.path) {
        // Figuras de diagrama: contorno SVG del tamaño exacto del elemento y texto con margen.
        const sw = p.strokeWidth ?? 2;
        const w = Math.max(1, el.width - sw);
        const h = Math.max(1, el.height - sw);
        const outline = def.path(w, h);
        const [t, rgt, b, l] = def.textInset;
        const stroke = sw > 0 ? cssColor(p.stroke) : 'none';
        const dash = p.dashed ? `${sw * 3} ${sw * 2.5}` : undefined;
        return (
          <div className={`el el--shape el--svgshape el--${p.shape}`} data-el={el.id} style={baseStyle(el)}>
            <svg className="shape__svg" width={el.width} height={el.height} overflow="visible">
              <g transform={`translate(${sw / 2} ${sw / 2})`}>
                <path d={outline.outline} fill={cssColor(p.fill ?? 'none')} stroke={stroke} strokeWidth={sw} strokeLinejoin="round" strokeDasharray={dash} className="shape__body" />
                {outline.details && <path d={outline.details} fill="none" stroke={stroke} strokeWidth={sw} strokeLinejoin="round" strokeDasharray={dash} />}
              </g>
            </svg>
            <div className="shape__text" style={{ padding: `${t}% ${rgt}% ${b}% ${l}%` }}>
              <RichText el={el} editing={editing} inkFallback={filled ? DARK_INK : 'var(--ink)'} centered />
            </div>
          </div>
        );
      }
      return (
        <div
          className={`el el--shape el--${p.shape}`}
          data-el={el.id}
          style={{
            ...baseStyle(el),
            background: cssColor(p.fill ?? 'none'),
            borderColor: cssColor(p.stroke),
            borderWidth: p.strokeWidth ?? 2,
            borderStyle: p.dashed ? 'dashed' : 'solid',
          }}
        >
          <RichText el={el} editing={editing} inkFallback={filled ? DARK_INK : 'var(--ink)'} centered />
        </div>
      );
    }
    case 'drawing':
    case 'highlighter':
      return <StrokeView el={el} />;
    case 'image':
      return <ImageView el={el} projectId={projectId} />;
    case 'audio':
      return <AudioCard el={el} projectId={projectId} />;
    case 'group':
    case 'container':
      // Los grupos no se dibujan: solo agrupan. Su recuadro se ve al seleccionarlos.
      return null;
    default:
      return (
        <div className="el el--unknown" data-el={el.id} style={baseStyle(el)}>
          {el.type}
        </div>
      );
  }
}

// ---------- Texto enriquecido ----------

interface RichTextProps {
  el: CanvasElement;
  editing: boolean;
  inkFallback: string;
  /** exact: la altura del elemento sigue al texto; grow: solo crece. */
  autoHeight?: 'exact' | 'grow';
  padding?: number;
  centered?: boolean;
}

function RichText({ el, editing, inkFallback, autoHeight, padding = 0, centered }: RichTextProps) {
  const ref = useRef<HTMLDivElement>(null);
  const p = el.properties as TextProps;
  const html = useMemo(() => sanitizeHtml(p.html ?? ''), [p.html]);

  // Fuera de edición, el contenido lo define el estado; durante la edición, la persona.
  useLayoutEffect(() => {
    if (!editing && ref.current && ref.current.innerHTML !== html) ref.current.innerHTML = html;
  }, [html, editing]);

  useEffect(() => {
    const node = ref.current;
    if (!editing || !node) return;
    // Sin preventScroll el navegador desplaza el lienzo para mostrar el cursor y todo se corre.
    node.focus({ preventScroll: true });
    const range = document.createRange();
    range.selectNodeContents(node);
    range.collapse(false);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
  }, [editing]);

  // Ajusta la altura del elemento a su texto.
  useEffect(() => {
    const node = ref.current;
    if (!node || !autoHeight) return;
    const observer = new ResizeObserver(() => {
      const needed = Math.ceil(node.offsetHeight + padding);
      const store = useCanvasStore.getState();
      const current = store.doc.elements[el.id];
      if (!current) return;
      const target = autoHeight === 'exact' ? needed : Math.max(current.height, needed);
      if (Math.abs(target - current.height) > 1) store.syncHeight(el.id, target);
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [el.id, autoHeight, padding]);

  const finish = () => {
    const node = ref.current;
    const store = useCanvasStore.getState();
    if (!node || store.editingId !== el.id) return;
    const nextHtml = sanitizeHtml(node.innerHTML);
    const plainText = node.innerText.replace(/ /g, ' ').trim();
    store.setEditing(null);
    if (el.type === 'text' && !plainText) {
      // Un texto vacío no tiene sentido en el lienzo: se elimina.
      store.setSelection([el.id]);
      store.deleteSelection();
      return;
    }
    if (nextHtml !== (p.html ?? '')) store.patchProps([el.id], { html: nextHtml, plainText });
  };

  return (
    <div
      ref={ref}
      className={`rich${centered ? ' rich--centered' : ''}${editing ? ' rich--editing' : ''}`}
      contentEditable={editing}
      suppressContentEditableWarning
      spellCheck={editing}
      onBlur={finish}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          ref.current?.blur();
        }
      }}
      style={{
        color: cssColor(p.color, inkFallback),
        fontSize: p.fontSize ?? 18,
        fontFamily: fontCss(p.fontFamily),
        textAlign: p.align ?? (centered ? 'center' : 'left'),
      }}
    />
  );
}

// ---------- Flecha libre ----------

function FreeArrow({ el }: { el: CanvasElement }) {
  const p = el.properties as unknown as ShapeProps;
  const sx = el.width / (p.vw || el.width || 1);
  const sy = el.height / (p.vh || el.height || 1);
  const a: Point = { x: (p.x1 ?? 0) * sx, y: (p.y1 ?? 0) * sy };
  const b: Point = { x: (p.x2 ?? el.width) * sx, y: (p.y2 ?? el.height) * sy };
  const width = p.strokeWidth ?? 2;
  const head = arrowHead(a, b, 10 + width * 2);
  const color = cssColor(p.stroke);
  return (
    <div className="el el--stroke" data-el={el.id} style={baseStyle(el)}>
      <svg width={el.width} height={el.height} overflow="visible">
        <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="hit" />
        <line
          x1={a.x}
          y1={a.y}
          x2={b.x}
          y2={b.y}
          stroke={color}
          strokeWidth={width}
          strokeLinecap="round"
          strokeDasharray={p.dashed ? `${width * 3} ${width * 2.5}` : undefined}
        />
        <polygon points={head.map((q) => `${q.x},${q.y}`).join(' ')} fill={color} />
      </svg>
    </div>
  );
}

// ---------- Dibujo libre y resaltador ----------

function StrokeView({ el }: { el: CanvasElement }) {
  const p = el.properties as unknown as StrokeProps;
  const sx = el.width / (p.vw || el.width || 1);
  const sy = el.height / (p.vh || el.height || 1);
  const d = useMemo(() => smoothPath(p.points ?? [], sx, sy), [p.points, sx, sy]);
  const highlighter = el.type === 'highlighter';
  return (
    <div className={`el el--stroke${highlighter ? ' el--highlighter' : ''}`} data-el={el.id} style={baseStyle(el)}>
      <svg width={el.width} height={el.height} overflow="visible">
        <path d={d} className="hit" style={{ strokeWidth: Math.max(14, p.width + 8) }} />
        <path
          d={d}
          fill="none"
          stroke={cssColor(p.color)}
          strokeWidth={p.width}
          strokeLinecap={highlighter ? 'square' : 'round'}
          strokeLinejoin="round"
          opacity={highlighter ? 0.45 : 1}
        />
      </svg>
    </div>
  );
}

// ---------- Imagen ----------

function ImageView({ el, projectId }: { el: CanvasElement; projectId: string }) {
  const api = useApi();
  const p = el.properties as unknown as MediaProps;
  const [failed, setFailed] = useState(false);
  return (
    <div className="el el--image" data-el={el.id} style={baseStyle(el)}>
      {failed ? (
        <div className="el__missing">No se encontró la imagen «{p.title}»</div>
      ) : (
        <img
          src={api.assets.url(projectId, p.relativePath)}
          alt={p.title}
          draggable={false}
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}

// ---------- Audio ----------

function formatTime(s: number): string {
  if (!Number.isFinite(s)) return '0:00';
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
}

function AudioCard({ el, projectId }: { el: CanvasElement; projectId: string }) {
  const api = useApi();
  const p = el.properties as unknown as MediaProps;
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [failed, setFailed] = useState(false);

  const toggle = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      // Solo un audio a la vez.
      document.querySelectorAll('audio').forEach((a) => a !== audio && a.pause());
      void audio.play().catch(() => setFailed(true));
    } else audio.pause();
  };

  const seek = (e: React.PointerEvent<HTMLDivElement>) => {
    const audio = audioRef.current;
    if (!audio || !duration) return;
    const rect = e.currentTarget.getBoundingClientRect();
    audio.currentTime = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)) * duration;
  };

  const progress = duration ? (time / duration) * 100 : 0;

  return (
    <div className="el el--audio" data-el={el.id} style={baseStyle(el)}>
      <audio
        ref={audioRef}
        src={api.assets.url(projectId, p.relativePath)}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
        onError={() => setFailed(true)}
      />
      <button
        type="button"
        className="audio__play"
        data-nodrag
        onClick={toggle}
        disabled={failed}
        aria-label={playing ? `Pausar ${p.title}` : `Reproducir ${p.title}`}
        title={playing ? 'Pausar' : 'Reproducir'}
      >
        {playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
      </button>
      <div className="audio__body">
        <span className="audio__title">
          <Music size={12} aria-hidden /> {p.title}
        </span>
        {failed ? (
          <span className="audio__error">No se puede reproducir este archivo</span>
        ) : (
          <>
            <div
              className="audio__bar"
              data-nodrag
              role="slider"
              aria-label="Posición del audio"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration)}
              aria-valuenow={Math.round(time)}
              onPointerDown={seek}
            >
              <div className="audio__fill" style={{ width: `${progress}%` }} />
            </div>
            <span className="audio__time">
              {formatTime(time)} / {formatTime(duration)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
