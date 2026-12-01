import { beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@eyi/core';
import { makeElement, useCanvasStore } from './canvas-store';
import { childrenOf, drillDown, isHidden, isLocked, layerName, selectableFor } from './layers';

const WS = newId();
const s = () => useCanvasStore.getState();
const doc = () => s().doc;
let z = 0;
const add = (x: number, y = 0, props: Record<string, unknown> = {}) => {
  const el = makeElement('note', { x, y, w: 100, h: 100 }, props, ++z, WS);
  s().addElement(el);
  return el.id;
};
const order = (parent: string | null = null) => childrenOf(doc(), parent).map((e) => e.id);

beforeEach(() => {
  z = 0;
  s().load({ folderPath: '/p', workspaceId: WS, projectId: newId() }, { elements: [], connections: [], viewport: null }, { x: 0, y: 0, zoom: 1 });
});

describe('grupos', () => {
  it('agrupa, ajusta el recuadro del grupo y lo selecciona', () => {
    const a = add(0);
    const b = add(300, 50);
    s().setSelection([a, b]);
    s().groupSelection();
    const g = s().selection[0]!;
    expect(doc().elements[g]).toMatchObject({ type: 'group', positionX: 0, positionY: 0, width: 400, height: 150 });
    expect(order(g)).toEqual([a, b]);
    expect(order()).toEqual([g]);
  });

  it('mover un hijo actualiza el recuadro del grupo', () => {
    const a = add(0);
    const b = add(300);
    s().setSelection([a, b]);
    s().groupSelection();
    const g = s().selection[0]!;
    s().patchElements([b], () => ({ positionX: 900 }));
    expect(doc().elements[g]!.width).toBe(1000);
  });

  it('desagrupar devuelve los hijos a su lugar y elimina el grupo', () => {
    const back = add(0);
    const a = add(100);
    const b = add(200);
    const front = add(300);
    s().setSelection([a, b]);
    s().groupSelection();
    const g = s().selection[0]!;
    expect(order()).toEqual([back, g, front]);
    s().ungroupSelection();
    expect(doc().elements[g]).toBeUndefined();
    expect(order()).toEqual([back, a, b, front]);
    expect(s().selection.sort()).toEqual([a, b].sort());
  });

  it('admite grupos dentro de grupos y eliminar un grupo elimina su contenido', () => {
    const a = add(0);
    const b = add(100);
    const c = add(200);
    s().setSelection([a, b]);
    s().groupSelection();
    const inner = s().selection[0]!;
    s().setSelection([inner, c]);
    s().groupSelection();
    const outer = s().selection[0]!;
    expect(order(outer)).toEqual([inner, c]);
    expect(order(inner)).toEqual([a, b]);
    s().setSelection([outer]);
    s().deleteSelection();
    expect(Object.keys(doc().elements)).toEqual([]);
    s().undo();
    expect(Object.keys(doc().elements)).toHaveLength(5);
  });

  it('un grupo que queda vacío desaparece solo', () => {
    const a = add(0);
    const b = add(100);
    s().setSelection([a, b]);
    s().groupSelection();
    const g = s().selection[0]!;
    s().setSelection([a, b]);
    s().deleteSelection();
    expect(doc().elements[g]).toBeUndefined();
  });

  it('duplicar un grupo copia su contenido dentro de un grupo nuevo', () => {
    const a = add(0);
    const b = add(100);
    s().setSelection([a, b]);
    s().groupSelection();
    s().duplicateSelection();
    const copy = s().selection[0]!;
    expect(doc().elements[copy]!.type).toBe('group');
    expect(order(copy)).toHaveLength(2);
    expect(Object.keys(doc().elements)).toHaveLength(6);
  });
});

describe('selección dentro de grupos', () => {
  it('clic selecciona el grupo; doble clic entra; luego se eligen hermanos', () => {
    const a = add(0);
    const b = add(100);
    s().setSelection([a, b]);
    s().groupSelection();
    const g = s().selection[0]!;
    expect(selectableFor(doc(), a, [])).toBe(g);
    expect(drillDown(doc(), a, [g])).toBe(a);
    expect(selectableFor(doc(), b, [a])).toBe(b);
    expect(selectableFor(doc(), a, [])).toBe(g);
  });
});

describe('orden de capas', () => {
  it('subir, bajar, al frente y atrás dentro del mismo nivel', () => {
    const a = add(0);
    const b = add(10);
    const c = add(20);
    s().setSelection([a]);
    s().reorderSelection('forward');
    expect(order()).toEqual([b, a, c]);
    s().reorderSelection('front');
    expect(order()).toEqual([b, c, a]);
    s().reorderSelection('back');
    expect(order()).toEqual([a, b, c]);
    s().reorderSelection('backward');
    expect(order()).toEqual([a, b, c]);
  });

  it('arrastrar en el panel: encima, debajo y dentro de un grupo', () => {
    const a = add(0);
    const b = add(10);
    const c = add(20);
    const d = add(30);
    s().moveLayers([a], c, 'above');
    expect(order()).toEqual([b, c, a, d]);
    s().moveLayers([d], b, 'below');
    expect(order()).toEqual([d, b, c, a]);
    s().setSelection([b, c]);
    s().groupSelection();
    const g = s().selection[0]!;
    s().moveLayers([a], g, 'inside');
    expect(order(g)).toEqual([b, c, a]);
    // Un grupo no puede entrar en sí mismo.
    s().moveLayers([g], a, 'above');
    expect(doc().elements[g]!.parentGroupId).toBeNull();
  });
});

describe('ocultar, bloquear y renombrar', () => {
  it('ocultar o bloquear un grupo afecta a su contenido', () => {
    const a = add(0);
    const b = add(100);
    s().setSelection([a, b]);
    s().groupSelection();
    const g = s().selection[0]!;
    s().toggleHidden([g]);
    expect(isHidden(doc(), a)).toBe(true);
    s().toggleHidden([g]);
    expect(isHidden(doc(), a)).toBe(false);
    s().toggleLocked([g]);
    expect(isLocked(doc(), b)).toBe(true);
    s().selectAll();
    expect(s().selection).toEqual([]);
  });

  it('nombres automáticos y personalizados', () => {
    const a = add(0, 0, { plainText: 'Comprar dominio y hosting para la tienda nueva' });
    expect(layerName(doc().elements[a]!)).toBe('Nota: Comprar dominio y hosting pa…');
    s().renameLayer(a, 'Tareas');
    expect(layerName(doc().elements[a]!)).toBe('Tareas');
  });
});

describe('rotación', () => {
  it('un elemento suelto gira sobre su centro', () => {
    const a = add(0);
    s().setSelection([a]);
    s().rotateSelection(45);
    expect(doc().elements[a]).toMatchObject({ positionX: 0, positionY: 0, rotation: 45 });
    s().rotateSelection(-45);
    expect(doc().elements[a]!.rotation).toBe(0);
  });

  it('un grupo gira entero alrededor de su centro y su recuadro se ajusta', () => {
    const a = add(0, 0);
    const b = add(200, 0);
    s().setSelection([a, b]);
    s().groupSelection();
    const g = s().selection[0]!;
    s().rotateSelection(90);
    // El grupo medía 300 × 100 con centro en (150, 50): girado queda de 100 × 300.
    expect(doc().elements[a]!.rotation).toBe(90);
    expect(doc().elements[b]!.rotation).toBe(90);
    expect(doc().elements[g]!.width).toBeCloseTo(100);
    expect(doc().elements[g]!.height).toBeCloseTo(300);
    expect(doc().elements[a]!.positionY).toBeCloseTo(-100);
    expect(doc().elements[b]!.positionY).toBeCloseTo(100);
  });

  it('lo bloqueado no gira', () => {
    const a = add(0);
    s().toggleLocked([a]);
    s().setSelection([a]);
    s().rotateSelection(30);
    expect(doc().elements[a]!.rotation).toBe(0);
  });
});
