import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Circle,
  Eye,
  EyeOff,
  Folder,
  FolderOpen,
  Group,
  Highlighter,
  Image,
  Lock,
  LockOpen,
  Music,
  MoveUpRight,
  Pencil,
  Shapes,
  Square,
  StickyNote,
  Type,
  Ungroup,
  type LucideIcon,
} from 'lucide-react';
import type { CanvasElement } from '@eyi/core';
import { useCanvasStore } from './canvas-store';
import { ancestorsOf, childrenOf, isGroup, layerName } from './layers';
import type { ShapeProps } from './model';

function iconFor(el: CanvasElement, open: boolean): LucideIcon {
  switch (el.type) {
    case 'group':
      return open ? FolderOpen : Folder;
    case 'text':
      return Type;
    case 'note':
      return StickyNote;
    case 'shape': {
      const shape = (el.properties as unknown as ShapeProps).shape;
      if (shape === 'ellipse') return Circle;
      if (shape === 'arrow') return MoveUpRight;
      return shape === 'rect' || !shape ? Square : Shapes;
    }
    case 'drawing':
      return Pencil;
    case 'highlighter':
      return Highlighter;
    case 'image':
      return Image;
    case 'audio':
      return Music;
    default:
      return Square;
  }
}

interface Row {
  el: CanvasElement;
  depth: number;
  hasChildren: boolean;
  open: boolean;
  /** Oculto o bloqueado por un grupo que lo contiene. */
  inheritedHidden: boolean;
  inheritedLocked: boolean;
}

type DropPos = 'above' | 'below' | 'inside';

/**
 * Panel de capas, como en Figma o Photoshop: arriba lo que está adelante. Permite
 * seleccionar, renombrar (doble clic), ocultar, bloquear, agrupar y arrastrar para
 * cambiar el orden o meter capas dentro de un grupo.
 */
export function LayersPanel() {
  const doc = useCanvasStore((s) => s.doc);
  const selection = useCanvasStore((s) => s.selection);
  const s = useCanvasStore.getState;
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ ids: string[]; over: string | null; pos: DropPos | null } | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  // Al seleccionar algo dentro de un grupo desde el lienzo, se abren sus grupos.
  useEffect(() => {
    const open = new Set<string>();
    for (const id of selection) for (const a of ancestorsOf(doc, id)) open.add(a.id);
    if (open.size === 0) return;
    setCollapsed((prev) => {
      if (![...open].some((id) => prev.has(id))) return prev;
      const next = new Set(prev);
      for (const id of open) next.delete(id);
      return next;
    });
  }, [selection, doc]);

  const rows = useMemo(() => {
    const out: Row[] = [];
    const walk = (parentId: string | null, depth: number, hidden: boolean, locked: boolean) => {
      // De adelante hacia atrás, como en las apps de diseño.
      for (const el of [...childrenOf(doc, parentId)].reverse()) {
        const kids = isGroup(el) ? childrenOf(doc, el.id) : [];
        const open = !collapsed.has(el.id);
        out.push({ el, depth, hasChildren: kids.length > 0, open, inheritedHidden: hidden, inheritedLocked: locked });
        if (kids.length && open) {
          walk(el.id, depth + 1, hidden || !!el.properties['hidden'], locked || !!el.properties['locked']);
        }
      }
    };
    walk(null, 0, false, false);
    return out;
  }, [doc, collapsed]);

  const selected = new Set(selection);
  const selectedElements = selection.filter((id) => doc.elements[id]);
  const canGroup = selectedElements.length >= 2;
  const canUngroup = selectedElements.some((id) => isGroup(doc.elements[id]));

  // Selección del lienzo: la fila visible.
  useEffect(() => {
    if (selection.length !== 1) return;
    listRef.current?.querySelector(`[data-layer="${selection[0]}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [selection]);

  const clickRow = (e: React.MouseEvent, id: string) => {
    if (e.shiftKey || e.ctrlKey || e.metaKey) {
      s().setSelection(selected.has(id) ? selection.filter((x) => x !== id) : [...selection, id]);
    } else s().setSelection([id]);
    s().setEditing(null);
  };

  const toggleOpen = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const dropPosition = (e: React.DragEvent<HTMLElement>, row: Row): DropPos => {
    const r = e.currentTarget.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    if (isGroup(row.el) && y > 0.28 && y < 0.72) return 'inside';
    return y < 0.5 ? 'above' : 'below';
  };

  return (
    <section className="panel panel--layers">
      <div className="panel__head">
        <h2 className="panel__title">
          Capas <span className="chip__count">{Object.keys(doc.elements).length}</span>
        </h2>
        <div className="panel__actions">
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            disabled={!canGroup}
            onClick={() => s().groupSelection()}
            title="Agrupar selección (Ctrl+G)"
            aria-label="Agrupar selección"
          >
            <Group size={15} />
          </button>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            disabled={!canUngroup}
            onClick={() => s().ungroupSelection()}
            title="Desagrupar (Ctrl+Mayús+G)"
            aria-label="Desagrupar"
          >
            <Ungroup size={15} />
          </button>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="panel__hint">Todo lo que agregues al lienzo aparecerá aquí, de adelante hacia atrás.</p>
      ) : (
        <ul className="layers" ref={listRef} role="tree" aria-label="Capas del lienzo">
          {rows.map((row) => {
            const { el } = row;
            const Icon = iconFor(el, row.open);
            const hidden = !!el.properties['hidden'];
            const locked = !!el.properties['locked'];
            const isDragOver = drag?.over === el.id;
            return (
              <li
                key={el.id}
                data-layer={el.id}
                role="treeitem"
                aria-selected={selected.has(el.id)}
                aria-expanded={row.hasChildren ? row.open : undefined}
                className={[
                  'layer',
                  selected.has(el.id) ? 'layer--selected' : '',
                  hidden || row.inheritedHidden ? 'layer--hidden' : '',
                  isDragOver && drag?.pos ? `layer--drop-${drag.pos}` : '',
                ].join(' ')}
                style={{ paddingLeft: 6 + row.depth * 14 }}
                draggable={renaming !== el.id}
                onDragStart={(e) => {
                  const ids = selected.has(el.id) ? selection.filter((id) => doc.elements[id]) : [el.id];
                  if (!selected.has(el.id)) s().setSelection([el.id]);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('application/x-eyi-layer', el.id);
                  setDrag({ ids, over: null, pos: null });
                }}
                onDragOver={(e) => {
                  if (!drag) return;
                  e.preventDefault();
                  const pos = dropPosition(e, row);
                  if (drag.over !== el.id || drag.pos !== pos) setDrag({ ...drag, over: el.id, pos });
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drag && !drag.ids.includes(el.id)) s().moveLayers(drag.ids, el.id, dropPosition(e, row));
                  setDrag(null);
                }}
                onDragEnd={() => setDrag(null)}
                onClick={(e) => clickRow(e, el.id)}
              >
                {row.hasChildren ? (
                  <button
                    type="button"
                    className="layer__chevron"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleOpen(el.id);
                    }}
                    aria-label={row.open ? 'Contraer grupo' : 'Expandir grupo'}
                  >
                    {row.open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </button>
                ) : (
                  <span className="layer__chevron" aria-hidden />
                )}
                <Icon size={14} className="layer__icon" aria-hidden />
                {renaming === el.id ? (
                  <input
                    className="layer__rename"
                    defaultValue={layerName(el)}
                    autoFocus
                    onFocus={(e) => e.currentTarget.select()}
                    onClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') e.currentTarget.blur();
                      if (e.key === 'Escape') {
                        e.currentTarget.value = layerName(el);
                        e.currentTarget.blur();
                      }
                    }}
                    onBlur={(e) => {
                      s().renameLayer(el.id, e.currentTarget.value === layerName(el) && !el.properties['name'] ? '' : e.currentTarget.value);
                      setRenaming(null);
                    }}
                    aria-label="Nombre de la capa"
                  />
                ) : (
                  <span
                    className="layer__name"
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setRenaming(el.id);
                    }}
                    title="Doble clic para renombrar"
                  >
                    {layerName(el)}
                  </span>
                )}
                <button
                  type="button"
                  className={`layer__toggle${hidden ? ' layer__toggle--on' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    s().toggleHidden([el.id]);
                  }}
                  aria-label={hidden ? 'Mostrar' : 'Ocultar'}
                  title={hidden ? 'Mostrar (Ctrl+Mayús+H)' : 'Ocultar (Ctrl+Mayús+H)'}
                >
                  {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
                <button
                  type="button"
                  className={`layer__toggle${locked ? ' layer__toggle--on' : ''}${row.inheritedLocked && !locked ? ' layer__toggle--inherited' : ''}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    s().toggleLocked([el.id]);
                  }}
                  aria-label={locked ? 'Desbloquear' : 'Bloquear'}
                  title={locked ? 'Desbloquear (Ctrl+Mayús+L)' : 'Bloquear: se ve pero no se mueve (Ctrl+Mayús+L)'}
                >
                  {locked ? <Lock size={13} /> : <LockOpen size={13} />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
