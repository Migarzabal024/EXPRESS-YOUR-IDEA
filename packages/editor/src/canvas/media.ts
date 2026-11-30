import { assetFormatOf, type Asset, type AssetKind, type EyiApi } from '@eyi/core';
import { makeElement, maxZ, useCanvasStore } from './canvas-store';
import type { Point } from './geometry';
import type { MediaProps } from './model';

const MAX_IMAGE_SIDE = 480;

function naturalSize(url: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth || 320, h: img.naturalHeight || 240 });
    img.onerror = () => resolve({ w: 320, h: 240 });
    img.src = url;
  });
}

/** Crea en el lienzo los elementos de imágenes o audios ya importados, alrededor de `at`. */
export async function placeAssets(api: EyiApi, assets: Asset[], at: Point): Promise<void> {
  const store = useCanvasStore.getState();
  const ctx = store.ctx;
  if (!ctx || assets.length === 0) return;
  const ids: string[] = [];
  let offset = 0;
  for (const asset of assets) {
    const props: MediaProps = {
      assetId: asset.id,
      relativePath: asset.relativePath,
      title: asset.fileName,
      mimeType: asset.mimeType,
    };
    let w = 300;
    let h = 76;
    const isImage = asset.mimeType.startsWith('image/');
    if (isImage) {
      const size = await naturalSize(api.assets.url(ctx.projectId, asset.relativePath));
      const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(size.w, size.h));
      w = size.w * scale;
      h = size.h * scale;
    }
    const el = makeElement(
      isImage ? 'image' : 'audio',
      { x: at.x - w / 2 + offset, y: at.y - h / 2 + offset, w, h },
      props as unknown as Record<string, unknown>,
      maxZ(useCanvasStore.getState().doc) + 1,
      ctx.workspaceId,
    );
    useCanvasStore.getState().addElement(el, { select: false });
    ids.push(el.id);
    offset += 28;
  }
  // Después de insertar se vuelve a la flecha de selección para poder moverlo enseguida.
  useCanvasStore.getState().setTool('select');
  useCanvasStore.getState().setSelection(ids);
  useCanvasStore.getState().bumpAssets();
}

/** Abre el selector de archivos e inserta lo elegido en el centro de la vista. */
export async function pickAndPlace(api: EyiApi, kind: AssetKind, at: Point): Promise<void> {
  const ctx = useCanvasStore.getState().ctx;
  if (!ctx) return;
  const assets = await api.assets.pickAndImport(ctx.folderPath, kind);
  await placeAssets(api, assets, at);
}

/** Importa archivos arrastrados o pegados. Devuelve los nombres que no se pudieron importar. */
export async function importFiles(api: EyiApi, files: File[], at: Point): Promise<string[]> {
  const ctx = useCanvasStore.getState().ctx;
  if (!ctx) return [];
  const rejected: string[] = [];
  const assets: Asset[] = [];
  for (const file of files) {
    const name = file.name || (file.type === 'image/png' ? 'imagen-pegada.png' : 'archivo');
    if (!assetFormatOf(name)) {
      rejected.push(name);
      continue;
    }
    assets.push(await api.assets.importData(ctx.folderPath, name, await file.arrayBuffer()));
  }
  await placeAssets(api, assets, at);
  return rejected;
}
