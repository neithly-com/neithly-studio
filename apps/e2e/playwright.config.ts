import { join } from "node:path";

import { defineConfig } from "@playwright/test";

import { apiDatabaseUrl } from "#fixtures/database";
import { newRegistryKey, REGISTRY_FILE } from "#fixtures/registry";
import {
  ADMIN_ORIGIN,
  ADMIN_PORT,
  API_ORIGIN,
  API_PORT,
  EXECUTOR_ORIGIN,
  EXECUTOR_PORT,
  GITHUB_ORIGIN,
  GITHUB_PORT,
  REGISTRY_ORIGIN,
  REGISTRY_PORT,
  WEB_ORIGIN,
  WEB_PORT,
} from "#fixtures/servers";
import { STORAGE_STATE } from "#fixtures/session";
import { leftOut, PROJECTS } from "#tests/projects";

/** Only the tests that need the network. */
const NETWORK = process.env.E2E_NETWORK === "1";

/**
 * The extensions the API imports, and the executor reads: a folder of their own, not the home of the
 * user. Under `.extensions`, where the API also keeps what it saw of the registry.
 */
const EXTENSIONS_DIR = join(import.meta.dirname, ".extensions", "installed");

// Made once, by the process that starts the servers: its workers inherit the variable.
process.env.E2E_REGISTRY_KEY ??= newRegistryKey();

/** What the API and the executor share: only the two of them know it. */
const EXECUTOR_SECRET = "ab".repeat(32);

// Serves the built apps; run through the `e2e` task, which builds them first, in the projects of
// tests/projects.ts.
export default defineConfig({
  testDir: "tests",
  globalSetup: "./global-setup.ts",
  // Off the CI too: a stray test.only would skip the rest of the suite without a word.
  forbidOnly: true,
  // The machines of the CI are shared, and some tests measure time (motion.spec.ts): a frame that
  // comes late there fails one now and then. Run again, it is reported as flaky, not passed over.
  retries: process.env.CI ? 2 : 0,
  fullyParallel: true,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: WEB_ORIGIN,
    // Signed in with the account of the e2e, which the global setup writes here.
    storageState: STORAGE_STATE,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  // Each leaves out the tests that are not for it (`where`, tests/projects.ts).
  // The tests tagged @network (they read nodejs.org and the registry) run alone, in their own job of
  // the CI (E2E_NETWORK), and are left out of the others.
  projects: PROJECTS.map((project) => ({
    ...project,
    ...(NETWORK ? { grep: /@network/ } : {}),
    grepInvert: NETWORK ? leftOut(project.name) : [leftOut(project.name), /@network/],
  })),
  // Never one already running: the dev servers have other settings and other data.
  webServer: [
    {
      command: "node fixtures/fake-npm-registry.ts",
      url: `${REGISTRY_ORIGIN}/health`,
      env: { E2E_REGISTRY_PORT: String(REGISTRY_PORT) },
      reuseExistingServer: false,
    },
    {
      command: "node fixtures/fake-github.ts",
      url: `${GITHUB_ORIGIN}/health`,
      env: { E2E_GITHUB_PORT: String(GITHUB_PORT) },
      reuseExistingServer: false,
    },
    {
      // The execution server, for the pages that read the code of a project: a folder of its own
      // for the repositories, the fake registry for the packages, and no system user per project
      // (the image makes them, this machine does not).
      command: "node --env-file-if-exists=.env dist/main.js",
      cwd: "../executor",
      url: `${EXECUTOR_ORIGIN}/health`,
      env: {
        PORT: String(EXECUTOR_PORT),
        HOST: "127.0.0.1",
        EXECUTOR_SECRET,
        EXTENSIONS_DIR,
        WORKSPACES_DIR: join(import.meta.dirname, ".workspaces"),
        NPM_REGISTRY: REGISTRY_ORIGIN,
        ISOLATE: "off",
        SHARED_PACKAGES: "off",
      },
      reuseExistingServer: false,
    },
    {
      command: "node fixtures/fake-admin-api.ts",
      url: `${ADMIN_ORIGIN}/health`,
      env: { E2E_ADMIN_PORT: String(ADMIN_PORT) },
      reuseExistingServer: false,
    },
    {
      command: "node --env-file-if-exists=.env dist/main.js",
      cwd: "../api",
      url: `${API_ORIGIN}/health`,
      // Set here, they win over the .env: a port of its own, the database of the tests, a secret
      // of the tests, which seals the keys of the environments the global setup adds, and every
      // address allowed: the fake admin API is on this machine, which `public` refuses.
      env: {
        PORT: String(API_PORT),
        HOST: "127.0.0.1",
        DATABASE_URL: apiDatabaseUrl(),
        ENVIRONMENT_KEYS_SECRET: "e2e0".repeat(16),
        ENVIRONMENT_ADDRESSES: "any",
        EXECUTOR_URL: EXECUTOR_ORIGIN,
        EXECUTOR_SECRET,
        // The extensions are imported from the fake GitHub, into a folder of their own, and the
        // registry of official ones is not read from the network: the tests sign their own
        // (fixtures/registry.ts), with a key of the run.
        EXTENSION_GITHUB_API_URL: GITHUB_ORIGIN,
        EXTENSION_GITHUB_CODELOAD_URL: GITHUB_ORIGIN,
        EXTENSIONS_DIR,
        EXTENSION_REGISTRY_URL: "off",
        MARKETPLACE_URL: `${GITHUB_ORIGIN}/marketplace/index.json`,
        EXTENSION_REGISTRY_FILE: REGISTRY_FILE,
        EXTENSION_REGISTRY_KEY: process.env.E2E_REGISTRY_KEY,
      },
      reuseExistingServer: false,
    },
    {
      // Its proxy sends /api to the API, like Caddy in production.
      command: `pnpm exec vite preview --host 127.0.0.1 --port ${WEB_PORT} --strictPort`,
      cwd: "../web",
      url: WEB_ORIGIN,
      env: { API_PROXY_TARGET: API_ORIGIN },
      reuseExistingServer: false,
    },
  ],
});
