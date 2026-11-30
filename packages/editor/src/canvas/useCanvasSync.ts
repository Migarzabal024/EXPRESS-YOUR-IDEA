import { useEffect } from 'react';
import type { CanvasDoc } from '@eyi/core';
import { errorMessage, useApi } from '../api-context';
import { useAppStore } from '../state/app-store';
import { useCanvasStore, type CanvasContext } from './canvas-store';

const SAVE_DELAY_MS = 500;
const VIEW_SAVE_DELAY_MS = 1500;

function snapshot(): CanvasDoc {
  const { doc, view } = useCanvasStore.getState();
  return {
    elements: Object.values(doc.elements),
    connections: Object.values(doc.connections),
    viewport: { zoom: view.zoom, offsetX: view.x, offsetY: view.y },
  };
}

/**
 * Carga el lienzo del espacio abierto y lo guarda solo, medio segundo después del
 * último cambio. Al cambiar de espacio, salir del proyecto o cerrar la ventana
 * guarda lo pendiente de inmediato.
 */
export function useCanvasSync(ctx: CanvasContext | null): void {
  const api = useApi();
  const notify = useAppStore((s) => s.notify);
  const folderPath = ctx?.folderPath;
  const workspaceId = ctx?.workspaceId;
  const projectId = ctx?.projectId;

  useEffect(() => {
    if (!folderPath || !workspaceId || !projectId) return;
    const context = { folderPath, workspaceId, projectId };
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let saving: Promise<void> = Promise.resolve();
    let pending = false;
    let errorShown = false;

    const store = useCanvasStore.getState();
    store.unload();
    store.setSaveState('idle');

    const save = () => {
      timer = null;
      if (!pending) return saving;
      pending = false;
      const data = snapshot();
      useCanvasStore.getState().setSaveState('saving');
      saving = saving
        .then(() => api.canvas.save(folderPath, workspaceId, data))
        .then(() => {
          errorShown = false;
          if (!pending && useCanvasStore.getState().ctx?.workspaceId === workspaceId) {
            useCanvasStore.getState().setSaveState('saved');
          }
        })
        .catch((err) => {
          pending = true;
          useCanvasStore.getState().setSaveState('error');
          if (!errorShown) {
            errorShown = true;
            notify(`No se pudieron guardar los cambios: ${errorMessage(err)}`, 'error');
          }
        });
      return saving;
    };

    const schedule = (delay: number) => {
      pending = true;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => void save(), delay);
    };

    api.canvas
      .load(folderPath, workspaceId)
      .then((data) => {
        if (cancelled) return;
        useCanvasStore.getState().load(context, data, { x: 240, y: 160, zoom: 1 });
      })
      .catch((err) => {
        if (!cancelled) notify(errorMessage(err), 'error');
      });

    const unsubscribe = useCanvasStore.subscribe((state, prev) => {
      if (!state.loaded || state.ctx?.workspaceId !== workspaceId) return;
      if (state.version !== prev.version) schedule(SAVE_DELAY_MS);
      else if (state.viewVersion !== prev.viewVersion && !timer) schedule(VIEW_SAVE_DELAY_MS);
    });

    const flush = () => {
      if (timer) clearTimeout(timer);
      void save();
    };
    window.addEventListener('beforeunload', flush);

    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener('beforeunload', flush);
      // Termina una edición de texto en curso para no perderla.
      (document.activeElement as HTMLElement | null)?.blur?.();
      if (useCanvasStore.getState().ctx?.workspaceId === workspaceId) {
        if (useCanvasStore.getState().version > 0) pending = true;
        flush();
      }
      useCanvasStore.getState().unload();
    };
  }, [api, folderPath, workspaceId, projectId, notify]);
}
