// The desktop application (ADR 0054) gives the console a door, `window.desktop`, when it runs in
// its window: Local, the clone of a project on this machine, is started from there. In a
// browser there is none, and every function here answers "not available".

export interface DesktopLocalStatus {
  state: "stopped" | "preparing" | "running" | "failed";
  folder: string | null;
  /** The admin key of the project, once its folder has one. */
  key: string | null;
  log: string[];
  problem: "folder" | "docker" | "key" | "exit" | null;
}

export interface DesktopLocal {
  /** The folder linked to the project on this computer, or null. */
  folder(projectId: string): Promise<string | null | undefined>;
  /** Asks for it in the system dialog, keeps it, and gives it back (null if none). */
  choose(projectId: string): Promise<string | null | undefined>;
  status(projectId: string): Promise<DesktopLocalStatus | undefined>;
  /** Asks for the folder of the clone the first time, or when `change` is set. */
  start(projectId: string, change?: boolean): Promise<DesktopLocalStatus | undefined>;
  stop(projectId: string): Promise<DesktopLocalStatus | undefined>;
  onStatus(listener: (projectId: string, status: DesktopLocalStatus) => void): () => void;
}

/** The door to Local when the console runs in the desktop application; none in a browser. */
export function desktopLocal(): DesktopLocal | undefined {
  return (window as { desktop?: { local?: DesktopLocal } }).desktop?.local;
}

/** Whether the console runs in the desktop application: Local is there and nowhere else. */
export const inDesktop = () => desktopLocal() !== undefined;

/** Where the installers are: the last release of the tool. */
export const DESKTOP_APP_URL = "https://github.com/neithly-com/nocode-platform/releases/latest";

export type InstallerSystem = "windows" | "macos" | "linux";

/** The installer of each system, at a link that follows the last release (`electron-builder.yml`). */
export const INSTALLERS: Record<InstallerSystem, { file: string }> = {
  windows: { file: "nocode-windows.exe" },
  macos: { file: "nocode-macos.dmg" },
  linux: { file: "nocode-linux.AppImage" },
};

export const installerUrl = (system: InstallerSystem) =>
  `${DESKTOP_APP_URL}/download/${INSTALLERS[system].file}`;

/** The system a browser runs on, from its user agent; none for a phone or an unknown system. */
export function systemOf(userAgent: string): InstallerSystem | undefined {
  if (/android|iphone|ipad|ipod/i.test(userAgent)) return undefined;
  if (/windows/i.test(userAgent)) return "windows";
  if (/macintosh|mac os x/i.test(userAgent)) return "macos";
  if (/linux|x11/i.test(userAgent)) return "linux";
  return undefined;
}
