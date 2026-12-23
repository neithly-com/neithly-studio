# 0054. The desktop application

Date: 20 December 2026. Status: accepted on 20 December 2026 (the owner chose Electron, #573). The
window, the installers and Local are built; signing and the update of the application are not.
Replaces "Reading Local from the browser" of ADR 0020 for what the user does.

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
- **The console links the installers.** They are named without the version (`nocode-windows.exe`,
  `nocode-macos.dmg`, `nocode-linux.AppImage`), so `releases/latest/download/<name>` never changes;
  the settings of a browser offer them, the system of the browser first. The DMG is for Apple
  silicon only (the runner `macos-latest`); an Intel Mac builds the application from source.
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

## Local, in the application (revision of 20 December 2026)

The owner: the main purpose of the application is to develop on Local from it.

- **Local is available in the desktop application only.** In a browser the Local environment is
  greyed, its pages say it runs in the application and link to the installers, and nothing is read
  from it (a key an earlier version kept is ignored). What linked Local by hand is gone: the three
  steps, the key to paste, the zip of a project with no remote, "forget the key".
- **The folder is asked when the editor opens**, never by clicking on the environment: the system
  dialog, once per project, kept in `settings.json`. The console names a project, the main process
  holds the path: the console cannot make the application run anything anywhere.
- **The application runs what the user guide types**: in a fresh clone `pnpm install` then
  `pnpm bootstrap` (which starts Postgres and Valkey in Docker and writes the `.env` files); in a
  project already set up, `pnpm infra:up` if it has that script; then `pnpm dev`. It reads the
  `ADMIN_API_KEY` of `apps/api/.env` and gives it to the console, which keeps it as if pasted, so
  the reading by the browser of ADR 0020 is reused as it is.
- **Docker and the toolchains are the user's**: the application does not install them. A step that
  fails with Docker in its output says "Docker does not answer"; the other failures show the last
  lines the commands wrote, in the console.
- **State and shutdown.** The console shows stopped, preparing, running or failed, the folder, the
  problem and the output. `pnpm dev` runs in its own process group (`taskkill /T` on Windows), and
  quitting the application, like "Stop Local", ends it, after 8 s by force. The containers of
  `pnpm infra:up` stay up, as they do when `pnpm dev` is stopped by hand.
- **The simplest choice**: one `pnpm dev` per project, the first start asking nothing but the
  folder. Bringing Node, pnpm and Docker inside the application, or cloning the repository for
  the user into a default folder, were not done.

## Installers before a release (revision of 21 December 2026)

No release existed yet, so `releases/latest/download/…` was a 404 for the owner who wanted to try
the application. A release is made by a promotion to `main`, which is rare.

- **A rolling pre-release per branch.** A push to `staging` (since 23 December, a run by hand for `dev`: three systems built for each merge were too much for the runners) runs `desktop.yml`, which builds
  the three installers and, once all three have, deletes and makes again the pre-release
  `desktop-<branch>` at the pushed commit, with the installers under the same names. A pre-release is
  never `releases/latest`, so the stable link keeps meaning the last version.
- **The console links the release of the branch the instance follows** (`channel` of the tool
  version): `dev` and `staging` their own pre-release, any other the last release.
- **When nothing is published, the settings say so**: the console asks GitHub for the release (from
  the browser, without a token) and offers only the installers that are in it; a 404 shows a
  sentence instead of links that fail. If GitHub cannot be reached, the links stay.
- **Nothing to sign or keep secret.** The installers are unsigned (no certificate is held) and built
  with the `GITHUB_TOKEN` of the run, so publishing from a public repository needs no secret.
- Rejected: moving a tag by force without deleting the release (the old installers would stay under
  the new commit); a stable release made by hand (it would give a version number to a build that
  is not a promotion).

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
