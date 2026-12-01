import { create } from 'zustand';
import { newId, nowIso, type CanvasDoc, type CanvasElement, type Connection } from '@eyi/core';
import {
  DEFAULT_TOOL_STYLE,
  EMPTY_DOC,
  type ConnectionProps,
  type Doc,
  type ToolId,
  type ToolStyle,
  type View,
} from './model';
import {
  ancestorsOf,
  isGroup,
  isHidden,
  isLocked,
  moveLayers,
  normalize,
  reorder,
  rotateIds,
  topmostOnly,
  withDescendants,
} from './layers';

export interface CanvasContext {
  folderPath: string;
  workspaceId: string;
  projectId: string;
}

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

const HISTORY_LIMIT = 200;

interface CanvasState {
  ctx: CanvasContext | null;
  loaded: boolean;
  doc: Doc;
  /** Ids seleccionados (elementos y conexiones). */
  selection: string[];
  tool: ToolId;
  view: View;
  editingId: string | null;
  toolStyle: ToolStyle;
  past: Doc[];
  future: Doc[];
  /** Aumenta con cada cambio del contenido (dispara el guardado automático). */
  version: number;
  viewVersion: number;
  saveState: SaveState;
  clipboard: { elements: CanvasElement[]; connections: Connection[] } | null;
  /** Base de un gesto en curso (mover, redimensionar) para deshacerlo de una vez. */
  gestureBase: Doc | null;
  /** Aumenta cuando se importa un recurso (refresca el panel de recursos). */
  assetsVersion: number;
  /** Acciones de la vista que registra el lienzo montado (zoom, ajustar, enfocar). */
  controls: CanvasControls | null;

  load(ctx: CanvasContext, data: CanvasDoc, initialView: View): void;
  unload(): void;
  setTool(tool: ToolId): void;
  setView(view: View): void;
  setSelection(ids: string[]): void;
  setEditing(id: string | null): void;
  setToolStyle(patch: Partial<ToolStyle>): void;
  setSaveState(s: SaveState): void;

  /** Cambio con historial (se puede deshacer). */
  commit(mutate: (doc: Doc) => Doc): void;
  beginGesture(): void;
  /** Cambio durante un gesto: no crea un paso de historial por cada movimiento. */
  updateDuringGesture(mutate: (doc: Doc) => Doc): void;
  endGesture(): void;
  undo(): void;
  redo(): void;

  addElement(el: CanvasElement, opts?: { select?: boolean; edit?: boolean }): void;
  patchElements(ids: string[], patch: (el: CanvasElement) => Partial<CanvasElement>): void;
  patchProps(ids: string[], props: Record<string, unknown>): void;
  patchConnections(ids: string[], props: Partial<ConnectionProps>): void;
  addConnection(sourceId: string, targetId: string, props: ConnectionProps): void;
  deleteSelection(): void;
  duplicateSelection(): void;
  copySelection(): void;
  paste(offset?: number): void;
  reorderSelection(where: 'front' | 'back' | 'forward' | 'backward'): void;
  selectAll(): void;
  /** Agrupa lo seleccionado (Ctrl+G). */
  groupSelection(): void;
  /** Separa los grupos seleccionados (Ctrl+Mayús+G). */
  ungroupSelection(): void;
  /** Panel de capas: mover encima, debajo o dentro de otra capa. */
  moveLayers(ids: string[], targetId: string, position: 'above' | 'below' | 'inside'): void;
  toggleHidden(ids: string[]): void;
  toggleLocked(ids: string[]): void;
  renameLayer(id: string, name: string): void;
  /** Gira lo seleccionado (botones de 90° y campo de grados). */
  rotateSelection(delta: number): void;
  /** Ajusta la altura al contenido sin crear un paso de historial. */
  syncHeight(id: string, height: number): void;
  bumpAssets(): void;
  setControls(c: CanvasControls | null): void;
}

export interface CanvasControls {
  zoomBy(factor: number): void;
  resetZoom(): void;
  fit(): void;
  focus(elementId: string): void;
  /** Centro de la vista en coordenadas del lienzo. */
  viewCenter(): { x: number; y: number };
}

/** Marca como modificados los elementos cuyo objeto cambió (el guardado solo escribe esos). */
function touch(prev: Doc, next: Doc): Doc {
  const now = nowIso();
  let elements = next.elements;
  let changed = false;
  for (const [id, el] of Object.entries(next.elements)) {
    const before = prev.elements[id];
    if (before !== el && (!before || before.updatedAt === el.updatedAt)) {
      if (!changed) {
        elements = { ...next.elements };
        changed = true;
      }
      elements[id] = { ...el, updatedAt: now };
    }
  }
  return changed ? { ...next, elements } : next;
}

export function maxZ(doc: Doc): number {
  let z = 0;
  for (const el of Object.values(doc.elements)) z = Math.max(z, el.zIndex);
  return z;
}

export function makeElement(
  type: CanvasElement['type'],
  rect: { x: number; y: number; w: number; h: number },
  properties: Record<string, unknown>,
  zIndex: number,
  workspaceId: string,
): CanvasElement {
  const now = nowIso();
  return {
    id: newId(),
    workspaceId,
    pageId: null,
    parentGroupId: null,
    type,
    positionX: Math.round(rect.x),
    positionY: Math.round(rect.y),
    width: Math.max(1, Math.round(rect.w)),
    height: Math.max(1, Math.round(rect.h)),
    rotation: 0,
    zIndex,
    properties,
    createdAt: now,
    updatedAt: now,
  };
}

const withoutIds = (doc: Doc, selected: Set<string>): Doc => {
  // Eliminar un grupo elimina también todo lo que contiene.
  const ids = new Set([...withDescendants(doc, selected), ...[...selected].filter((id) => doc.connections[id])]);
  const elements = { ...doc.elements };
  const connections = { ...doc.connections };
  for (const id of ids) {
    delete elements[id];
    delete connections[id];
  }
  // Las conexiones que quedan sin uno de sus extremos también se eliminan.
  for (const [id, c] of Object.entries(connections)) {
    if (!elements[c.sourceElementId] || !elements[c.targetElementId]) delete connections[id];
  }
  return { elements, connections };
};

export const useCanvasStore = create<CanvasState>((set, get) => {
  const pushHistory = (base: Doc, next: Doc) => {
    const { past, version } = get();
    set({
      doc: next,
      past: [...past.slice(-(HISTORY_LIMIT - 1)), base],
      future: [],
      version: version + 1,
    });
  };

  return {
    ctx: null,
    loaded: false,
    doc: EMPTY_DOC,
    selection: [],
    tool: 'select',
    view: { x: 0, y: 0, zoom: 1 },
    editingId: null,
    toolStyle: DEFAULT_TOOL_STYLE,
    past: [],
    future: [],
    version: 0,
    viewVersion: 0,
    saveState: 'idle',
    clipboard: null,
    gestureBase: null,
    assetsVersion: 0,
    controls: null,

    load: (ctx, data, initialView) => {
      const elements: Record<string, CanvasElement> = {};
      for (const el of data.elements) elements[el.id] = el;
      const connections: Record<string, Connection> = {};
      for (const c of data.connections) connections[c.id] = c;
      set({
        ctx,
        loaded: true,
        doc: { elements, connections },
        selection: [],
        editingId: null,
        past: [],
        future: [],
        version: 0,
        viewVersion: 0,
        saveState: 'saved',
        gestureBase: null,
        view: data.viewport
          ? { x: data.viewport.offsetX, y: data.viewport.offsetY, zoom: data.viewport.zoom }
          : initialView,
      });
    },

    unload: () => set({ ctx: null, loaded: false, doc: EMPTY_DOC, selection: [], editingId: null, past: [], future: [] }),

    setTool: (tool) => set({ tool, editingId: null }),
    setView: (view) => set({ view, viewVersion: get().viewVersion + 1 }),
    setSelection: (selection) => set({ selection }),
    setEditing: (editingId) => set({ editingId }),
    setToolStyle: (patch) => set({ toolStyle: { ...get().toolStyle, ...patch } }),
    setSaveState: (saveState) => set({ saveState }),

    commit: (mutate) => {
      const base = get().doc;
      const next = touch(base, normalize(mutate(base)));
      if (next !== base) pushHistory(base, next);
    },

    beginGesture: () => set({ gestureBase: get().doc }),

    updateDuringGesture: (mutate) => {
      const prev = get().doc;
      set({ doc: touch(prev, normalize(mutate(prev))), version: get().version + 1 });
    },

    endGesture: () => {
      const { gestureBase, doc, past } = get();
      if (gestureBase && gestureBase !== doc) {
        set({ past: [...past.slice(-(HISTORY_LIMIT - 1)), gestureBase], future: [], gestureBase: null });
      } else set({ gestureBase: null });
    },

    undo: () => {
      const { past, future, doc, version, selection } = get();
      const prev = past[past.length - 1];
      if (!prev) return;
      set({
        doc: prev,
        past: past.slice(0, -1),
        future: [doc, ...future],
        version: version + 1,
        editingId: null,
        selection: selection.filter((id) => prev.elements[id] || prev.connections[id]),
      });
    },

    redo: () => {
      const { past, future, doc, version, selection } = get();
      const next = future[0];
      if (!next) return;
      set({
        doc: next,
        past: [...past, doc],
        future: future.slice(1),
        version: version + 1,
        editingId: null,
        selection: selection.filter((id) => next.elements[id] || next.connections[id]),
      });
    },

    addElement: (el, opts = {}) => {
      get().commit((doc) => ({ ...doc, elements: { ...doc.elements, [el.id]: el } }));
      if (opts.select !== false) set({ selection: [el.id] });
      if (opts.edit) set({ editingId: el.id });
    },

    patchElements: (ids, patch) => {
      get().commit((doc) => {
        const elements = { ...doc.elements };
        let changed = false;
        for (const id of ids) {
          const el = elements[id];
          if (!el) continue;
          elements[id] = { ...el, ...patch(el) };
          changed = true;
        }
        return changed ? { ...doc, elements } : doc;
      });
    },

    patchProps: (ids, props) => {
      get().patchElements(ids, (el) => ({ properties: { ...el.properties, ...props } }));
    },

    patchConnections: (ids, props) => {
      get().commit((doc) => {
        const connections = { ...doc.connections };
        let changed = false;
        for (const id of ids) {
          const c = connections[id];
          if (!c) continue;
          connections[id] = { ...c, properties: { ...c.properties, ...props } };
          changed = true;
        }
        return changed ? { ...doc, connections } : doc;
      });
    },

    addConnection: (sourceId, targetId, props) => {
      const ctx = get().ctx;
      if (!ctx || sourceId === targetId) return;
      const exists = Object.values(get().doc.connections).some(
        (c) => c.sourceElementId === sourceId && c.targetElementId === targetId,
      );
      if (exists) return;
      const conn: Connection = {
        id: newId(),
        workspaceId: ctx.workspaceId,
        sourceElementId: sourceId,
        targetElementId: targetId,
        type: 'straight',
        properties: { ...props },
      };
      get().commit((doc) => ({ ...doc, connections: { ...doc.connections, [conn.id]: conn } }));
      set({ selection: [conn.id] });
    },

    deleteSelection: () => {
      const { selection } = get();
      if (selection.length === 0) return;
      get().commit((doc) => withoutIds(doc, new Set(selection)));
      set({ selection: [], editingId: null });
    },

    copySelection: () => {
      const { selection, doc } = get();
      const ids = withDescendants(doc, selection);
      const elements = [...ids].map((id) => doc.elements[id]!).filter(Boolean);
      if (elements.length === 0) return;
      const connections = Object.values(doc.connections).filter(
        (c) => ids.has(c.sourceElementId) && ids.has(c.targetElementId),
      );
      set({ clipboard: { elements, connections } });
    },

    paste: (offset = 24) => {
      const { clipboard, ctx } = get();
      if (!clipboard || !ctx) return;
      const idMap = new Map<string, string>();
      let z = maxZ(get().doc);
      const now = nowIso();
      for (const el of clipboard.elements) idMap.set(el.id, newId());
      const current = get().doc;
      const elements = [...clipboard.elements]
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((el) => {
          const id = idMap.get(el.id)!;
          const parent = el.parentGroupId
            ? (idMap.get(el.parentGroupId) ?? (current.elements[el.parentGroupId] ? el.parentGroupId : null))
            : null;
          return {
            ...el,
            parentGroupId: parent,
            id,
            workspaceId: ctx.workspaceId,
            positionX: el.positionX + offset,
            positionY: el.positionY + offset,
            zIndex: ++z,
            createdAt: now,
            updatedAt: now,
          };
        });
      const connections = clipboard.connections.map((c) => ({
        ...c,
        id: newId(),
        workspaceId: ctx.workspaceId,
        sourceElementId: idMap.get(c.sourceElementId)!,
        targetElementId: idMap.get(c.targetElementId)!,
      }));
      get().commit((doc) => ({
        elements: { ...doc.elements, ...Object.fromEntries(elements.map((e) => [e.id, e])) },
        connections: { ...doc.connections, ...Object.fromEntries(connections.map((c) => [c.id, c])) },
      }));
      // Pegar otra vez desplaza un poco más, como en otras apps de diseño.
      set({
        selection: topmostOnly(get().doc, elements.map((e) => e.id)),
        clipboard: { elements: elements, connections },
      });
    },

    duplicateSelection: () => {
      const prevClipboard = get().clipboard;
      get().copySelection();
      get().paste();
      set({ clipboard: prevClipboard });
    },

    reorderSelection: (where) => {
      const { selection } = get();
      get().commit((d) => reorder(d, selection, where));
    },

    groupSelection: () => {
      const { selection, doc, ctx } = get();
      const ids = topmostOnly(doc, selection.filter((id) => doc.elements[id]));
      if (!ctx || ids.length < 2) return;
      // El grupo nuevo queda donde estaba la capa de más arriba, dentro de su mismo padre.
      const topmost = ids.reduce((a, b) => (doc.elements[a]!.zIndex >= doc.elements[b]!.zIndex ? a : b));
      const parent = doc.elements[topmost]!.parentGroupId ?? null;
      const n = Object.values(doc.elements).filter(isGroup).length + 1;
      const group = makeElement('group', { x: 0, y: 0, w: 1, h: 1 }, { name: `Grupo ${n}` }, doc.elements[topmost]!.zIndex, ctx.workspaceId);
      group.parentGroupId = parent;
      get().commit((d) => {
        const elements = { ...d.elements, [group.id]: group };
        for (const id of ids) elements[id] = { ...elements[id]!, parentGroupId: group.id };
        return { ...d, elements };
      });
      set({ selection: [group.id], editingId: null });
    },

    ungroupSelection: () => {
      const { selection, doc } = get();
      const groups = selection.filter((id) => isGroup(doc.elements[id]));
      if (groups.length === 0) return;
      const freed: string[] = [];
      get().commit((d) => {
        let next = d;
        for (const gid of groups) {
          const g = next.elements[gid];
          if (!g) continue;
          const kids = Object.values(next.elements).filter((e) => e.parentGroupId === gid).map((e) => e.id);
          freed.push(...kids);
          // Los hijos ocupan el lugar del grupo, en el mismo orden.
          next = moveLayers(next, kids, gid, 'below');
          const elements = { ...next.elements };
          delete elements[gid];
          next = { ...next, elements };
        }
        return next;
      });
      set({ selection: freed.filter((id) => get().doc.elements[id]) });
    },

    moveLayers: (ids, targetId, position) => {
      get().commit((d) => moveLayers(d, ids, targetId, position));
    },

    toggleHidden: (ids) => {
      const doc = get().doc;
      const valid = ids.filter((id) => doc.elements[id]);
      if (!valid.length) return;
      const hide = !valid.every((id) => doc.elements[id]!.properties['hidden']);
      get().patchProps(valid, { hidden: hide });
      if (hide) set({ selection: get().selection.filter((id) => !valid.includes(id)) });
    },

    toggleLocked: (ids) => {
      const doc = get().doc;
      const valid = ids.filter((id) => doc.elements[id]);
      if (!valid.length) return;
      const lock = !valid.every((id) => doc.elements[id]!.properties['locked']);
      get().patchProps(valid, { locked: lock });
    },

    rotateSelection: (delta) => {
      const { selection } = get();
      get().commit((d) => rotateIds(d, selection, delta));
    },

    renameLayer: (id, name) => {
      const el = get().doc.elements[id];
      if (!el || (el.properties['name'] ?? '') === name.trim()) return;
      get().patchProps([id], { name: name.trim() || undefined });
    },

    selectAll: () => {
      const doc = get().doc;
      const visible = Object.keys(doc.elements).filter((id) => !isHidden(doc, id) && !isLocked(doc, id));
      set({ selection: topmostOnly(doc, visible) });
    },

    bumpAssets: () => set({ assetsVersion: get().assetsVersion + 1 }),
    setControls: (controls) => set({ controls }),

    syncHeight: (id, height) => {
      const { doc, version } = get();
      const el = doc.elements[id];
      if (!el) return;
      const updated = { ...el, height: Math.round(height), updatedAt: nowIso() };
      const next = { ...doc, elements: { ...doc.elements, [id]: updated } };
      // Si está dentro de un grupo, el recuadro del grupo también cambia.
      set({ doc: ancestorsOf(next, id).length ? touch(doc, normalize(next)) : next, version: version + 1 });
    },
  };
});
