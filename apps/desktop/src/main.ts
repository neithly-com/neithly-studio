import { join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  type IpcMainInvokeEvent,
  Menu,
  shell,
  type MenuItemConstructorOptions,
} from "electron";

import { DEFAULT_ADDRESS, decideNavigation, parseAddress } from "#src/address";
import { LocalProjects, run } from "#src/local";
import { adoptSettings, readSettings, writeSettings } from "#src/settings";

const settingsFile = join(app.getPath("userData"), "settings.json");
const connectFile = join(__dirname, "connect", "connect.html");
const connectPage = pathToFileURL(connectFile).href;

adoptSettings(settingsFile, app.getPath("appData"));
let origin = readSettings(settingsFile).address ?? DEFAULT_ADDRESS;
let window: BrowserWindow | undefined;

// The Local of the projects this application started: they end with it.
const locals = new LocalProjects(run, (id, status) =>
  window?.webContents.send("local-status", id, status),
);

/** Asks for the address, saying which one failed when it did. */
function showConnectPage(failed?: string): void {
  const query = failed ? { failed } : undefined;
  void window?.loadFile(connectFile, { query });
}

function showConsole(): void {
  void window?.loadURL(origin);
}

function createWindow(): void {
  window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 480,
    minHeight: 600,
    // The console is dark by default: no white flash before it paints.
    backgroundColor: "#0a0a0a",
    icon: join(__dirname, "icon.png"),
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  const contents = window.webContents;

  const guard = (event: { preventDefault(): void }, target: string) => {
    const decision = decideNavigation(target, origin, connectPage);
    if (decision === "allow") return;
    event.preventDefault();
    if (decision === "external") void shell.openExternal(target);
  };
  contents.on("will-navigate", guard);
  contents.on("will-redirect", guard);
  contents.setWindowOpenHandler(({ url }) => {
    const decision = decideNavigation(url, origin, connectPage);
    if (decision === "allow") void contents.loadURL(url);
    if (decision === "external") void shell.openExternal(url);
    return { action: "deny" };
  });

  // -3 is a load that another one replaced; a failure of a subframe is the page's own to show.
  contents.on("did-fail-load", (_event, code, _text, url, isMainFrame) => {
    if (isMainFrame && code !== -3 && url !== connectPage) showConnectPage(origin);
  });

  // The console asks for nothing the desktop must grant: no camera, no location, no notifications.
  contents.session.setPermissionRequestHandler((_contents, _permission, callback) =>
    callback(false),
  );

  window.on("closed", () => {
    window = undefined;
  });
  showConsole();
}

// Only the page that asks for the address may change it: its frame is checked, not its say-so.
ipcMain.handle("connect", (event, input: unknown) => {
  const address = typeof input === "string" ? parseAddress(input) : undefined;
  if (!address || event.senderFrame?.url.split(/[?#]/)[0] !== connectPage) return { ok: false };
  origin = address;
  writeSettings(settingsFile, { ...readSettings(settingsFile), address });
  showConsole();
  return { ok: true };
});

/** The console of the tool, in the window: not a frame of it, nor a page of another origin. */
function fromConsole(event: IpcMainInvokeEvent): boolean {
  const frame = event.senderFrame;
  if (!frame || !window || frame !== window.webContents.mainFrame) return false;
  try {
    return new URL(frame.url).origin === origin;
  } catch {
    return false;
  }
}

const projectId = (input: unknown) =>
  typeof input === "string" && /^[\w-]{1,64}$/.test(input) ? input : undefined;

ipcMain.handle("local:status", (event, input: unknown) => {
  const id = projectId(input);
  if (!id || !fromConsole(event)) return undefined;
  return locals.status(id);
});

/** The user picks the folder in the system dialog: the console never gives a path to run in. */
async function chooseFolder(id: string): Promise<string | undefined> {
  const options = { title: "Folder of your project", properties: ["openDirectory" as const] };
  const chosen = window ? await dialog.showOpenDialog(window, options) : undefined;
  const folder = chosen?.filePaths[0];
  if (!folder) return undefined;
  const settings = readSettings(settingsFile);
  writeSettings(settingsFile, { ...settings, folders: { ...settings.folders, [id]: folder } });
  return folder;
}

const folderOf = (id: string) => readSettings(settingsFile).folders?.[id] ?? null;

ipcMain.handle("local:folder", (event, input: unknown) => {
  const id = projectId(input);
  return id && fromConsole(event) ? folderOf(id) : undefined;
});

ipcMain.handle("local:choose", async (event, input: unknown) => {
  const id = projectId(input);
  if (!id || !fromConsole(event)) return undefined;
  return (await chooseFolder(id)) ?? folderOf(id);
});

ipcMain.handle("local:start", async (event, input: unknown, change: unknown) => {
  const id = projectId(input);
  if (!id || !fromConsole(event)) return undefined;
  let folder: string | undefined;
  if (change !== true) folder = folderOf(id) ?? undefined;
  folder ??= await chooseFolder(id);
  if (!folder) return locals.status(id);
  void locals.start(id, folder);
  return locals.status(id);
});

ipcMain.handle("local:stop", async (event, input: unknown) => {
  const id = projectId(input);
  if (!id || !fromConsole(event)) return undefined;
  await locals.stop(id);
  return locals.status(id);
});

function createMenu(): void {
  const template: MenuItemConstructorOptions[] = [
    {
      label: "File",
      submenu: [
        {
          label: "Change the server…",
          accelerator: "CmdOrCtrl+Shift+S",
          click: () => showConnectPage(),
        },
        { type: "separator" },
        { role: process.platform === "darwin" ? "close" : "quit" },
      ],
    },
    { role: "editMenu" },
    { role: "viewMenu" },
    { role: "windowMenu" },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// A second launch brings the first window forward instead of opening another one.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on("window-all-closed", () => app.quit());
  // Local ends first, with what `pnpm dev` started, then the application.
  let ended = false;
  app.on("before-quit", (event) => {
    if (ended) return;
    event.preventDefault();
    void locals.stopAll().finally(() => {
      ended = true;
      app.quit();
    });
  });
  void app.whenReady().then(() => {
    createMenu();
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}
