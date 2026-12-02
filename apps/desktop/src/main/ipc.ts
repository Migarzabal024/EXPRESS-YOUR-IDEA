import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { BrowserWindow, dialog, ipcMain, nativeTheme, shell, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import {
  AppError,
  IPC,
  extensionsFor,
  normalizeWebUrl,
  resolveThemeId,
  themeInfo,
  serializeError,
  type IpcChannel,
  type IpcResult,
  type ProjectService,
  type UserSettings,
} from '@eyi/core';
import type { PathGuard } from './path-guard';
import type { AssetRoots } from './asset-protocol';
import type { AudioLibrary } from './audio-library';
import { logError } from './logger';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<unknown> | unknown;

const OptionalString = z.string().optional();
const IdSchema = z.uuid();

/**
 * Ajusta los controles nativos (barras de desplazamiento, menús) a claro u oscuro según el tema,
 * y el color de fondo de la ventana para que no destelle al abrir o cambiar de tema.
 */
export function applyTheme(theme: UserSettings['theme']): string {
  nativeTheme.themeSource = theme === 'system' ? 'system' : themeInfo(theme).scheme;
  const shown = themeInfo(resolveThemeId(theme, nativeTheme.shouldUseDarkColors));
  for (const win of BrowserWindow.getAllWindows()) win.setBackgroundColor(shown.paper);
  return shown.paper;
}

export function registerIpc(
  service: ProjectService,
  guard: PathGuard,
  roots: AssetRoots,
  library: AudioLibrary,
  isTrustedSender: (event: IpcMainInvokeEvent) => boolean,
): void {
  const handle = (channel: IpcChannel, handler: Handler) => {
    ipcMain.handle(channel, async (event, ...args): Promise<IpcResult<unknown>> => {
      try {
        if (!isTrustedSender(event)) throw new AppError('VALIDATION', 'Origen no autorizado.');
        return { ok: true, data: await handler(event, ...args) };
      } catch (err) {
        if (!(err instanceof AppError)) logError(`ipc:${channel}`, err);
        return { ok: false, error: serializeError(err) };
      }
    });
  };

  const windowOf = (event: IpcMainInvokeEvent) => BrowserWindow.fromWebContents(event.sender);

  // ---------- Proyectos ----------

  handle(IPC.projectsListRecent, async () => {
    const recent = await service.listRecent();
    for (const r of recent) guard.allow(r.folderPath);
    return recent;
  });

  handle(IPC.projectsCreate, async (_e, input) => {
    // La carpeta padre debe haberse elegido con el diálogo nativo (o ser la predeterminada).
    const parsed = z.object({ parentFolder: z.string() }).passthrough().parse(input);
    guard.assert(parsed.parentFolder);
    const snapshot = await service.createProject(parsed as never);
    guard.allow(snapshot.folderPath);
    roots.register(snapshot.project.id, snapshot.folderPath);
    return snapshot;
  });

  handle(IPC.projectsOpen, async (_e, folderPath) => {
    const snapshot = await service.openProject(guard.assert(folderPath));
    // Desde ahora la interfaz puede mostrar las imágenes y audios de este proyecto.
    roots.register(snapshot.project.id, snapshot.folderPath);
    return snapshot;
  });

  handle(IPC.projectsUpdate, (_e, folderPath, patch) =>
    service.updateProject(guard.assert(folderPath), patch as never),
  );

  handle(IPC.projectsRemove, async (_e, folderPath) => {
    const path = guard.assert(folderPath);
    await service.deleteProject(path);
    guard.revoke(path);
  });

  handle(IPC.projectsForgetRecent, async (_e, folderPath) => {
    const path = guard.assert(folderPath);
    await service.forgetRecent(path);
    guard.revoke(path);
  });

  handle(IPC.projectsPickExisting, async (event) => {
    const win = windowOf(event);
    const options: Electron.OpenDialogOptions = {
      title: 'Abrir proyecto de Express Your Idea',
      buttonLabel: 'Abrir proyecto',
      properties: ['openDirectory'],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    const picked = result.canceled ? null : (result.filePaths[0] ?? null);
    if (picked) guard.allow(picked);
    return picked;
  });

  handle(IPC.projectsPickParentFolder, async (event, defaultPath) => {
    const win = windowOf(event);
    const options: Electron.OpenDialogOptions = {
      title: 'Elegir dónde guardar el proyecto',
      buttonLabel: 'Guardar aquí',
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: OptionalString.parse(defaultPath),
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    const picked = result.canceled ? null : (result.filePaths[0] ?? null);
    if (picked) guard.allow(picked);
    return picked;
  });

  handle(IPC.projectsReveal, async (_e, folderPath) => {
    const error = await shell.openPath(guard.assert(folderPath));
    if (error) throw new AppError('IO', error);
  });

  handle(IPC.projectsSearch, (_e, folderPath, query, options) =>
    service.searchProject(guard.assert(folderPath), z.string().max(500).parse(query), (options ?? {}) as never),
  );

  // ---------- Espacios de trabajo ----------

  handle(IPC.workspacesCreate, (_e, folderPath, input) =>
    service.createWorkspace(guard.assert(folderPath), input as never),
  );

  handle(IPC.workspacesUpdate, (_e, folderPath, workspaceId, patch) =>
    service.updateWorkspace(guard.assert(folderPath), IdSchema.parse(workspaceId), patch as never),
  );

  handle(IPC.workspacesRemove, (_e, folderPath, workspaceId) =>
    service.deleteWorkspace(guard.assert(folderPath), IdSchema.parse(workspaceId)),
  );

  // ---------- Lienzo ----------

  handle(IPC.canvasLoad, (_e, folderPath, workspaceId) =>
    service.loadCanvas(guard.assert(folderPath), IdSchema.parse(workspaceId)),
  );

  handle(IPC.canvasSave, (_e, folderPath, workspaceId, doc) =>
    service.saveCanvas(guard.assert(folderPath), IdSchema.parse(workspaceId), doc),
  );

  // ---------- Recursos ----------

  const KindSchema = z.enum(['image', 'audio']);

  handle(IPC.assetsPickAndImport, async (event, folderPath, rawKind) => {
    const path = guard.assert(folderPath);
    const kind = KindSchema.parse(rawKind);
    const win = windowOf(event);
    const options: Electron.OpenDialogOptions = {
      title: kind === 'image' ? 'Insertar imágenes' : 'Insertar audios',
      buttonLabel: 'Insertar',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: kind === 'image' ? 'Imágenes' : 'Audios', extensions: extensionsFor(kind) }],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (result.canceled) return [];
    const assets = [];
    for (const file of result.filePaths) {
      assets.push(await service.importAsset(path, basename(file), new Uint8Array(await readFile(file)), kind));
    }
    return assets;
  });

  handle(IPC.assetsImportData, (_e, folderPath, fileName, data) => {
    const path = guard.assert(folderPath);
    const name = z.string().min(1).max(255).parse(fileName);
    let bytes: Uint8Array;
    if (data instanceof ArrayBuffer) bytes = new Uint8Array(data);
    else if (data instanceof Uint8Array) bytes = data;
    else throw new AppError('VALIDATION', 'El archivo no se pudo leer.');
    return service.importAsset(path, name, bytes);
  });

  handle(IPC.assetsList, (_e, folderPath) => service.listAssets(guard.assert(folderPath)));

  // ---------- Preferencias ----------

  handle(IPC.settingsGet, () => service.getSettings());

  handle(IPC.settingsUpdate, async (_e, patch) => {
    const settings = await service.updateSettings(patch as never);
    applyTheme(settings.theme);
    guard.allow(settings.defaultStoragePath);
    return settings;
  });

  // Hipervínculos: solo páginas web (http/https), validadas otra vez aquí.
  handle(IPC.systemOpenExternal, async (_e, url) => {
    const safe = normalizeWebUrl(z.string().max(4096).parse(url));
    if (!safe) throw new AppError('VALIDATION', 'Ese enlace no es una página web válida.');
    await shell.openExternal(safe);
  });

  // Reproductor de audios de la computadora.
  handle(IPC.playerList, () => library.list());

  handle(IPC.playerAdd, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = {
      title: 'Agregar audios al reproductor',
      buttonLabel: 'Agregar',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audios', extensions: extensionsFor('audio') }],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    if (!result.canceled) await library.add(result.filePaths);
    return library.list();
  });

  handle(IPC.playerRemove, async (_e, id) => {
    await library.remove(z.string().min(1).max(100).parse(id));
    return library.list();
  });

  handle(IPC.playerReorder, async (_e, ids) => {
    await library.reorder(z.array(z.string().min(1).max(100)).max(5000).parse(ids));
    return library.list();
  });
}
