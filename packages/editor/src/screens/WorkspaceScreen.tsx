import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Circle,
  Shapes,
  Hand,
  Highlighter,
  Image,
  Layers,
  Minus,
  MousePointer2,
  Music,
  Pencil,
  Plus,
  Redo2,
  Save,
  Maximize,
  CloudAlert,
  LoaderCircle,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  CircleHelp,
} from 'lucide-react';
import type { CanvasMode, Workspace } from '@eyi/core';
import { errorMessage, useApi } from '../api-context';
import { useAppStore } from '../state/app-store';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { Modal } from '../components/Modal';
import { ProjectDialog } from '../components/ProjectDialog';
import { ThemeMenu } from '../components/ThemeMenu';
import { PlayerButton } from '../player/AudioPlayer';
import { HelpDialog } from '../components/HelpDialog';
import { ProjectSearchPanel } from '../components/ProjectSearchPanel';
import { Canvas } from '../canvas/Canvas';
import { useCanvasStore } from '../canvas/canvas-store';
import { useCanvasSync } from '../canvas/useCanvasSync';
import { PropertiesPanel } from '../canvas/PropertiesPanel';
import { ToolOptions } from '../canvas/ToolOptions';
import { AssetsPanel } from '../canvas/AssetsPanel';
import { LayersPanel } from '../canvas/LayersPanel';
import { pickAndPlace } from '../canvas/media';
import { RecordButton } from '../canvas/Recorder';
import type { ToolId } from '../canvas/model';

/** Herramientas del lienzo. Imagen y audio abren el selector de archivos. */
const TOOLS = [
  { id: 'select', label: 'Seleccionar (V)', icon: MousePointer2 },
  { id: 'hand', label: 'Mano (H)', icon: Hand },
  { id: 'text', label: 'Texto (T)', icon: Type },
  { id: 'note', label: 'Nota (N)', icon: StickyNote },
  { id: 'rect', label: 'Rectángulo (R)', icon: Square },
  { id: 'ellipse', label: 'Círculo (O)', icon: Circle },
  { id: 'shape', label: 'Formas para diagramas: rombo, cilindro, prisma… (S)', icon: Shapes },
  { id: 'arrow', label: 'Flecha y conector (A)', icon: ArrowUpRight },
  { id: 'pen', label: 'Dibujo libre (P)', icon: Pencil },
  { id: 'highlighter', label: 'Resaltador (M)', icon: Highlighter },
  { id: 'image', label: 'Insertar imagen (I)', icon: Image },
  { id: 'audio', label: 'Insertar audio (U)', icon: Music },
] as const;

export function WorkspaceScreen() {
  const api = useApi();
  const screen = useAppStore((s) => s.screen);
  const goToProjects = useAppStore((s) => s.goToProjects);
  const selectWorkspace = useAppStore((s) => s.selectWorkspace);
  const upsertWorkspace = useAppStore((s) => s.upsertWorkspace);
  const removeWorkspace = useAppStore((s) => s.removeWorkspace);
  const replaceProject = useAppStore((s) => s.replaceProject);
  const notify = useAppStore((s) => s.notify);

  const tool = useCanvasStore((s) => s.tool);
  const setTool = useCanvasStore((s) => s.setTool);
  const canUndo = useCanvasStore((s) => s.past.length > 0);
  const canRedo = useCanvasStore((s) => s.future.length > 0);
  const zoom = useCanvasStore((s) => s.view.zoom);
  const saveState = useCanvasStore((s) => s.saveState);
  const [newWsOpen, setNewWsOpen] = useState(false);
  const [newWsName, setNewWsName] = useState('');
  const [newWsMode, setNewWsMode] = useState<CanvasMode>('infinite');
  const [deletingWs, setDeletingWs] = useState<Workspace | null>(null);
  const [editingProject, setEditingProject] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const ctx = useMemo(() => {
    if (screen.name !== 'workspace') return null;
    const wsId = screen.activeWorkspaceId || screen.snapshot.workspaces[0]?.id;
    return wsId
      ? { folderPath: screen.snapshot.folderPath, workspaceId: wsId, projectId: screen.snapshot.project.id }
      : null;
  }, [screen]);
  useCanvasSync(ctx);

  if (screen.name !== 'workspace') return null;
  const { snapshot, activeWorkspaceId } = screen;
  const { project, workspaces, folderPath } = snapshot;
  const active = workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0];

  const createWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const ws = await api.workspaces.create(folderPath, {
        name: newWsName.trim() || 'Nuevo espacio',
        canvasMode: newWsMode,
      });
      upsertWorkspace(ws);
      selectWorkspace(ws.id);
      setNewWsOpen(false);
      setNewWsName('');
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  const confirmDeleteWs = async () => {
    if (!deletingWs) return;
    try {
      await api.workspaces.remove(folderPath, deletingWs.id);
      removeWorkspace(deletingWs.id);
      notify(`Espacio «${deletingWs.name}» eliminado`);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setDeletingWs(null);
    }
  };

  const insertMedia = async (kind: 'image' | 'audio') => {
    const at = useCanvasStore.getState().controls?.viewCenter() ?? { x: 0, y: 0 };
    try {
      await pickAndPlace(api, kind, at);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  const onTool = (id: string) => {
    if (id === 'image' || id === 'audio') void insertMedia(id);
    else setTool(id as ToolId);
  };

  const controls = () => useCanvasStore.getState().controls;

  const setMode = async (canvasMode: CanvasMode) => {
    if (!active || active.canvasMode === canvasMode) return;
    try {
      upsertWorkspace(await api.workspaces.update(folderPath, active.id, { canvasMode }));
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };

  return (
    <div className="ws">
      {/* ---------- Barra superior ---------- */}
      <header className="ws__top">
        <div className="ws__top-left">
          <button className="icon-btn" onClick={goToProjects} aria-label="Volver a proyectos" title="Volver a proyectos">
            <ArrowLeft size={18} />
          </button>
          <button className="ws__project" onClick={() => setEditingProject(true)} title="Editar proyecto">
            <span className="ws__dot" style={{ background: project.color }} aria-hidden />
            <span className="ws__project-name">{project.name}</span>
            <span className="ws__sep" aria-hidden>/</span>
            <span className="ws__ws-name">{active?.name}</span>
          </button>
        </div>

        <div className="toolbar" role="toolbar" aria-label="Herramientas">
          {TOOLS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              className="tool"
              aria-pressed={tool === id}
              aria-label={label}
              title={label}
              onClick={() => onTool(id)}
            >
              <Icon size={18} />
            </button>
          ))}
          <RecordButton />
        </div>

        <div className="ws__top-right">
          <button className="icon-btn" aria-label="Deshacer (Ctrl+Z)" title="Deshacer (Ctrl+Z)" disabled={!canUndo} onClick={() => useCanvasStore.getState().undo()}>
            <Undo2 size={18} />
          </button>
          <button className="icon-btn" aria-label="Rehacer (Ctrl+Y)" title="Rehacer (Ctrl+Y)" disabled={!canRedo} onClick={() => useCanvasStore.getState().redo()}>
            <Redo2 size={18} />
          </button>
          <div className="zoom" aria-label="Zoom">
            <button className="icon-btn icon-btn--sm" aria-label="Alejar (Ctrl -)" title="Alejar (Ctrl -)" onClick={() => controls()?.zoomBy(1 / 1.2)}>
              <Minus size={16} />
            </button>
            <button className="zoom__value" title="Volver a 100% (Ctrl 0)" onClick={() => controls()?.resetZoom()}>
              {Math.round(zoom * 100)}%
            </button>
            <button className="icon-btn icon-btn--sm" aria-label="Acercar (Ctrl +)" title="Acercar (Ctrl +)" onClick={() => controls()?.zoomBy(1.2)}>
              <Plus size={16} />
            </button>
            <button className="icon-btn icon-btn--sm" aria-label="Ver todo (Mayús 1)" title="Ver todo (Mayús 1)" onClick={() => controls()?.fit()}>
              <Maximize size={15} />
            </button>
          </div>
          <span
            className={`save-state${saveState === 'error' ? ' save-state--error' : ''}`}
            title={saveState === 'error' ? 'No se pudieron guardar los últimos cambios; se reintentará con el próximo cambio' : 'Los cambios se guardan solos en tu computadora'}
            aria-live="polite"
          >
            {saveState === 'saving' ? (
              <><LoaderCircle size={16} className="spin" aria-hidden /> Guardando…</>
            ) : saveState === 'error' ? (
              <><CloudAlert size={16} aria-hidden /> Sin guardar</>
            ) : (
              <><Save size={16} aria-hidden /> Guardado</>
            )}
          </span>
          <button className="icon-btn" onClick={() => setHelpOpen(true)} aria-label="Ayuda" title="Ayuda">
            <CircleHelp size={18} />
          </button>
          <PlayerButton />
          <ThemeMenu />
        </div>
      </header>

      {/* ---------- Barra lateral izquierda ---------- */}
      <aside className="ws__left" aria-label="Navegación y búsqueda">
        <ProjectSearchPanel
          key={folderPath}
          folderPath={folderPath}
          workspaces={workspaces}
          activeWorkspaceId={active?.id ?? ''}
        >
        <section className="panel">
          <div className="panel__head">
            <h2 className="panel__title">Espacios de trabajo</h2>
            <button className="icon-btn icon-btn--sm" aria-label="Nuevo espacio de trabajo" title="Nuevo espacio de trabajo" onClick={() => setNewWsOpen(true)}>
              <Plus size={16} />
            </button>
          </div>
          <ul className="nav-list">
            {workspaces.map((w) => (
              <li key={w.id} className="nav-list__row">
                <button
                  className="nav-list__item"
                  aria-current={w.id === active?.id ? 'page' : undefined}
                  onClick={() => selectWorkspace(w.id)}
                >
                  <Layers size={16} aria-hidden />
                  <span className="nav-list__label">{w.name}</span>
                </button>
                {workspaces.length > 1 && (
                  <button
                    className="icon-btn icon-btn--sm nav-list__action"
                    aria-label={`Eliminar ${w.name}`}
                    title="Eliminar espacio"
                    onClick={() => setDeletingWs(w)}
                  >
                    <Trash2 size={14} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="panel">
          <div className="panel__head">
            <h2 className="panel__title">Lienzo</h2>
          </div>
          <div className="segmented segmented--full">
            <button className="segmented__option" aria-pressed={active?.canvasMode === 'infinite'} onClick={() => setMode('infinite')}>
              Infinito
            </button>
            <button className="segmented__option" aria-pressed={active?.canvasMode === 'pages'} onClick={() => setMode('pages')}>
              Páginas
            </button>
          </div>
          {active?.canvasMode === 'pages' && (
            <p className="panel__hint">Se muestra una hoja A4 de referencia. Varias páginas con tamaño, nombre y fondo propios llegan en la etapa 4.</p>
          )}
        </section>

        <LayersPanel />
        <AssetsPanel folderPath={folderPath} projectId={project.id} />
        </ProjectSearchPanel>
      </aside>

      {/* ---------- Lienzo central ---------- */}
      <main className="ws__canvas">
        <Canvas pagesMode={active?.canvasMode === 'pages'} />
        <ToolOptions />
      </main>

      {/* ---------- Panel derecho ---------- */}
      <aside className="ws__right" aria-label="Propiedades">
        <PropertiesPanel />
        <section className="panel">
          <div className="panel__head">
            <h2 className="panel__title">Proyecto</h2>
          </div>
          <dl className="props">
            <dt>Carpeta</dt>
            <dd>
              <button className="link" onClick={() => api.projects.revealInFolder(folderPath)} title={folderPath}>
                {folderPath}
              </button>
            </dd>
            <dt>Espacios</dt>
            <dd>{workspaces.length}</dd>
          </dl>
        </section>
      </aside>

      <Modal
        open={newWsOpen}
        title="Nuevo espacio de trabajo"
        onClose={() => setNewWsOpen(false)}
        width={420}
        footer={
          <>
            <button className="btn btn--ghost" onClick={() => setNewWsOpen(false)}>
              Cancelar
            </button>
            <button className="btn btn--primary" type="submit" form="ws-form">
              Crear espacio
            </button>
          </>
        }
      >
        <form id="ws-form" className="form" onSubmit={createWorkspace}>
          <label className="field">
            <span className="field__label">Nombre</span>
            <input className="input" value={newWsName} onChange={(e) => setNewWsName(e.target.value)} placeholder="Por ejemplo: Bocetos" maxLength={80} autoFocus />
          </label>
          <div className="field">
            <span className="field__label">Tipo de lienzo</span>
            <div className="segmented">
              <button type="button" className="segmented__option" aria-pressed={newWsMode === 'infinite'} onClick={() => setNewWsMode('infinite')}>
                Lienzo infinito
              </button>
              <button type="button" className="segmented__option" aria-pressed={newWsMode === 'pages'} onClick={() => setNewWsMode('pages')}>
                Páginas
              </button>
            </div>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={deletingWs !== null}
        title="¿Eliminar este espacio de trabajo?"
        confirmLabel="Eliminar espacio"
        danger
        onConfirm={confirmDeleteWs}
        onCancel={() => setDeletingWs(null)}
      >
        <p>Se eliminará «{deletingWs?.name}» con todo lo que contiene. Esta acción no se puede deshacer.</p>
      </ConfirmDialog>

      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      <ProjectDialog
        open={editingProject}
        editing={{ project, folderPath }}
        onClose={() => setEditingProject(false)}
        onUpdated={replaceProject}
      />
    </div>
  );
}
