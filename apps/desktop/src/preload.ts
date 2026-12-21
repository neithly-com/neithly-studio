import { contextBridge, ipcRenderer } from "electron";

import type { LocalStatus } from "#src/local";

/**
 * The doors the pages have to the desktop. `connect` is for the page that asks for the address;
 * `local` is for the console, which starts Local, the clone of a project on this machine, from
 * here. The main process refuses each call from any other page, and the console names a project,
 * never a folder or a command.
 */
contextBridge.exposeInMainWorld("desktop", {
  connect: (address: string): Promise<{ ok: boolean }> => ipcRenderer.invoke("connect", address),
  local: {
    status: (projectId: string): Promise<LocalStatus> =>
      ipcRenderer.invoke("local:status", projectId),
    /** The folder linked to the project, or null. */
    folder: (projectId: string): Promise<string | null> =>
      ipcRenderer.invoke("local:folder", projectId),
    /** Asks for the folder of the project's clone, in the system dialog, and keeps it. */
    choose: (projectId: string): Promise<string | null> =>
      ipcRenderer.invoke("local:choose", projectId),
    /** Starts Local; asks for the folder of the clone the first time, or when `change` is set. */
    start: (projectId: string, change = false): Promise<LocalStatus> =>
      ipcRenderer.invoke("local:start", projectId, change),
    stop: (projectId: string): Promise<LocalStatus> => ipcRenderer.invoke("local:stop", projectId),
    onStatus: (listener: (projectId: string, status: LocalStatus) => void): (() => void) => {
      const handler = (_event: unknown, projectId: string, status: LocalStatus) =>
        listener(projectId, status);
      ipcRenderer.on("local-status", handler);
      return () => void ipcRenderer.removeListener("local-status", handler);
    },
  },
});
