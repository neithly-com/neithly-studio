import { contextBridge, ipcRenderer } from "electron";

/**
 * The only door the pages have to the desktop: the page that asks for the address of the tool.
 * The main process refuses the call from any other page.
 */
contextBridge.exposeInMainWorld("desktop", {
  connect: (address: string): Promise<{ ok: boolean }> => ipcRenderer.invoke("connect", address),
});
