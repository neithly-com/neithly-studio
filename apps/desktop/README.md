# @repo/desktop

The desktop application of the tool (ADR 0054): a window of Electron around the console of a tool
that runs elsewhere, on this machine or on a server. It holds no server.

## Run it

```bash
pnpm --filter @repo/desktop dev
```

It builds `dist/` and opens the window on `http://localhost:8080` (start the tool as the
[installation guide](../../docs/user/installation.md) says), or on the address kept in
`settings.json` of the folder of the application. **File → Change the server…** asks for another
address.

The first run downloads the Electron binary, which `pnpm install` does not (the catalog marks the
package `build: false`: no install script is approved). If `electron .` says it is missing, run
`node node_modules/electron/install.js` from this folder once.

## Make the installers

```bash
pnpm --filter @repo/desktop dist
```

Writes `release/`: an installer of the system it runs on (NSIS on Windows, DMG on macOS,
AppImage on Linux). They are not signed. In the CI, `.github/workflows/desktop.yml` builds the
three and `release.yml` attaches them to the release.

## Test it

`pnpm test` runs the units. `pnpm test:launch` starts the real application against a fake tool
(`launch/`), and `DESKTOP_PACKAGED=1 pnpm test:launch` the one `dist` unpacked; see
[docs/dev/tests.md](../../docs/dev/tests.md#the-desktop-application).

## Where things are

- `src/main.ts` the window, its guards, the menu and the single instance.
- `src/address.ts` the address typed, and what the window does with a navigation: pure, tested.
- `src/settings.ts` the address kept.
- `src/preload.ts` the only door to the desktop: `connect(address)`.
- `src/connect/` the page that asks for the address, in English and French. A plain script and a
  stylesheet, copied to `dist/` as they are.
- `build.ts` bundles `main.cjs` and `preload.cjs` with Rspack.
