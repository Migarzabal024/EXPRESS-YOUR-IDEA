import type { CanvasElement } from '@eyi/core';
import type { Doc, ShapeProps } from './model';
import { shapeDef } from './shapes';
import { center, elementBounds, rotateAround, unionRect } from './geometry';

/**
 * Capas y grupos del lienzo (funciones puras, sin estado).
 *
 * - Cada elemento tiene un padre (`parentGroupId`): null = nivel principal, o el id de un
 *   elemento de tipo `group`. Los grupos pueden contener otros grupos.
 * - El orden de apilado (qué queda encima) es el `zIndex`. Se mantiene coherente con el
 *   árbol: los hijos de un grupo quedan siempre juntos y el grupo ocupa ese lugar.
 * - Nombre, visibilidad y bloqueo viven en `properties` (`name`, `hidden`, `locked`).
 */

const ROOT = '';
type ParentKey = string; // ROOT o id de grupo

const keyOf = (parentId: string | null | undefined): ParentKey => parentId ?? ROOT;

export const isGroup = (el: CanvasElement | undefined): boolean => el?.type === 'group';

export function parentOf(doc: Doc, id: string): CanvasElement | undefined {
  const pid = doc.elements[id]?.parentGroupId;
  return pid ? doc.elements[pid] : undefined;
}

const byOrder = (a: CanvasElement, b: CanvasElement) =>
  a.zIndex - b.zIndex || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);

/** Hijos directos, de atrás hacia adelante. */
export function childrenOf(doc: Doc, parentId: string | null): CanvasElement[] {
  const key = keyOf(parentId);
  return Object.values(doc.elements)
    .filter((el) => keyOf(validParent(doc, el)) === key)
    .sort(byOrder);
}

/** El padre declarado, si existe y es un grupo; si no, null (se trata como nivel principal). */
function validParent(doc: Doc, el: CanvasElement): string | null {
  const pid = el.parentGroupId;
  return pid && isGroup(doc.elements[pid]) && pid !== el.id ? pid : null;
}

/** Ancestros desde el más externo hasta el padre directo. */
export function ancestorsOf(doc: Doc, id: string): CanvasElement[] {
  const out: CanvasElement[] = [];
  const seen = new Set<string>([id]);
  let el = doc.elements[id];
  while (el) {
    const pid = validParent(doc, el);
    if (!pid || seen.has(pid)) break;
    seen.add(pid);
    el = doc.elements[pid];
    if (el) out.unshift(el);
  }
  return out;
}

export function descendantsOf(doc: Doc, id: string): CanvasElement[] {
  const out: CanvasElement[] = [];
  const walk = (pid: string) => {
    for (const c of childrenOf(doc, pid)) {
      out.push(c);
      if (isGroup(c)) walk(c.id);
    }
  };
  if (isGroup(doc.elements[id])) walk(id);
  return out;
}

export function isHidden(doc: Doc, id: string): boolean {
  const el = doc.elements[id];
  if (!el) return true;
  return !!el.properties['hidden'] || ancestorsOf(doc, id).some((a) => !!a.properties['hidden']);
}

export function isLocked(doc: Doc, id: string): boolean {
  const el = doc.elements[id];
  if (!el) return false;
  return !!el.properties['locked'] || ancestorsOf(doc, id).some((a) => !!a.properties['locked']);
}

/** Ids seleccionados más todos sus descendientes. */
export function withDescendants(doc: Doc, ids: Iterable<string>): Set<string> {
  const out = new Set<string>();
  for (const id of ids) {
    if (!doc.elements[id]) continue;
    out.add(id);
    for (const d of descendantsOf(doc, id)) out.add(d.id);
  }
  return out;
}

/** Quita de la lista los elementos cuyo ancestro también está en ella. */
export function topmostOnly(doc: Doc, ids: string[]): string[] {
  const set = new Set(ids);
  return ids.filter((id) => !ancestorsOf(doc, id).some((a) => set.has(a.id)));
}

/**
 * Qué se selecciona al hacer clic sobre `id` en el lienzo, como en Figma: el grupo más
 * externo, salvo que ya se esté trabajando dentro de ese grupo (algo seleccionado comparte
 * nivel con uno de sus ancestros).
 */
export function selectableFor(doc: Doc, id: string, selection: string[]): string {
  const chain = [...ancestorsOf(doc, id).map((a) => a.id), id];
  const sel = new Set(selection);
  for (let level = chain.length - 1; level >= 0; level--) {
    const candidate = chain[level]!;
    if (sel.has(candidate)) return candidate;
    const parent = level === 0 ? null : chain[level - 1]!;
    if (level > 0 && selection.some((s) => doc.elements[s] && validParent(doc, doc.elements[s]!) === parent)) {
      return candidate;
    }
  }
  return chain[0]!;
}

/** Doble clic: baja un nivel dentro del grupo hacia `id`. Devuelve null si no hay más niveles. */
export function drillDown(doc: Doc, id: string, selection: string[]): string | null {
  const chain = [...ancestorsOf(doc, id).map((a) => a.id), id];
  const current = selectableFor(doc, id, selection);
  const level = chain.indexOf(current);
  return level >= 0 && level < chain.length - 1 ? chain[level + 1]! : null;
}

// ---------- Orden ----------

/**
 * Reasigna los zIndex recorriendo el árbol (de atrás hacia adelante). `overrides` permite
 * indicar el nuevo orden de los hijos de algunos padres.
 */
export function flatten(doc: Doc, overrides?: Map<ParentKey, string[]>): Doc {
  const elements = { ...doc.elements };
  let changed = false;
  let z = 0;
  const visited = new Set<string>();
  const walk = (parentId: string | null) => {
    const key = keyOf(parentId);
    const order = overrides?.get(key) ?? childrenOf(doc, parentId).map((c) => c.id);
    for (const id of order) {
      const el = elements[id];
      if (!el || visited.has(id)) continue;
      visited.add(id);
      if (isGroup(el)) walk(id);
      z += 1;
      if (el.zIndex !== z || keyOf(el.parentGroupId) !== key) {
        elements[id] = { ...el, zIndex: z, parentGroupId: parentId };
        changed = true;
      }
    }
  };
  walk(null);
  // Elementos huérfanos (p. ej. un ciclo dañado en el archivo): al nivel principal.
  for (const el of Object.values(elements).sort(byOrder)) {
    if (visited.has(el.id)) continue;
    z += 1;
    elements[el.id] = { ...el, zIndex: z, parentGroupId: null };
    changed = true;
  }
  return changed ? { ...doc, elements } : doc;
}

/**
 * Mantiene los grupos coherentes: elimina los grupos vacíos, ajusta el recuadro de cada
 * grupo al de su contenido y ordena el apilado según el árbol.
 */
export function normalize(doc: Doc): Doc {
  const hasGroups = Object.values(doc.elements).some(isGroup);
  const hasParents = Object.values(doc.elements).some((e) => e.parentGroupId);
  if (!hasGroups && !hasParents) return doc;

  let next = doc;
  // 1) Grupos vacíos fuera (repetir: al quitar uno, su padre puede quedar vacío).
  for (let guard = 0; guard < 50; guard++) {
    const empty = Object.values(next.elements).filter((g) => isGroup(g) && childrenOf(next, g.id).length === 0);
    if (empty.length === 0) break;
    const elements = { ...next.elements };
    for (const g of empty) delete elements[g.id];
    next = { ...next, elements };
  }
  next = flatten(next);

  // 2) Recuadros de los grupos, de los más internos a los más externos.
  const groups = Object.values(next.elements)
    .filter(isGroup)
    .sort((a, b) => ancestorsOf(next, b.id).length - ancestorsOf(next, a.id).length);
  let elements = next.elements;
  for (const g of groups) {
    const kids = childrenOf({ ...next, elements }, g.id);
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (const k of kids) {
      // Con elementos girados, el grupo abarca el recuadro que ocupan girados.
      const b = elementBounds(k);
      x1 = Math.min(x1, b.x);
      y1 = Math.min(y1, b.y);
      x2 = Math.max(x2, b.x + b.w);
      y2 = Math.max(y2, b.y + b.h);
    }
    if (!Number.isFinite(x1)) continue;
    const box = { positionX: x1, positionY: y1, width: Math.max(1, x2 - x1), height: Math.max(1, y2 - y1) };
    const cur = elements[g.id]!;
    if (cur.positionX !== box.positionX || cur.positionY !== box.positionY || cur.width !== box.width || cur.height !== box.height) {
      if (elements === next.elements) elements = { ...elements };
      elements[g.id] = { ...cur, ...box };
    }
  }
  return elements === next.elements ? next : { ...next, elements };
}

/** Lista de hermanos (ids, de atrás hacia adelante) de cada padre afectado. */
function siblingLists(doc: Doc, parents: Iterable<string | null>): Map<ParentKey, string[]> {
  const map = new Map<ParentKey, string[]>();
  for (const p of parents) map.set(keyOf(p), childrenOf(doc, p).map((c) => c.id));
  return map;
}

/** Al frente, atrás, una capa más arriba o más abajo, dentro de su mismo grupo. */
export function reorder(doc: Doc, ids: string[], where: 'front' | 'back' | 'forward' | 'backward'): Doc {
  const top = topmostOnly(doc, ids.filter((id) => doc.elements[id]));
  if (top.length === 0) return doc;
  const parents = new Set(top.map((id) => validParent(doc, doc.elements[id]!)));
  const lists = siblingLists(doc, parents);
  const moving = new Set(top);
  for (const [key, list] of lists) {
    const sel = list.filter((id) => moving.has(id));
    if (sel.length === 0) continue;
    let next: string[];
    if (where === 'front') next = [...list.filter((id) => !moving.has(id)), ...sel];
    else if (where === 'back') next = [...sel, ...list.filter((id) => !moving.has(id))];
    else {
      next = [...list];
      const step = where === 'forward' ? 1 : -1;
      const indices = next.map((id, i) => (moving.has(id) ? i : -1)).filter((i) => i >= 0);
      if (step === 1) indices.reverse();
      for (const i of indices) {
        const j = i + step;
        if (j < 0 || j >= next.length || moving.has(next[j]!)) continue;
        [next[i], next[j]] = [next[j]!, next[i]!];
      }
    }
    lists.set(key, next);
  }
  return flatten(doc, lists);
}

/**
 * Mueve capas en el panel: encima o debajo de `targetId`, o dentro del grupo `targetId`
 * (quedan arriba de todo dentro del grupo).
 */
export function moveLayers(doc: Doc, ids: string[], targetId: string, position: 'above' | 'below' | 'inside'): Doc {
  const target = doc.elements[targetId];
  if (!target) return doc;
  const moving = topmostOnly(doc, ids.filter((id) => doc.elements[id] && id !== targetId));
  if (moving.length === 0) return doc;
  const newParent = position === 'inside' && isGroup(target) ? targetId : validParent(doc, target);
  // Un grupo no puede entrar en sí mismo ni en uno de sus descendientes.
  if (newParent && moving.some((id) => id === newParent || ancestorsOf(doc, newParent).some((a) => a.id === id))) return doc;

  const oldParents = new Set(moving.map((id) => validParent(doc, doc.elements[id]!)));
  const lists = siblingLists(doc, [...oldParents, newParent]);
  for (const [key, list] of lists) lists.set(key, list.filter((id) => !moving.includes(id)));
  const order = moving.slice().sort((a, b) => byOrder(doc.elements[a]!, doc.elements[b]!));
  const dest = lists.get(keyOf(newParent))!;
  if (position === 'inside') dest.push(...order);
  else {
    const at = dest.indexOf(targetId);
    dest.splice(position === 'above' ? at + 1 : at, 0, ...order);
  }
  return normalize(flatten(doc, lists));
}

/**
 * Gira lo seleccionado `delta` grados. Un elemento suelto gira sobre su centro; un grupo o
 * varios elementos giran juntos alrededor del centro del conjunto. Lo bloqueado no gira.
 */
export function rotateIds(base: Doc, ids: string[], delta: number): Doc {
  const top = topmostOnly(base, ids.filter((id) => base.elements[id] && !isLocked(base, id)));
  if (top.length === 0 || !delta) return base;
  const single = top.length === 1 && !isGroup(base.elements[top[0]!]);
  const box = unionRect(top.map((id) => elementBounds(base.elements[id]!)));
  if (!box) return base;
  const pivot = center(box);
  const elements = { ...base.elements };
  for (const id of withDescendants(base, top)) {
    const el = base.elements[id]!;
    if (isGroup(el) || isLocked(base, id)) continue;
    const origin = { x: el.positionX, y: el.positionY, w: el.width, h: el.height, rotation: el.rotation ?? 0 };
    const next = single
      ? { rotation: rotateAround(origin, { x: el.positionX + el.width / 2, y: el.positionY + el.height / 2 }, delta).rotation }
      : rotateAround(origin, pivot, delta);
    elements[id] = { ...el, ...next };
  }
  return { ...base, elements };
}

/** Nombre que se muestra en el panel de capas. */
export function layerName(el: CanvasElement): string {
  const p = el.properties as Record<string, unknown>;
  if (typeof p['name'] === 'string' && p['name'].trim()) return p['name'];
  const text = typeof p['plainText'] === 'string' ? p['plainText'].replace(/\s+/g, ' ').trim() : '';
  const snippet = text.length > 28 ? `${text.slice(0, 28)}…` : text;
  switch (el.type) {
    case 'group':
      return 'Grupo';
    case 'text':
      return snippet || 'Texto';
    case 'note':
      return snippet ? `Nota: ${snippet}` : 'Nota';
    case 'shape': {
      const shape = (p as unknown as ShapeProps).shape;
      const base = shape === 'arrow' ? 'Flecha' : shapeDef(shape).name;
      return snippet ? `${base}: ${snippet}` : base;
    }
    case 'drawing':
      return 'Dibujo';
    case 'highlighter':
      return 'Resaltado';
    case 'image':
    case 'audio':
      return typeof p['title'] === 'string' ? p['title'] : el.type === 'image' ? 'Imagen' : 'Audio';
    default:
      return 'Elemento';
  }
}
