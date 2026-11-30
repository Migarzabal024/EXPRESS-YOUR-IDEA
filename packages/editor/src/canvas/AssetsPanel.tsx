import { useEffect, useState } from 'react';
import { Image as ImageIcon, Music, Plus } from 'lucide-react';
import type { Asset } from '@eyi/core';
import { errorMessage, useApi } from '../api-context';
import { useAppStore } from '../state/app-store';
import { useCanvasStore } from './canvas-store';
import { pickAndPlace, placeAssets } from './media';

/** Recursos del proyecto (imágenes y audios importados). Clic para volver a insertarlos. */
export function AssetsPanel({ folderPath, projectId }: { folderPath: string; projectId: string }) {
  const api = useApi();
  const notify = useAppStore((s) => s.notify);
  const version = useCanvasStore((s) => s.assetsVersion);
  const [assets, setAssets] = useState<Asset[]>([]);

  useEffect(() => {
    let cancelled = false;
    api.assets
      .list(folderPath)
      .then((list) => !cancelled && setAssets(list.filter((a) => a.mimeType.startsWith('image/') || a.mimeType.startsWith('audio/'))))
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api, folderPath, version]);

  const insert = async (asset: Asset) => {
    const at = useCanvasStore.getState().controls?.viewCenter() ?? { x: 0, y: 0 };
    try {
      await placeAssets(api, [asset], at);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  const add = async (kind: 'image' | 'audio') => {
    const at = useCanvasStore.getState().controls?.viewCenter() ?? { x: 0, y: 0 };
    try {
      await pickAndPlace(api, kind, at);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  return (
    <section className="panel">
      <div className="panel__head">
        <h2 className="panel__title">Recursos</h2>
        <div className="panel__actions">
          <button type="button" className="icon-btn icon-btn--sm" onClick={() => void add('image')} title="Insertar imagen" aria-label="Insertar imagen">
            <ImageIcon size={14} />
          </button>
          <button type="button" className="icon-btn icon-btn--sm" onClick={() => void add('audio')} title="Insertar audio" aria-label="Insertar audio">
            <Plus size={14} />
          </button>
        </div>
      </div>
      {assets.length === 0 ? (
        <p className="panel__hint">Las imágenes y los audios que insertes aparecerán aquí. También puedes arrastrarlos al lienzo.</p>
      ) : (
        <ul className="assets">
          {assets.map((a) => (
            <li key={a.id}>
              <button type="button" className="asset" onClick={() => void insert(a)} title={`Insertar «${a.fileName}» en el lienzo`}>
                {a.mimeType.startsWith('image/') ? (
                  <img className="asset__thumb" src={api.assets.url(projectId, a.relativePath)} alt="" draggable={false} />
                ) : (
                  <span className="asset__thumb asset__thumb--audio">
                    <Music size={14} aria-hidden />
                  </span>
                )}
                <span className="asset__name">{a.fileName}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
