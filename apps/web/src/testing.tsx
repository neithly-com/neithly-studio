import { QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { HttpResponse, http, passthrough } from "msw";
import { setupWorker } from "msw/browser";
import { Fragment, StrictMode } from "react";
import { afterAll, afterEach, beforeAll, expect, onTestFinished, vi } from "vitest";
import { render } from "vitest-browser-react";
import { type Locator, page, userEvent } from "vitest/browser";

import { showLanguage } from "#src/i18n/i18n";
import { forgetDraftQueues } from "#src/lib/editor/draft-queue";
import {
  applyPreferences,
  getPreferences,
  PREFERENCES_KEY,
  resetPreferences,
} from "#src/lib/preferences";
import { createQueryClient } from "#src/query-client";
import { createAppRouter } from "#src/router";
import { health, localRepository, noRepository, signedIn } from "#src/test-fixtures";
import { resetTestPreferences, TEST_LANGUAGE } from "#src/test-language";

/** The language of a viewer who chose other things, and not that one. */
function keepTestLanguage() {
  const saved = JSON.parse(localStorage.getItem(PREFERENCES_KEY) ?? "{}") as object;
  localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ language: TEST_LANGUAGE, ...saved }));
}

export interface RenderOptions {
  /** None chosen: the page reads as it does to a new viewer. */
  language?: "default";
  /**
   * The preferences the viewer kept, as a reload of the page reads them: what the test stored
   * before. By default, those of a new viewer.
   */
  keepPreferences?: boolean;
  /**
   * In StrictMode, as main.tsx renders it in dev: React mounts each effect twice, and the first
   * read of each query is cancelled and asked again. Off by default: the other tests count the
   * requests a page makes, as a built page makes them.
   */
  strict?: boolean;
}

/**
 * The whole SPA, routes included, opened at `path`, as main.tsx makes it: the query client of the
 * app, its retries included (a 5xx is asked again three times), which come at once here.
 */
export async function renderApp(
  path: string,
  { keepPreferences = false, language, strict = false }: RenderOptions = {},
) {
  if (keepPreferences) {
    if (language === undefined) keepTestLanguage();
    // What a reload reads: what is stored, as the page takes the write of another tab.
    window.dispatchEvent(
      new StorageEvent("storage", { key: PREFERENCES_KEY, storageArea: localStorage }),
    );
  } else if (language === "default") {
    localStorage.removeItem(PREFERENCES_KEY);
    resetPreferences();
  } else {
    resetTestPreferences();
  }
  // A page opened anew, not reloaded: nothing kept in the tab by the test before.
  if (!keepPreferences) sessionStorage.clear();
  applyPreferences(getPreferences());
  await showLanguage(getPreferences().language);
  // Everything at once: what a test reads is there, not on its way (styles.css, « Motion »). A
  // test of motion deletes it.
  document.documentElement.dataset.motionOff = "";
  // The saves a test left to try again do not land in the next one.
  onTestFinished(forgetDraftQueues);
  const router = createAppRouter(createMemoryHistory({ initialEntries: [path] }));
  const queryClient = createQueryClient();
  queryClient.setDefaultOptions({
    ...queryClient.getDefaultOptions(),
    queries: { ...queryClient.getDefaultOptions().queries, retryDelay: 0 },
  });
  const Strict = strict ? StrictMode : Fragment;
  const screen = await render(
    <Strict>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </Strict>,
  );
  return Object.assign(screen, { queryClient, router });
}

/**
 * « Abandonner le brouillon » of the pane, then the same button of the dialog that asks it once
 * (test of 2026-12-13).
 */
export async function giveUpDraft(screen: Awaited<ReturnType<typeof renderApp>>) {
  await screen.getByRole("button", { name: "Abandonner le brouillon" }).click();
  await confirmGiveUp(screen);
}

/** The dialog of « Abandonner le brouillon », confirmed. */
export async function confirmGiveUp(screen: Awaited<ReturnType<typeof renderApp>>) {
  await screen
    .getByRole("alertdialog", { name: /^Abandonner le brouillon de / })
    .getByRole("button", { name: "Abandonner le brouillon" })
    .click();
}

/**
 * The clock of the polling in the hands of the test, until it ends: React Query reads again on
 * `setInterval`, which this fakes (and nothing else: the page clock, the delays of MSW and the
 * animations keep the real time). Call it before `renderApp`. `until(ready, ms)` moves it on by
 * `ms` at each look of `expect.poll`, until `ready()` holds: the reads of a page that polls every
 * 2 s come as fast as the test looks, rather than after seconds of waiting.
 */
export function pollingClock() {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"], shouldAdvanceTime: true });
  onTestFinished(() => {
    vi.useRealTimers();
  });
  return {
    advance: (ms: number) => vi.advanceTimersByTime(ms),
    until: (ready: () => unknown, ms: number) =>
      expect
        .poll(() => {
          if (ready()) {
            return true;
          }
          vi.advanceTimersByTime(ms);
          return false;
        })
        .toBe(true),
  };
}

/**
 * Vite serves the code at paths that look like those of the API: the generated handler of the
 * path `projects/:projectId/environments/:environmentId/runs/:runId`, under any origin, answers
 * for the module
 * `/src/routes/projects/$projectId/environments/$environmentId/runs/index.tsx` too, with JSON,
 * and the page of the test reloads. The modules always pass, first of every handler.
 */
const modules = http.all(/\/(?:src|node_modules|@fs|@id|@vite)\//, () => passthrough());

/**
 * MSW in place of the API for the tests of a file: `handlers`, and what a test adds with
 * `worker.use` until it ends.
 */
/**
 * What the API answers when a test asks nothing else of it: the health of an environment, which
 * the sidebar and the header read on every page.
 */
const fallbacks = [
  // Signed in, as every page but the screens of the accounts is shown (ADR 0039).
  http.get("*/session", () => HttpResponse.json(signedIn)),
  // Each page of a project says it is open (ADR 0079).
  http.post("*/projects/:projectId/opened", () => new HttpResponse(null, { status: 204 })),
  // The settings of Dev list its variables (ADR 0084): none, unless a test says otherwise.
  http.get("*/projects/:projectId/environments/:environmentId/dev/variables", () =>
    HttpResponse.json({ variables: [] }),
  ),
  // The preferences list the passkeys of the account: none, unless a test says otherwise.
  // Passkeys are not offered, unless a test says otherwise: nothing of them is shown.
  http.get("*/session/passkeys", () => HttpResponse.json({ enabled: false })),
  http.get("*/account/passkeys", () => HttpResponse.json({ passkeys: [] })),
  http.get("*/account/api-keys", () => HttpResponse.json({ apiKeys: [] })),
  http.get("*/account/sessions", () => HttpResponse.json({ sessions: [] })),
  http.get("*/account/security-log", () => HttpResponse.json({ events: [], total: 0 })),
  http.get("*/people-security-log", () => HttpResponse.json({ events: [], total: 0 })),
  // No updater beside the tool: no update button, unless a test says otherwise.
  http.get("*/tool/update", () =>
    HttpResponse.json({
      enabled: false,
      reachable: false,
      state: null,
      step: null,
      outcome: null,
      reason: null,
      detail: null,
      backup: null,
      startedAt: null,
      finishedAt: null,
    }),
  ),
  // Room on the disk of the tool, unless a test says otherwise: nothing warns of it.
  http.get("*/tool/disk", () => HttpResponse.json({ level: "ok", free: null, total: null })),
  http.get("*/confirmations", () => HttpResponse.json({ confirmations: [] })),
  // No OAuth App of GitHub, unless a test says otherwise: nothing of it is shown.
  http.get("*/session/github", () => HttpResponse.json({ enabled: false })),
  http.get("*/projects/:projectId/environments/:environmentId/health", () =>
    HttpResponse.json(health),
  ),
  // The kinds the tool knows: its own, and FastAPI, as its extension brings it (ADR 0032).
  http.get("*/app-kinds", () =>
    HttpResponse.json({
      kinds: [
        {
          id: "nestjs",
          label: "NestJS",
          family: "api",
          language: "typescript",
          extension: false,
          newApplication: true,
        },
        {
          id: "vite",
          label: "Vite",
          family: "web",
          language: "typescript",
          extension: false,
          newApplication: false,
        },
        {
          id: "fastapi",
          label: "FastAPI",
          family: "api",
          language: "python",
          extension: true,
          newApplication: true,
        },
      ],
    }),
  ),
  // A tool built from its source: it knows no version, and no newer one is told (ADR 0040).
  http.get("*/tool/version", () =>
    HttpResponse.json({
      version: null,
      commit: null,
      channel: "main",
      image: null,
      check: "source",
      checkedAt: null,
      latest: null,
    }),
  ),
  // The installers of the desktop application, as GitHub lists them (read from the browser).
  http.get("https://api.github.com/repos/neithly-com/neithly-studio/releases/*", () =>
    HttpResponse.json({
      assets: [
        { name: "neithly-studio-windows.exe" },
        { name: "neithly-studio-macos.dmg" },
        { name: "neithly-studio-linux.AppImage" },
      ],
    }),
  ),
  // No description of any API: what they serve is not told.
  http.get("*/projects/:projectId/environments/:environmentId/plan", () =>
    HttpResponse.json({ applications: [] }),
  ),
  // No repository yet: the applications are those of the project as the test gives it.
  http.get("*/projects/:projectId/applications", () =>
    HttpResponse.json({
      branch: null,
      problem: "no_repository",
      changed: false,
      applications: [],
      kinds: {},
      unrecognised: [],
    }),
  ),
  // No repository yet; one made from scratch when asked.
  http.get("*/projects/:projectId/repository", () => HttpResponse.json(noRepository)),
  // The remote answers with its token, whenever the page asks it.
  http.get("*/projects/:projectId/repository/connection", () =>
    HttpResponse.json({ state: "connected", checkedAt: new Date().toISOString() }),
  ),
  // Nothing ahead on the remote, whatever page asks (the header of every page reads it).
  http.get("*/projects/:projectId/repository/remote-state", () =>
    HttpResponse.json({
      state: "connected",
      checkedAt: new Date().toISOString(),
      branches: [],
      kept: [],
    }),
  ),
  // No date known of the commits an environment runs, unless a test says one.
  http.get("*/projects/:projectId/repository/commit-dates", () => HttpResponse.json({ dates: {} })),
  http.put("*/projects/:projectId/repository", () =>
    HttpResponse.json(localRepository, { status: 201 }),
  ),
  // No history of a workflow read: the versions say their numbers alone.
  http.get("*/projects/:projectId/repository/version-history", () =>
    HttpResponse.json({ statusCode: 404, problem: "not_found" }, { status: 404 }),
  ),
  // No draft on any branch.
  http.get("*/projects/:projectId/repository/drafts", ({ request }) =>
    HttpResponse.json({
      branch: new URL(request.url).searchParams.get("branch"),
      head: "0".repeat(40),
      drafts: [],
    }),
  ),
  // The tables of a branch have no type: that of the people, the tool's own, can be given to one.
  http.get("*/projects/:projectId/table-types", ({ request }) =>
    HttpResponse.json({
      branch: new URL(request.url).searchParams.get("branch"),
      types: [
        { type: "users", label: "Users", extension: null, unique: true, asked: [], tables: [] },
      ],
    }),
  ),
  // No draft kept on a branch the repository no longer has (ADR 0019).
  http.get("*/projects/:projectId/repository/drafts/gone", () =>
    HttpResponse.json({ branches: [] }),
  ),
  // No job of the executor yet.
  http.get("*/projects/:projectId/repository/jobs", () => HttpResponse.json({ jobs: [] })),
  // No view of the runs saved.
  http.get("*/projects/:projectId/views", () => HttpResponse.json({ views: [] })),
  // No workflow hidden from the statistics.
  http.get("*/projects/:projectId/hidden-stats", () => HttpResponse.json({ workflows: [] })),
  // Nothing missing: the variables of an environment, read beside its health.
  http.get("*/projects/:projectId/environments/:environmentId/variables", () =>
    HttpResponse.json({ branch: null, applications: [] }),
  ),
  // No route documented.
  http.get(
    "*/projects/:projectId/environments/:environmentId/applications/:applicationId/routes",
    () => HttpResponse.json({ readAt: "2026-11-12T09:00:00.000Z", routes: [] }),
  ),
];

/**
 * Long enough for any stop, short of the 30 s of a hook. The service worker of MSW answers
 * `stop()` only once every request it holds has its response: a handler that never answers
 * (`delay("infinite")`) holds it for ever, and the file would end on a hook that timed out, with
 * nothing to say why (while the page of the last test, still there, polls the proxy of Vite).
 */
const STOP_MS = 10_000;

async function stopWithin(worker: ReturnType<typeof setupWorker>, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () =>
        reject(
          new Error(
            `MSW did not stop within ${ms / 1000} s: a handler holds a request it never answers. ` +
              'Answer it when the test ends (onTestFinished), not with delay("infinite").',
          ),
        ),
      ms,
    );
  });
  try {
    await Promise.race([worker.stop(), late]);
  } finally {
    clearTimeout(timer);
  }
}

export function mockApi(...handlers: Parameters<typeof setupWorker>) {
  const worker = setupWorker(modules, ...handlers, ...fallbacks);
  // What a test adds goes before the handlers of the file, after the modules.
  const use = worker.use.bind(worker);
  worker.use = (...more) => use(modules, ...more);
  beforeAll(() => worker.start({ quiet: true, onUnhandledFrame: "error" }));
  afterAll(() => stopWithin(worker, STOP_MS));
  afterEach(() => worker.resetHandlers());
  return worker;
}

/**
 * Picks an option of a list with a search (`Combobox`): opens it, then clicks the option, which is
 * said whole when given as a string, so that « orders » is not « orders_items ».
 */
export async function pick(field: Locator, option: string | RegExp) {
  await field.click();
  await page
    .getByRole(
      "option",
      typeof option === "string" ? { name: option, exact: true } : { name: option },
    )
    .click();
}

/** Chooses an option of a compact filter menu (`FacetMenu`, single): opens it, takes the option. */
export async function pickFacet(trigger: Locator, option: string) {
  await trigger.click();
  await page.getByRole("menuitemradio", { name: option, exact: true }).click();
}

/** What a list with a search (`Combobox`) offers when opened, in order, as its rows read. */
export async function optionsOf(field: Locator) {
  await field.click();
  await expect.element(page.getByRole("option").first()).toBeVisible();
  const rows = page
    .getByRole("option")
    .elements()
    .map((row) => row.textContent?.trim() ?? "");
  await userEvent.keyboard("{Escape}");
  return rows;
}

/** Opens the list of errors and warnings from its count in the top bar. */
export async function openProblems(screen: Awaited<ReturnType<typeof renderApp>>) {
  await screen.getByRole("button", { name: /^Alertes et erreurs : / }).click();
  return screen.getByRole("dialog", { name: "Alertes et erreurs" });
}
