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

const REPOSITORY = "neithly-com/nocode-platform";

/** The last release of the tool: where the installers are for an instance that follows `main`. */
export const DESKTOP_APP_URL = `https://github.com/${REPOSITORY}/releases/latest`;

export type InstallerSystem = "windows" | "macos" | "linux";

/** The installer of each system, at a name that never changes (`electron-builder.yml`). */
export const INSTALLERS: Record<InstallerSystem, { file: string; OLD_file: string }> = {
  windows: { file: "neithly-studio-windows.exe", OLD_file: "nocode-windows.exe" },
  macos: { file: "neithly-studio-macos.dmg", OLD_file: "nocode-macos.dmg" },
  linux: { file: "neithly-studio-linux.AppImage", OLD_file: "nocode-linux.AppImage" },
};

/**
 * The tag of the pre-release that `desktop.yml` keeps up to date for a branch, for an instance
 * that follows it; none for `main` (its releases are the stable ones) or for a branch that has no
 * installers, which are then the stable ones too.
 */
export const installerTag = (channel: string) =>
  channel === "dev" || channel === "staging" ? `desktop-${channel}` : null;

/** The page of the release the installers of a channel are on. */
export function releaseUrl(channel = "main") {
  const tag = installerTag(channel);
  return tag === null ? DESKTOP_APP_URL : `https://github.com/${REPOSITORY}/releases/tag/${tag}`;
}

/** What GitHub says of that release (read from the browser, without a token). */
export function releaseApiUrl(channel = "main") {
  const tag = installerTag(channel);
  return `https://api.github.com/repos/${REPOSITORY}/releases/${tag === null ? "latest" : `tags/${tag}`}`;
}

/** The installer of a system, on the release of the channel the instance follows. */
export function installerUrl(
  system: InstallerSystem,
  channel = "main",
  file = INSTALLERS[system].file,
) {
  const tag = installerTag(channel);
  const base = `https://github.com/${REPOSITORY}/releases`;
  return `${base}/${tag === null ? "latest/download" : `download/${tag}`}/${file}`;
}

/** The system a browser runs on, from its user agent; none for a phone or an unknown system. */
export function systemOf(userAgent: string): InstallerSystem | undefined {
  if (/android|iphone|ipad|ipod/i.test(userAgent)) return undefined;
  if (/windows/i.test(userAgent)) return "windows";
  if (/macintosh|mac os x/i.test(userAgent)) return "macos";
  if (/linux|x11/i.test(userAgent)) return "linux";
  return undefined;
}
