import { join } from "node:path";
import { pathToFileURL } from "node:url";

import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  shell,
  type MenuItemConstructorOptions,
} from "electron";

import { DEFAULT_ADDRESS, decideNavigation, parseAddress } from "#src/address";
import { readSettings, writeSettings } from "#src/settings";

const settingsFile = join(app.getPath("userData"), "settings.json");
const connectFile = join(__dirname, "connect", "connect.html");
const connectPage = pathToFileURL(connectFile).href;

let origin = readSettings(settingsFile).address ?? DEFAULT_ADDRESS;
let window: BrowserWindow | undefined;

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
  writeSettings(settingsFile, { address });
  showConsole();
  return { ok: true };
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
  void app.whenReady().then(() => {
    createMenu();
    createWindow();
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });
}
