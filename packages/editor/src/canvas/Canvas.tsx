import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bold, Highlighter, Italic, Link2, RemoveFormatting, Underline } from 'lucide-react';
import { linkLabel, normalizeWebUrl, type CanvasElement, type Connection } from '@eyi/core';
import { errorMessage, useApi } from '../api-context';
import { useAppStore } from '../state/app-store';
import { makeElement, maxZ, useCanvasStore } from './canvas-store';
import { ElementView } from './elements';
import {
  HANDLES,
  angleFrom,
  arrowHead,
  center,
  clampZoom,
  edgePoint,
  elementBounds,
  elementRect,
  normalizeStroke,
  rectFromPoints,
  rectsIntersect,
  resizeRotated,
  screenToWorld,
  simplify,
  smoothPath,
  unionRect,
  worldToScreen,
  zoomAt,
  type Handle,
  type Point,
  type Rect,
} from './geometry';
import { importFiles, pickAndPlace } from './media';
import { cssColor, isTextual, type ConnectionProps, type ShapeKind, type ShapeProps, type ToolId } from './model';
import { shapeDef } from './shapes';
import { escapeHtml } from './sanitize';
import { LinkPrompt, openLinkPrompt } from './LinkPrompt';
import { RecorderBar, startRecording } from './Recorder';
import { drillDown, isGroup, isHidden, isLocked, rotateIds, selectableFor, withDescendants } from './layers';
import type { Doc } from './model';

/** Ids que se mueven al arrastrar lo seleccionado: incluye el contenido de los grupos y omite lo bloqueado. */
function movableIds(doc: { elements: Record<string, CanvasElement> }, selection: string[]): string[] {
  const d = { elements: doc.elements, connections: {} };
  return [...withDescendants(d, selection)].filter((id) => !isGroup(d.elements[id]) && !isLocked(d, id));
}

type Gesture =
  | { kind: 'pan'; start: Point; viewStart: { x: number; y: number } }
  | { kind: 'move'; start: Point; origins: Map<string, Point>; started: boolean }
  | { kind: 'resize'; id: string; handle: Handle; start: Point; rect: Rect; ratio: boolean; rotation: number }
  | { kind: 'rotate'; ids: string[]; pivot: Point; startAngle: number; base: Doc; rotation0: number }
  | { kind: 'marquee'; start: Point; current: Point; base: string[] }
  | { kind: 'shape'; shape: ShapeKind; start: Point; current: Point }
  | { kind: 'arrow'; start: Point; current: Point; sourceId: string | null }
  | { kind: 'draw'; tool: 'pen' | 'highlighter'; points: number[] };

const CURSORS: Record<ToolId, string> = {
  select: 'default',
  hand: 'grab',
  text: 'text',
  note: 'crosshair',
  rect: 'crosshair',
  ellipse: 'crosshair',
  shape: 'crosshair',
  arrow: 'crosshair',
  pen: 'crosshair',
  highlighter: 'crosshair',
};

const TOOL_KEYS: Record<string, ToolId> = {
  v: 'select',
  h: 'hand',
  t: 'text',
  n: 'note',
  r: 'rect',
  o: 'ellipse',
  s: 'shape',
  a: 'arrow',
  l: 'arrow',
  p: 'pen',
  m: 'highlighter',
};

const PAGE = { w: 1123, h: 794 };

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';
}

const dialogOpen = () => document.querySelector('dialog[open]') !== null;

export function Canvas({ pagesMode }: { pagesMode: boolean }) {
  const api = useApi();
  const notify = useAppStore((s) => s.notify);
  const focusRequest = useAppStore((s) => s.focusRequest);
  const clearFocusRequest = useAppStore((s) => s.clearFocusRequest);

  const doc = useCanvasStore((s) => s.doc);
  const selection = useCanvasStore((s) => s.selection);
  const tool = useCanvasStore((s) => s.tool);
  const view = useCanvasStore((s) => s.view);
  const editingId = useCanvasStore((s) => s.editingId);
  const ctx = useCanvasStore((s) => s.ctx);
  const loaded = useCanvasStore((s) => s.loaded);

  const rootRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const [preview, setPreview] = useState<Gesture | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const [dropActive, setDropActive] = useState(false);
  const pasteHandled = useRef(true);

  const store = useCanvasStore.getState;
  const sorted = useMemo(() => Object.values(doc.elements).sort((a, b) => a.zIndex - b.zIndex), [doc.elements]);
  const selectedSet = useMemo(() => new Set(selection), [selection]);

  // ---------- Coordenadas ----------

  const localPoint = useCallback((e: { clientX: number; clientY: number }): Point => {
    const r = rootRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }, []);

  const toWorld = useCallback((e: { clientX: number; clientY: number }) => screenToWorld(localPoint(e), store().view), [localPoint, store]);

  const viewCenter = useCallback((): Point => {
    const r = rootRef.current?.getBoundingClientRect();
    return screenToWorld({ x: (r?.width ?? 800) / 2, y: (r?.height ?? 600) / 2 }, store().view);
  }, [store]);

  // ---------- Controles de vista (zoom, ajustar, enfocar) ----------

  useEffect(() => {
    const size = () => rootRef.current?.getBoundingClientRect() ?? new DOMRect(0, 0, 800, 600);
    const fitRect = (rect: Rect, maxZoom = 1) => {
      const r = size();
      const zoom = clampZoom(Math.min((r.width - 120) / rect.w, (r.height - 120) / rect.h, maxZoom));
      const c = center(rect);
      store().setView({ zoom, x: r.width / 2 - c.x * zoom, y: r.height / 2 - c.y * zoom });
    };
    store().setControls({
      zoomBy: (f) => {
        const r = size();
        store().setView(zoomAt(store().view, store().view.zoom * f, { x: r.width / 2, y: r.height / 2 }));
      },
      resetZoom: () => {
        const r = size();
        store().setView(zoomAt(store().view, 1, { x: r.width / 2, y: r.height / 2 }));
      },
      fit: () => {
        const rect = unionRect(Object.values(store().doc.elements).map(elementBounds));
        if (rect) fitRect(rect);
        else fitRect(pagesMode ? { x: 0, y: 0, ...PAGE } : { x: -200, y: -150, w: 400, h: 300 });
      },
      focus: (id) => {
        const el = store().doc.elements[id];
        if (!el) return;
        const r = size();
        const zoom = Math.max(store().view.zoom, 0.8);
        const c = center(elementRect(el));
        store().setView({ zoom, x: r.width / 2 - c.x * zoom, y: r.height / 2 - c.y * zoom });
        store().setSelection([id]);
      },
      viewCenter,
    });
    return () => store().setControls(null);
  }, [store, viewCenter, pagesMode]);

  // Clic en un resultado del buscador interno: centrar y seleccionar el elemento.
  useEffect(() => {
    if (!focusRequest || !loaded || !ctx || focusRequest.workspaceId !== ctx.workspaceId) return;
    if (doc.elements[focusRequest.elementId]) store().controls?.focus(focusRequest.elementId);
    clearFocusRequest();
  }, [focusRequest, loaded, ctx, doc.elements, clearFocusRequest, store]);

  // ---------- Rueda: desplazar y hacer zoom ----------

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const onWheel = (e: WheelEvent) => {
      if (isTypingTarget(e.target) && !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const v = store().view;
      if (e.ctrlKey || e.metaKey) {
        const factor = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025));
        store().setView(zoomAt(v, v.zoom * factor, localPoint(e)));
      } else {
        const dx = e.shiftKey && e.deltaX === 0 ? e.deltaY : e.deltaX;
        const dy = e.shiftKey && e.deltaX === 0 ? 0 : e.deltaY;
        store().setView({ ...v, x: v.x - dx, y: v.y - dy });
      }
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    return () => root.removeEventListener('wheel', onWheel);
  }, [localPoint, store]);

  // ---------- Creación de elementos ----------

  const createText = useCallback(
    (at: Point) => {
      const s = store();
      if (!s.ctx) return;
      const el = makeElement(
        'text',
        { x: at.x, y: at.y - 14, w: 260, h: 30 },
        { html: '', plainText: '', color: s.toolStyle.textColor, fontSize: s.toolStyle.fontSize, fontFamily: s.toolStyle.fontFamily },
        maxZ(s.doc) + 1,
        s.ctx.workspaceId,
      );
      s.addElement(el, { edit: true });
      s.setTool('select');
      s.setEditing(el.id);
    },
    [store],
  );

  const createNote = useCallback(
    (at: Point) => {
      const s = store();
      if (!s.ctx) return;
      const el = makeElement(
        'note',
        { x: at.x - 100, y: at.y - 100, w: 200, h: 200 },
        { html: '', plainText: '', fill: s.toolStyle.noteFill, fontSize: s.toolStyle.fontSize, fontFamily: s.toolStyle.fontFamily },
        maxZ(s.doc) + 1,
        s.ctx.workspaceId,
      );
      s.addElement(el);
      s.setTool('select');
      s.setEditing(el.id);
    },
    [store],
  );

  // ---------- Puntero ----------

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const s = store();
    if (!s.ctx) return;
    const target = e.target as HTMLElement;
    if (target.closest('.formatbar')) return;

    // Al hacer clic fuera del texto que se está editando, termina la edición.
    if (s.editingId) {
      const editingNode = rootRef.current?.querySelector(`[data-el="${s.editingId}"]`);
      if (editingNode?.contains(target)) return;
      (document.activeElement as HTMLElement | null)?.blur();
    }

    const elId = target.closest('[data-el]')?.getAttribute('data-el') ?? null;
    const connId = target.closest('[data-conn]')?.getAttribute('data-conn') ?? null;
    const handle = target.closest('[data-handle]')?.getAttribute('data-handle') as Handle | 'rotate' | null;
    const world = toWorld(e);

    // Controles del reproductor de audio: funcionan sin arrastrar el elemento.
    if (target.closest('[data-nodrag]')) {
      if (elId && !s.selection.includes(elId)) s.setSelection([elId]);
      return;
    }

    const start = (g: Gesture) => {
      gestureRef.current = g;
      setPreview(g);
      rootRef.current?.setPointerCapture(e.pointerId);
      e.preventDefault();
    };

    if (e.button === 1 || (e.button === 0 && (tool === 'hand' || spaceDown))) {
      start({ kind: 'pan', start: localPoint(e), viewStart: { x: s.view.x, y: s.view.y } });
      return;
    }
    if (e.button !== 0) return;

    switch (tool) {
      case 'select': {
        if (handle === 'rotate' && s.selection.length === 1) {
          const el = s.doc.elements[s.selection[0]!];
          if (!el || isLocked(s.doc, el.id)) return;
          const pivot = center(isGroup(el) ? elementBounds(el) : elementRect(el));
          s.beginGesture();
          start({ kind: 'rotate', ids: [el.id], pivot, startAngle: angleFrom(pivot, world), base: s.doc, rotation0: isGroup(el) ? 0 : (el.rotation ?? 0) });
          return;
        }
        if (handle && handle !== 'rotate' && s.selection.length === 1) {
          const el = s.doc.elements[s.selection[0]!];
          if (!el || isGroup(el) || isLocked(s.doc, el.id)) return;
          s.beginGesture();
          start({ kind: 'resize', id: el.id, handle, start: world, rect: elementRect(el), ratio: el.type === 'image', rotation: el.rotation ?? 0 });
          return;
        }
        if (connId) {
          s.setSelection(e.shiftKey ? toggle(s.selection, connId) : [connId]);
          e.preventDefault();
          return;
        }
        if (elId && s.doc.elements[elId]) {
          // Dentro de un grupo, el clic elige el grupo (o el nivel en el que ya se está trabajando).
          const pick = selectableFor(s.doc, elId, s.selection);
          let sel = s.selection;
          if (e.shiftKey) {
            sel = toggle(sel, pick);
            s.setSelection(sel);
            if (!sel.includes(pick)) return;
          } else if (!sel.includes(pick)) {
            sel = [pick];
            s.setSelection(sel);
          }
          const origins = new Map<string, Point>();
          for (const id of movableIds(s.doc, sel)) {
            const el = s.doc.elements[id];
            if (el) origins.set(id, { x: el.positionX, y: el.positionY });
          }
          start({ kind: 'move', start: world, origins, started: false });
          return;
        }
        start({ kind: 'marquee', start: world, current: world, base: e.shiftKey ? s.selection : [] });
        if (!e.shiftKey) s.setSelection([]);
        return;
      }
      case 'text':
        e.preventDefault();
        createText(world);
        return;
      case 'note':
        e.preventDefault();
        createNote(world);
        return;
      case 'rect':
      case 'ellipse':
      case 'shape':
        start({ kind: 'shape', shape: tool === 'shape' ? s.toolStyle.shapeKind : tool, start: world, current: world });
        return;
      case 'arrow': {
        const source = elId && s.doc.elements[elId] ? elId : null;
        start({ kind: 'arrow', start: world, current: world, sourceId: source });
        return;
      }
      case 'pen':
      case 'highlighter':
        start({ kind: 'draw', tool, points: [world.x, world.y] });
        return;
      default:
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (!g) return;
    const s = store();
    const world = toWorld(e);
    switch (g.kind) {
      case 'pan': {
        const p = localPoint(e);
        s.setView({ ...s.view, x: g.viewStart.x + p.x - g.start.x, y: g.viewStart.y + p.y - g.start.y });
        return;
      }
      case 'move': {
        const dx = world.x - g.start.x;
        const dy = world.y - g.start.y;
        if (!g.started) {
          if (Math.hypot(dx, dy) * s.view.zoom < 3) return;
          g.started = true;
          s.beginGesture();
        }
        s.updateDuringGesture((d) => {
          const elements = { ...d.elements };
          for (const [id, o] of g.origins) {
            const el = elements[id];
            if (el) elements[id] = { ...el, positionX: Math.round(o.x + dx), positionY: Math.round(o.y + dy) };
          }
          return { ...d, elements };
        });
        return;
      }
      case 'resize': {
        const r = resizeRotated(g.rect, g.rotation, g.handle, world.x - g.start.x, world.y - g.start.y, g.ratio !== e.shiftKey);
        s.updateDuringGesture((d) => {
          const el = d.elements[g.id];
          if (!el) return d;
          return {
            ...d,
            elements: {
              ...d.elements,
              [g.id]: { ...el, positionX: Math.round(r.x), positionY: Math.round(r.y), width: Math.round(r.w), height: Math.round(r.h) },
            },
          };
        });
        return;
      }
      case 'rotate': {
        let delta = angleFrom(g.pivot, world) - g.startAngle;
        // Mayús: de a 15 grados.
        if (e.shiftKey) delta = Math.round((g.rotation0 + delta) / 15) * 15 - g.rotation0;
        s.updateDuringGesture(() => rotateIds(g.base, g.ids, delta));
        setPreview({ ...g });
        return;
      }
      case 'marquee': {
        g.current = world;
        const box = rectFromPoints(g.start, world);
        const hits = Object.values(s.doc.elements)
          .filter((el) => !isGroup(el) && !isHidden(s.doc, el.id) && !isLocked(s.doc, el.id) && rectsIntersect(box, elementBounds(el)))
          .map((el) => selectableFor(s.doc, el.id, []));
        s.setSelection([...new Set([...g.base, ...hits])]);
        setPreview({ ...g });
        return;
      }
      case 'shape':
      case 'arrow':
        g.current = e.shiftKey && g.kind === 'shape' ? squareFrom(g.start, world) : world;
        setPreview({ ...g });
        return;
      case 'draw': {
        const events = 'getCoalescedEvents' in e.nativeEvent ? e.nativeEvent.getCoalescedEvents() : [];
        for (const ev of events.length ? events : [e.nativeEvent]) {
          const w = toWorld(ev);
          g.points.push(Math.round(w.x * 10) / 10, Math.round(w.y * 10) / 10);
        }
        setPreview({ ...g, points: g.points.slice() });
        return;
      }
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    gestureRef.current = null;
    setPreview(null);
    if (!g) return;
    rootRef.current?.releasePointerCapture(e.pointerId);
    const s = store();
    if (!s.ctx) return;
    const z = maxZ(s.doc) + 1;
    switch (g.kind) {
      case 'move':
        if (g.started) s.endGesture();
        return;
      case 'resize':
      case 'rotate':
        s.endGesture();
        return;
      case 'shape': {
        let r = rectFromPoints(g.start, g.current);
        if (r.w * s.view.zoom < 6 && r.h * s.view.zoom < 6) {
          // Un clic sin arrastrar crea la figura con un tamaño cómodo.
          const { w, h } = shapeDef(g.shape).size;
          r = { x: g.start.x - w / 2, y: g.start.y - h / 2, w, h };
        }
        const props: ShapeProps = {
          shape: g.shape,
          fill: s.toolStyle.shapeFill,
          stroke: s.toolStyle.shapeStroke,
          strokeWidth: 2,
          html: '',
          plainText: '',
          fontSize: s.toolStyle.fontSize,
          fontFamily: s.toolStyle.fontFamily,
        };
        s.addElement(makeElement('shape', { ...r, w: Math.max(r.w, 24), h: Math.max(r.h, 24) }, props as unknown as Record<string, unknown>, z, s.ctx.workspaceId));
        s.setTool('select');
        return;
      }
      case 'arrow': {
        const under = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
        const targetId = under?.closest('[data-el]')?.getAttribute('data-el') ?? null;
        const color = s.toolStyle.arrowColor;
        if (g.sourceId && targetId && targetId !== g.sourceId && s.doc.elements[targetId]) {
          s.addConnection(g.sourceId, targetId, { color, width: 2 });
          s.setTool('select');
          return;
        }
        if (Math.hypot(g.current.x - g.start.x, g.current.y - g.start.y) * s.view.zoom < 8) return;
        const pad = 14;
        const { rect, points } = normalizeStroke([g.start.x, g.start.y, g.current.x, g.current.y], pad);
        const props: ShapeProps = {
          shape: 'arrow',
          stroke: color,
          strokeWidth: 2,
          x1: points[0],
          y1: points[1],
          x2: points[2],
          y2: points[3],
          vw: rect.w,
          vh: rect.h,
        };
        s.addElement(makeElement('shape', rect, props as unknown as Record<string, unknown>, z, s.ctx.workspaceId));
        s.setTool('select');
        return;
      }
      case 'draw': {
        const highlighter = g.tool === 'highlighter';
        const width = highlighter ? s.toolStyle.highlighterWidth : s.toolStyle.penWidth;
        const pts = simplify(g.points, Math.max(1, 1.5 / s.view.zoom));
        const { rect, points } = normalizeStroke(pts, width / 2 + 2);
        s.addElement(
          makeElement(
            highlighter ? 'highlighter' : 'drawing',
            rect,
            { points, vw: rect.w, vh: rect.h, width, color: highlighter ? s.toolStyle.highlighterColor : s.toolStyle.penColor },
            z,
            s.ctx.workspaceId,
          ),
          { select: false },
        );
        return;
      }
      default:
    }
  };

  const onDoubleClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const s = store();
    if (tool !== 'select' || !s.ctx) return;
    // El lienzo retiene el puntero durante los gestos, así que el destino real del
    // doble clic se busca por posición.
    const target = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null) ?? (e.target as HTMLElement);
    if (target.closest('[data-nodrag]') || target.closest('.formatbar')) return;
    const elId = target.closest('[data-el]')?.getAttribute('data-el');
    if (elId) {
      const el = s.doc.elements[elId];
      if (!el) return;
      // Como en Figma: el primer doble clic entra al grupo; el siguiente edita el texto.
      const deeper = drillDown(s.doc, elId, s.selection);
      if (deeper) {
        s.setSelection([deeper]);
        return;
      }
      if (isTextual(el)) {
        s.setSelection([elId]);
        s.setEditing(elId);
      }
      return;
    }
    if (!target.closest('[data-conn]')) createText(toWorld(e));
  };

  // ---------- Teclado ----------

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (dialogOpen() || isTypingTarget(e.target)) return;
      const s = store();
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (e.key === ' ' && !e.repeat) {
        setSpaceDown(true);
        e.preventDefault();
        return;
      }
      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) s.redo();
        else s.undo();
        return;
      }
      if (mod && key === 'y') return void (e.preventDefault(), s.redo());
      if (mod && key === 'd') return void (e.preventDefault(), s.duplicateSelection());
      if (mod && key === 'c' && s.selection.length) {
        // El evento «copy» también lo hace; esto asegura la copia interna aunque no llegue.
        s.copySelection();
        return;
      }
      if (mod && key === 'v' && !e.shiftKey) {
        pasteHandled.current = false;
        // Si en un momento no llega el evento «paste» del sistema, se pega la copia interna.
        window.setTimeout(() => {
          if (!pasteHandled.current && store().clipboard) store().paste();
          pasteHandled.current = true;
        }, 120);
        return;
      }
      if (mod && key === 'g') return void (e.preventDefault(), e.shiftKey ? s.ungroupSelection() : s.groupSelection());
      if (mod && (e.code === 'BracketRight' || key === ']' || key === '}')) {
        return void (e.preventDefault(), s.reorderSelection(e.shiftKey ? 'front' : 'forward'));
      }
      if (mod && (e.code === 'BracketLeft' || key === '[' || key === '{')) {
        return void (e.preventDefault(), s.reorderSelection(e.shiftKey ? 'back' : 'backward'));
      }
      if (mod && e.shiftKey && key === 'h') return void (e.preventDefault(), s.toggleHidden(s.selection));
      if (mod && e.shiftKey && key === 'l') return void (e.preventDefault(), s.toggleLocked(s.selection));
      if (mod && key === 'a') return void (e.preventDefault(), s.selectAll());
      if (mod && (key === '=' || key === '+')) return void (e.preventDefault(), s.controls?.zoomBy(1.2));
      if (mod && key === '-') return void (e.preventDefault(), s.controls?.zoomBy(1 / 1.2));
      if (mod && key === '0') return void (e.preventDefault(), s.controls?.resetZoom());
      if (e.shiftKey && key === '1') return void (e.preventDefault(), s.controls?.fit());
      if (mod) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        s.deleteSelection();
        return;
      }
      if (e.key === 'Escape') {
        if (s.selection.length) s.setSelection([]);
        else s.setTool('select');
        return;
      }
      if (e.key === 'Enter' && s.selection.length === 1) {
        const el = s.doc.elements[s.selection[0]!];
        if (el && isTextual(el)) {
          e.preventDefault();
          s.setEditing(el.id);
        }
        return;
      }
      if (e.key.startsWith('Arrow') && s.selection.length) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        s.patchElements(movableIds(s.doc, s.selection), (el) => ({ positionX: el.positionX + dx, positionY: el.positionY + dy }));
        return;
      }
      if ((key === 'i' || key === 'u') && !e.altKey) {
        e.preventDefault();
        void (async () => {
          try {
            await pickAndPlace(api, key === 'i' ? 'image' : 'audio', viewCenter());
          } catch (err) {
            notify(errorMessage(err), 'error');
          }
        })();
        return;
      }
      if (key === 'g' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        void startRecording().then((problem) => problem && notify(problem, 'error'));
        return;
      }
      const t = TOOL_KEYS[key];
      if (t && !e.altKey) s.setTool(t);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === ' ') setSpaceDown(false);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [store, api, notify, viewCenter]);

  // ---------- Copiar, cortar y pegar ----------

  useEffect(() => {
    const onCopy = (e: ClipboardEvent, cut = false) => {
      if (dialogOpen() || isTypingTarget(e.target)) return;
      const s = store();
      const els = s.selection.map((id) => s.doc.elements[id]).filter((x): x is CanvasElement => !!x);
      if (!els.length) return;
      e.preventDefault();
      s.copySelection();
      const text = els.map((el) => String(el.properties['plainText'] ?? el.properties['title'] ?? '')).filter(Boolean).join('\n');
      e.clipboardData?.setData('text/plain', text);
      e.clipboardData?.setData('application/x-eyi', '1');
      if (cut) s.deleteSelection();
    };
    const onPaste = async (e: ClipboardEvent) => {
      pasteHandled.current = true;
      if (dialogOpen() || isTypingTarget(e.target)) return;
      const s = store();
      if (!s.ctx || !e.clipboardData) return;
      const data = e.clipboardData;
      if (data.types.includes('application/x-eyi') && s.clipboard) {
        e.preventDefault();
        s.paste();
        return;
      }
      const files = [...data.files];
      if (files.length) {
        e.preventDefault();
        try {
          const rejected = await importFiles(api, files, viewCenter());
          if (rejected.length) notify(`No se pudo pegar: ${rejected.join(', ')}. Solo imágenes y audios.`, 'error');
        } catch (err) {
          notify(errorMessage(err), 'error');
        }
        return;
      }
      const text = data.getData('text/plain').trim();
      if (text) {
        e.preventDefault();
        const at = viewCenter();
        const el = makeElement(
          'text',
          { x: at.x - 150, y: at.y - 20, w: 300, h: 30 },
          { html: escapeHtml(text.slice(0, 20_000)), plainText: text.slice(0, 20_000), color: s.toolStyle.textColor, fontSize: s.toolStyle.fontSize, fontFamily: s.toolStyle.fontFamily },
          maxZ(s.doc) + 1,
          s.ctx.workspaceId,
        );
        s.addElement(el);
      }
    };
    const copy = (e: ClipboardEvent) => onCopy(e);
    const cut = (e: ClipboardEvent) => onCopy(e, true);
    const paste = (e: ClipboardEvent) => void onPaste(e);
    window.addEventListener('copy', copy);
    window.addEventListener('cut', cut);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('copy', copy);
      window.removeEventListener('cut', cut);
      window.removeEventListener('paste', paste);
    };
  }, [api, notify, store, viewCenter]);

  // ---------- Arrastrar archivos desde el explorador ----------

  const onDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDropActive(false);
    const files = [...e.dataTransfer.files];
    if (!files.length) return;
    try {
      const rejected = await importFiles(api, files, toWorld(e));
      if (rejected.length) notify(`No se pudo insertar: ${rejected.join(', ')}. Solo imágenes y audios.`, 'error');
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  // ---------- Pintado ----------

  const editingEl = editingId ? doc.elements[editingId] : undefined;
  const single = selection.length === 1 ? doc.elements[selection[0]!] : undefined;
  const selectedElements = selection
    .map((id) => doc.elements[id])
    .filter((x): x is CanvasElement => !!x && !isHidden(doc, x.id));
  const visible = sorted.filter((el) => !isGroup(el) && !isHidden(doc, el.id));
  const groupRect = selectedElements.length > 1 ? unionRect(selectedElements.map(elementBounds)) : null;
  const cursor = preview?.kind === 'pan' ? 'grabbing' : spaceDown ? 'grab' : CURSORS[tool];
  const gridSize = 22 * view.zoom;

  return (
    <div
      ref={rootRef}
      className={`canvas${pagesMode ? ' canvas--pages' : ''}${dropActive ? ' canvas--drop' : ''}`}
      style={{
        cursor,
        backgroundSize: view.zoom < 0.35 ? '0 0' : `${gridSize}px ${gridSize}px`,
        backgroundPosition: `${view.x}px ${view.y}px`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={onDoubleClick}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setDropActive(true);
        }
      }}
      onDragLeave={() => setDropActive(false)}
      onDrop={(e) => void onDrop(e)}
      onContextMenu={(e) => e.preventDefault()}
      onScroll={(e) => {
        // El lienzo nunca se desplaza como una página: la vista se mueve con su propia transformación.
        e.currentTarget.scrollTop = 0;
        e.currentTarget.scrollLeft = 0;
      }}
      aria-label="Lienzo"
      role="application"
    >
      <div
        className="canvas__world"
        style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}
      >
        {pagesMode && (
          <div className="page-sheet" style={{ width: PAGE.w, height: PAGE.h }}>
            <span className="page-sheet__label">Página 1 (A4 horizontal)</span>
          </div>
        )}
        <ConnectionsLayer connections={doc.connections} elements={doc.elements} selected={selectedSet} />
        {ctx &&
          visible.map((el) => (
            <ElementView key={el.id} el={el} editing={el.id === editingId} projectId={ctx.projectId} locked={isLocked(doc, el.id)} />
          ))}
        {preview && <GesturePreview g={preview} />}
      </div>

      {/* Selección y manijas, en coordenadas de pantalla para que tengan tamaño fijo. */}
      <div className="canvas__overlay">
        {selectedElements.map((el) => (
          <SelectionBox key={el.id} rect={elementRect(el)} rotation={el.rotation ?? 0} view={view} dashed={selectedElements.length > 1} />
        ))}
        {groupRect && <SelectionBox rect={groupRect} rotation={0} view={view} />}
        {single && !editingId && tool === 'select' && !isLocked(doc, single.id) && !isHidden(doc, single.id) && (
          <Handles
            rect={elementRect(single)}
            rotation={single.rotation ?? 0}
            view={view}
            handles={isGroup(single) ? [] : single.type === 'text' ? ['e', 'w'] : HANDLES}
          />
        )}
        {preview?.kind === 'rotate' && single && (
          <div className="angle-badge" style={angleBadgePos(elementBounds(single), view)}>
            {Math.round(single.rotation ?? 0)}°
          </div>
        )}
        {preview?.kind === 'marquee' && <Marquee g={preview} view={view} />}
        {!preview &&
          visible.map((el) => {
            const link = (el.properties as { link?: unknown }).link;
            const url = typeof link === 'string' ? normalizeWebUrl(link) : null;
            return url ? <LinkChip key={el.id} url={url} bounds={elementBounds(el)} view={view} /> : null;
          })}
      </div>

      {editingEl && <FormatBar rect={elementRect(editingEl)} view={view} />}
      <LinkPrompt />
      <RecorderBar />

      {loaded && visible.length === 0 && !preview && (
        <div className="canvas__hint" aria-hidden>
          <p className="canvas__hint-title">Tu lienzo está listo</p>
          <p>
            Elige una herramienta de arriba, haz doble clic para escribir o arrastra imágenes y audios
            desde tu computadora.
          </p>
        </div>
      )}
    </div>
  );
}

/** Contorno usado para que las flechas toquen el borde de la figura. */
function outlineOf(el: CanvasElement): 'rect' | 'ellipse' | 'diamond' {
  if (el.rotation) return 'rect';
  const shape = el.type === 'shape' ? (el.properties as unknown as ShapeProps).shape : undefined;
  return shape === 'ellipse' ? 'ellipse' : shape === 'diamond' ? 'diamond' : 'rect';
}

function toggle(list: string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

function squareFrom(a: Point, b: Point): Point {
  const size = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
  return { x: a.x + Math.sign(b.x - a.x || 1) * size, y: a.y + Math.sign(b.y - a.y || 1) * size };
}

// ---------- Conexiones entre elementos ----------

function ConnectionsLayer({
  connections,
  elements,
  selected,
}: {
  connections: Record<string, Connection>;
  elements: Record<string, CanvasElement>;
  selected: Set<string>;
}) {
  return (
    // Las flechas entre elementos van por encima de todo: así un fondo (p. ej. una imagen) no las tapa.
    <svg className="connections" width="1" height="1" overflow="visible" style={{ zIndex: 1_000_000 }}>
      {Object.values(connections).map((c) => {
        const a = elements[c.sourceElementId];
        const b = elements[c.targetElementId];
        if (!a || !b || isHidden({ elements, connections }, a.id) || isHidden({ elements, connections }, b.id)) return null;
        const p = c.properties as ConnectionProps;
        const ra = elementBounds(a);
        const rb = elementBounds(b);
        const start = edgePoint(ra, center(rb), outlineOf(a), 4);
        const end = edgePoint(rb, center(ra), outlineOf(b), 6);
        const width = p.width ?? 2;
        const head = arrowHead(start, end, 10 + width * 2);
        const color = cssColor(p.color);
        const isSel = selected.has(c.id);
        return (
          <g key={c.id}>
            {isSel && <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} className="connection__selected" style={{ strokeWidth: width + 6 }} />}
            <line
              x1={start.x}
              y1={start.y}
              x2={end.x}
              y2={end.y}
              stroke={color}
              strokeWidth={width}
              strokeLinecap="round"
              strokeDasharray={p.dashed ? `${width * 3} ${width * 2.5}` : undefined}
            />
            <polygon points={head.map((q) => `${q.x},${q.y}`).join(' ')} fill={color} />
            <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} className="hit" data-conn={c.id} />
          </g>
        );
      })}
    </svg>
  );
}

// ---------- Vista previa mientras se dibuja o se crea ----------

function GesturePreview({ g }: { g: Gesture }) {
  const style = useCanvasStore((s) => s.toolStyle);
  const elements = useCanvasStore((s) => s.doc.elements);
  if (g.kind === 'shape') {
    const r = rectFromPoints(g.start, g.current);
    const def = shapeDef(g.shape);
    if (def.path) {
      return (
        <svg className="preview-svg el--preview" width="1" height="1" overflow="visible">
          <path
            transform={`translate(${r.x} ${r.y})`}
            d={def.path(Math.max(r.w, 1), Math.max(r.h, 1)).outline}
            fill={cssColor(style.shapeFill)}
            stroke={cssColor(style.shapeStroke)}
            strokeWidth={2}
          />
        </svg>
      );
    }
    return (
      <div
        className={`el el--shape el--${g.shape} el--preview`}
        style={{ left: r.x, top: r.y, width: r.w, height: r.h, background: cssColor(style.shapeFill), borderColor: cssColor(style.shapeStroke), borderWidth: 2, zIndex: 1e6 }}
      />
    );
  }
  if (g.kind === 'arrow') {
    const src = g.sourceId ? elements[g.sourceId] : undefined;
    const start = src ? edgePoint(elementRect(src), g.current, outlineOf(src), 4) : g.start;
    const head = arrowHead(start, g.current, 14);
    const color = cssColor(style.arrowColor);
    return (
      <svg className="preview-svg" width="1" height="1" overflow="visible">
        <line x1={start.x} y1={start.y} x2={g.current.x} y2={g.current.y} stroke={color} strokeWidth={2} strokeLinecap="round" />
        <polygon points={head.map((q) => `${q.x},${q.y}`).join(' ')} fill={color} />
      </svg>
    );
  }
  if (g.kind === 'draw') {
    const highlighter = g.tool === 'highlighter';
    return (
      <svg className="preview-svg" width="1" height="1" overflow="visible">
        <path
          d={smoothPath(g.points)}
          fill="none"
          stroke={cssColor(highlighter ? style.highlighterColor : style.penColor)}
          strokeWidth={highlighter ? style.highlighterWidth : style.penWidth}
          strokeLinecap={highlighter ? 'square' : 'round'}
          strokeLinejoin="round"
          opacity={highlighter ? 0.45 : 1}
        />
      </svg>
    );
  }
  return null;
}

// ---------- Selección, manijas y barra de formato ----------

function screenRect(rect: Rect, view: { x: number; y: number; zoom: number }) {
  const p = worldToScreen(rect, view);
  return { left: p.x, top: p.y, width: rect.w * view.zoom, height: rect.h * view.zoom };
}

type ViewT = { x: number; y: number; zoom: number };

/** Caja en pantalla girada igual que el elemento (alrededor de su centro). */
function rotatedFrame(rect: Rect, view: ViewT, rotation: number): React.CSSProperties {
  return { ...screenRect(rect, view), transform: rotation ? `rotate(${rotation}deg)` : undefined };
}

function SelectionBox({ rect, view, dashed, rotation }: { rect: Rect; view: ViewT; dashed?: boolean; rotation: number }) {
  return <div className={`selbox${dashed ? ' selbox--item' : ''}`} style={rotatedFrame(rect, view, rotation)} />;
}

function Handles({ rect, view, handles, rotation }: { rect: Rect; view: ViewT; handles: Handle[]; rotation: number }) {
  const pos = (h: Handle) => ({
    left: h.includes('w') ? '0%' : h.includes('e') ? '100%' : '50%',
    top: h.includes('n') ? '0%' : h.includes('s') ? '100%' : '50%',
  });
  return (
    <div className="handles" style={rotatedFrame(rect, view, rotation)}>
      {handles.map((h) => (
        <div key={h} className={`handle handle--${h}`} data-handle={h} style={pos(h)} />
      ))}
      <div className="handle-stem" aria-hidden />
      <div className="handle handle--rotate" data-handle="rotate" title="Girar (Mayús: de a 15°)" />
    </div>
  );
}

function angleBadgePos(bounds: Rect, view: ViewT): React.CSSProperties {
  const p = worldToScreen({ x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h }, view);
  return { left: p.x, top: p.y + 14 };
}

/** Etiqueta con el link de un elemento, debajo de él. Un clic lo abre en el navegador. */
function LinkChip({ url, bounds, view }: { url: string; bounds: Rect; view: ViewT }) {
  const api = useApi();
  const notify = useAppStore((st) => st.notify);
  const p = worldToScreen({ x: bounds.x, y: bounds.y + bounds.h }, view);
  return (
    <button
      type="button"
      className="link-chip"
      style={{ left: p.x, top: p.y + 6 }}
      title={`${url}\nClic para abrir en el navegador`}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onClick={() => api.system.openExternal(url).catch((err) => notify(errorMessage(err), 'error'))}
    >
      <Link2 size={12} aria-hidden /> {linkLabel(url)}
    </button>
  );
}

function Marquee({ g, view }: { g: Extract<Gesture, { kind: 'marquee' }>; view: { x: number; y: number; zoom: number } }) {
  return <div className="marquee" style={screenRect(rectFromPoints(g.start, g.current), view)} />;
}

const HIGHLIGHT = 'rgb(255, 216, 77)';

function FormatBar({ rect, view }: { rect: Rect; view: { x: number; y: number; zoom: number } }) {
  const r = screenRect(rect, view);
  const exec = (cmd: string, value?: string) => {
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand(cmd, false, value);
  };
  const toggleHighlight = () => {
    document.execCommand('styleWithCSS', false, 'true');
    const current = String(document.queryCommandValue('hiliteColor')).replace(/\s/g, '');
    document.execCommand('hiliteColor', false, current === HIGHLIGHT.replace(/\s/g, '') ? 'transparent' : '#FFD84D');
  };
  const buttons = [
    { label: 'Negrita (Ctrl+B)', icon: Bold, run: () => exec('bold') },
    { label: 'Cursiva (Ctrl+I)', icon: Italic, run: () => exec('italic') },
    { label: 'Subrayado (Ctrl+U)', icon: Underline, run: () => exec('underline') },
    { label: 'Resaltar', icon: Highlighter, run: toggleHighlight },
    { label: 'Link a una página web (Ctrl+K)', icon: Link2, run: openLinkPrompt },
    { label: 'Quitar formato', icon: RemoveFormatting, run: () => exec('removeFormat') },
  ];
  return (
    <div
      className="formatbar"
      style={{ left: r.left, top: Math.max(8, r.top - 46) }}
      onPointerDown={(e) => e.preventDefault()}
      onMouseDown={(e) => e.preventDefault()}
      role="toolbar"
      aria-label="Formato de texto"
    >
      {buttons.map(({ label, icon: Icon, run }) => (
        <button key={label} type="button" className="formatbar__btn" title={label} aria-label={label} onClick={run}>
          <Icon size={16} />
        </button>
      ))}
    </div>
  );
}
