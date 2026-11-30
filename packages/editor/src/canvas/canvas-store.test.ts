import { beforeEach, describe, expect, it } from 'vitest';
import { newId } from '@eyi/core';
import { makeElement, useCanvasStore } from './canvas-store';

const WS = newId();
const s = () => useCanvasStore.getState();
const box = (x = 0) => makeElement('note', { x, y: 0, w: 100, h: 100 }, { plainText: 'n' }, 1, WS);

beforeEach(() => {
  s().load({ folderPath: '/p', workspaceId: WS, projectId: newId() }, { elements: [], connections: [], viewport: null }, { x: 0, y: 0, zoom: 1 });
});

describe('estado del lienzo', () => {
  it('agrega, deshace y rehace', () => {
    const a = box();
    s().addElement(a);
    expect(Object.keys(s().doc.elements)).toEqual([a.id]);
    expect(s().selection).toEqual([a.id]);
    s().undo();
    expect(s().doc.elements).toEqual({});
    s().redo();
    expect(s().doc.elements[a.id]).toBeDefined();
  });

  it('al eliminar un elemento también se eliminan sus flechas', () => {
    const a = box();
    const b = box(300);
    s().addElement(a);
    s().addElement(b);
    s().addConnection(a.id, b.id, { color: 'ink' });
    expect(Object.keys(s().doc.connections)).toHaveLength(1);
    s().setSelection([b.id]);
    s().deleteSelection();
    expect(s().doc.connections).toEqual({});
    s().undo();
    expect(Object.keys(s().doc.connections)).toHaveLength(1);
  });

  it('un gesto de mover se deshace en un solo paso y marca el elemento como modificado', () => {
    const a = box();
    s().addElement(a);
    const before = s().past.length;
    s().beginGesture();
    for (let i = 1; i <= 5; i++) s().updateDuringGesture((d) => ({ ...d, elements: { ...d.elements, [a.id]: { ...d.elements[a.id]!, positionX: i * 10 } } }));
    s().endGesture();
    expect(s().past.length).toBe(before + 1);
    expect(s().doc.elements[a.id]!.positionX).toBe(50);
    s().undo();
    expect(s().doc.elements[a.id]!.positionX).toBe(0);
  });

  it('duplicar copia los elementos y las flechas entre ellos', () => {
    const a = box();
    const b = box(300);
    s().addElement(a);
    s().addElement(b);
    s().addConnection(a.id, b.id, {});
    s().setSelection([a.id, b.id]);
    s().duplicateSelection();
    expect(Object.keys(s().doc.elements)).toHaveLength(4);
    expect(Object.keys(s().doc.connections)).toHaveLength(2);
    expect(s().selection).toHaveLength(2);
    expect(s().selection).not.toContain(a.id);
  });

  it('no repite una flecha entre los mismos elementos ni conecta un elemento consigo mismo', () => {
    const a = box();
    const b = box(300);
    s().addElement(a);
    s().addElement(b);
    s().addConnection(a.id, b.id, {});
    s().addConnection(a.id, b.id, {});
    s().addConnection(a.id, a.id, {});
    expect(Object.keys(s().doc.connections)).toHaveLength(1);
  });

  it('traer al frente reordena las capas', () => {
    const a = box();
    const b = makeElement('note', { x: 0, y: 0, w: 1, h: 1 }, {}, 2, WS);
    s().addElement(a);
    s().addElement(b);
    s().setSelection([a.id]);
    s().reorderSelection('front');
    expect(s().doc.elements[a.id]!.zIndex).toBeGreaterThan(s().doc.elements[b.id]!.zIndex);
  });
});
