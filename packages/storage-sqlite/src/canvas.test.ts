import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProjectService, newId, nowIso, type CanvasElement, type ProjectSnapshot } from '@eyi/core';
import { SqliteAppRegistry } from './app-registry';
import { NodeFileSystem } from './node-fs';
import { SqliteProjectRepository } from './project-repository';

let root: string;
let registry: SqliteAppRegistry;
let service: ProjectService;
let snap: ProjectSnapshot;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'eyi-canvas-'));
  registry = new SqliteAppRegistry(join(root, 'app.db'), { defaultStoragePath: root });
  service = new ProjectService(new SqliteProjectRepository({ appVersion: 'test' }), registry, new NodeFileSystem());
  snap = await service.createProject({ name: 'Lienzo', parentFolder: root });
});

afterEach(async () => {
  registry.close();
  await rm(root, { recursive: true, force: true });
});

const ws = () => snap.workspaces[0]!.id;

function el(type: CanvasElement['type'], properties: Record<string, unknown>, z = 0): CanvasElement {
  const now = nowIso();
  return {
    id: newId(),
    workspaceId: ws(),
    pageId: null,
    parentGroupId: null,
    type,
    positionX: 10,
    positionY: 20,
    width: 200,
    height: 100,
    rotation: 0,
    zIndex: z,
    properties,
    createdAt: now,
    updatedAt: now,
  };
}

describe('lienzo', () => {
  it('un espacio nuevo empieza vacío', async () => {
    expect(await service.loadCanvas(snap.folderPath, ws())).toEqual({ elements: [], connections: [], viewport: null });
  });

  it('guarda y recupera elementos, conexiones y la vista', async () => {
    const a = el('shape', { shape: 'rect', plainText: 'Idea A' }, 1);
    const b = el('note', { fill: '#FFE58A', plainText: 'Idea B' }, 2);
    const conn = { id: newId(), workspaceId: ws(), sourceElementId: a.id, targetElementId: b.id, type: 'straight' as const, properties: { color: 'ink' } };
    await service.saveCanvas(snap.folderPath, ws(), { elements: [a, b], connections: [conn], viewport: { zoom: 1.5, offsetX: -40, offsetY: 12 } });

    const doc = await service.loadCanvas(snap.folderPath, ws());
    expect(doc.elements).toEqual([a, b]);
    expect(doc.connections).toEqual([conn]);
    expect(doc.viewport).toEqual({ zoom: 1.5, offsetX: -40, offsetY: 12 });
    // Lo guardado es buscable.
    expect((await service.searchProject(snap.folderPath, 'idea'))).toHaveLength(2);
  });

  it('actualiza y elimina para que coincida con lo enviado', async () => {
    const a = el('text', { plainText: 'primero' });
    const b = el('text', { plainText: 'segundo' });
    await service.saveCanvas(snap.folderPath, ws(), { elements: [a, b], connections: [], viewport: null });
    const a2 = { ...a, positionX: 99, properties: { plainText: 'cambiado' }, updatedAt: new Date(Date.now() + 1000).toISOString() };
    await service.saveCanvas(snap.folderPath, ws(), { elements: [a2], connections: [], viewport: null });

    const doc = await service.loadCanvas(snap.folderPath, ws());
    expect(doc.elements).toEqual([a2]);
    expect(await service.searchProject(snap.folderPath, 'segundo')).toHaveLength(0);
    expect(await service.searchProject(snap.folderPath, 'cambiado')).toHaveLength(1);
  });

  it('descarta conexiones a elementos que no existen', async () => {
    const a = el('note', {});
    await service.saveCanvas(snap.folderPath, ws(), {
      elements: [a],
      connections: [{ id: newId(), workspaceId: ws(), sourceElementId: a.id, targetElementId: newId(), type: 'straight', properties: {} }],
      viewport: null,
    });
    expect((await service.loadCanvas(snap.folderPath, ws())).connections).toEqual([]);
  });

  it('rechaza datos inválidos', async () => {
    await expect(service.saveCanvas(snap.folderPath, ws(), { elements: [{ id: 'x' }], connections: [], viewport: null })).rejects.toThrow();
  });
});

describe('recursos', () => {
  it('copia la imagen dentro del proyecto y la registra', async () => {
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const asset = await service.importAsset(snap.folderPath, 'Foto: playa.PNG', bytes, 'image');
    expect(asset).toMatchObject({ mimeType: 'image/png', fileSize: 7, fileName: 'Foto playa.PNG' });
    expect(asset.relativePath).toMatch(/^assets\/images\/[0-9a-f-]+\.png$/);
    expect(new Uint8Array(await readFile(join(snap.folderPath, asset.relativePath)))).toEqual(bytes);
    expect(await service.listAssets(snap.folderPath)).toEqual([asset]);
    expect((await service.searchProject(snap.folderPath, 'playa'))[0]).toMatchObject({ kind: 'asset' });
  });

  it('acepta audios y rechaza formatos o tipos incorrectos con mensajes claros', async () => {
    const audio = await service.importAsset(snap.folderPath, 'entrevista.mp3', new Uint8Array([1]), 'audio');
    expect(audio.relativePath).toMatch(/^assets\/audio\//);
    await expect(service.importAsset(snap.folderPath, 'virus.exe', new Uint8Array([1]))).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(service.importAsset(snap.folderPath, 'foto.png', new Uint8Array([1]), 'audio')).rejects.toThrow(/no es un audio/);
    await expect(service.importAsset(snap.folderPath, 'vacia.png', new Uint8Array([]))).rejects.toThrow(/vacío/);
  });
});
