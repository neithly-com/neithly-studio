# 0054. The desktop application

Date: 20 December 2026. Status: accepted on 20 December 2026 (the owner chose Electron, #573). The
window and the installers are built; signing, the update of the application and the local files are
not.

## Context

ADR 0020 said the site comes first and a desktop application, "Electron or Tauri", later. The
owner chose Electron: the console is a web page, and Electron shows it with the Chromium the
console is tested on (Playwright), so nothing in the console has to change for a second engine.

## Decision

- **A window around a tool that is installed elsewhere, `apps/desktop`.** The application holds no
  server: it shows the console of a tool that runs on this machine (`http://localhost:8080`, as the
  installation guide runs it) or on a server. The address is asked at the first failure and kept in
  `settings.json` of the folder of the application. Putting the whole tool in the installer
  (Postgres, Valkey, the executor) is a different product and is not decided here.
- **The console is not modified.** It is the same build as the site; the application loads the URL
  of the tool. Nothing in `apps/web` or `apps/api` knows it runs in Electron.
- **A window that does as little as a browser tab.** `contextIsolation`, `sandbox`, no
  `nodeIntegration`. The only door to the desktop is `connect(address)` of the page that asks for
  the address, and the main process checks the frame that calls it. A navigation to another origin
  than the tool goes to the browser of the machine; `file:`, `javascript:` and the like are
  blocked; the permissions the console could ask (camera, location, notifications) are refused;
  a second launch brings the first window forward.
- **Two scripts, bundled by Rspack into `dist/`**, as `nocode-mcp` is (ADR 0044): the installer
  holds no `node_modules`, and the `#src` imports and the types need no Node that strips them.
- **Installers by `electron-builder`**: NSIS for Windows, DMG for macOS, AppImage for Linux, each
  built on its own system by `.github/workflows/desktop.yml`. `release.yml` calls it and attaches
  the installers to the GitHub Release; run by hand, it keeps them as artifacts.
- **Started for real in the CI.** Playwright for Electron (`apps/desktop/launch`) starts the
  application against a tool of a few lines of Node, and `desktop.yml` does it on Windows, macOS and
  Linux (Xvfb) with the packaged application, for each pull request that touches `apps/desktop`.
  It also keeps the installers as artifacts, so that the owner can try the Windows one by hand.
- **No install script is approved.** The `electron` package would download its binary when it
  installs; the catalog marks it `build: false`, as it does `electron-winstaller`. `electron-builder`
  and `pnpm dev` of the package download the binary they need themselves.

## Rejected

- **Tauri.** Lighter, but it uses the web view of each system: three engines to test the console
  on, when it is tested on one.
- **The tool inside the installer.** It needs Postgres and Valkey for each system, a data folder
  and updates of its own; the single image already does it for a server.
- **A page of the application for each setting.** One field, the address, is all the window needs
  to know; the console has its own preferences.

## Left for the next pieces

- Signing: a certificate for Windows, a developer account and the notarization for macOS. Until
  then Windows SmartScreen and macOS Gatekeeper warn on the first launch (the user guide says how
  to open it anyway).
- The update of the application itself (`electron-updater`), once the installers are signed.
- The name and the logo of the application, which the owner postponed: the default icon is used.
- What ADR 0020 foresaw beyond the window: reading the files of a project and starting `pnpm dev`
  without the permissions of a browser, for Local.
