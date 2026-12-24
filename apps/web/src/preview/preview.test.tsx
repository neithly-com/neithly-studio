// The page of `neithly-studio extension preview`: the screens of a folder drawn by the components of
// the console, with a network of its own that answers only what the screens call.
import "../styles.css";
import { QueryClientProvider } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import { showLanguage } from "#src/i18n/i18n";
import {
  installPreviewFetch,
  type PreviewState,
  ROUTE_NAMES,
  UnknownRoute,
} from "#src/preview/adapter";
import { PreviewPage } from "#src/preview/preview-page";
import { createQueryClient } from "#src/query-client";

const KEY = "alice--hello";
const FILES: Record<string, string> = {
  "screens/hello.screen.json": JSON.stringify({
    ui: 1,
    id: "hello",
    title: { key: "title" },
    at: "ui.project-page@1",
    body: [
      { type: "heading", text: { key: "heading" } },
      {
        type: "field",
        document: "settings.json",
        path: "greeting",
        label: { key: "greeting.label" },
        control: "text",
      },
    ],
  }),
  "documents/settings.document.json": JSON.stringify({
    id: "settings",
    file: "settings.json",
    default: { greeting: "Hello" },
  }),
  "data/settings.json": JSON.stringify({ greeting: "Hello" }),
  "locales/en.json": JSON.stringify({
    title: "Hello",
    heading: "Hello screen",
    "greeting.label": "Greeting",
  }),
  // A text missing in French: the page says so and English stands in.
  "locales/fr.json": JSON.stringify({ title: "Bonjour", heading: "Écran de bonjour" }),
};

/** What the command makes of the folder: here by hand, as the answer of the API for a branch. */
function stateOf(files: Record<string, string>): PreviewState {
  const parse = (path: string) => JSON.parse(files[path] ?? "{}") as Record<string, unknown>;
  return {
    key: KEY,
    folder: "./hello",
    screens: {
      branch: "preview",
      screens: [{ extension: KEY, screen: parse("screens/hello.screen.json") }],
      hidden: [],
      problems: [],
      locales: [
        {
          extension: KEY,
          messages: { en: parse("locales/en.json"), fr: parse("locales/fr.json") },
        },
      ],
      documents: [
        {
          extension: KEY,
          declarations: [
            { ...parse("documents/settings.document.json"), maxBytes: 100000, shared: false },
          ],
        },
      ],
      stale: false,
    } as unknown as PreviewState["screens"],
    files,
    problems: [],
    warnings: ['The key "greeting.label" has no text in fr'],
    languages: [
      { code: "en", missing: [] },
      { code: "fr", missing: ["greeting.label"] },
    ],
    version: 1,
  };
}

let restore: (() => void) | undefined;
afterEach(async () => {
  restore?.();
  await showLanguage("en");
});

describe("the preview of an extension", () => {
  it("draws the screen of the folder with the components of the console, in the language chosen", async () => {
    const state = stateOf(FILES);
    const unknown: UnknownRoute[] = [];
    const memory = new Map<string, string>();
    restore = installPreviewFetch({
      state: () => state,
      memory,
      unknown: (error) => unknown.push(error),
    });
    await showLanguage("fr");
    const screen = await render(
      <QueryClientProvider client={createQueryClient()}>
        <PreviewPage state={state} unknown={[]} />
      </QueryClientProvider>,
    );
    await expect.element(screen.getByRole("heading", { name: "Bonjour" })).toBeVisible();
    // The field reads its document through the network of the preview, the example data of the folder.
    await expect.element(screen.getByRole("textbox")).toHaveValue("Hello");
    // The text French lacks is said, with the fallback; English stands in for the label.
    await expect.element(screen.getByText(/1 texte manquant en fr/)).toBeVisible();
    await expect.element(screen.getByText("Greeting")).toBeVisible();
    expect(unknown).toEqual([]);
    await page.screenshot({ path: "./.shots/extension-preview.png" });
  });

  it("keeps what is typed in the page and never in the folder", async () => {
    const state = stateOf(FILES);
    const memory = new Map<string, string>();
    restore = installPreviewFetch({ state: () => state, memory, unknown: () => {} });
    const screen = await render(
      <QueryClientProvider client={createQueryClient()}>
        <PreviewPage state={state} unknown={[]} />
      </QueryClientProvider>,
    );
    const field = screen.getByRole("textbox");
    await field.fill("Salut");
    field.element().blur();
    await expect.poll(() => memory.get("data/settings.json")).toContain("Salut");
    expect(state.files["data/settings.json"]).toBe(FILES["data/settings.json"]);
  });

  it("answers a route it does not know with its name, never with nothing", async () => {
    const state = stateOf(FILES);
    const unknown: UnknownRoute[] = [];
    restore = installPreviewFetch({
      state: () => state,
      memory: new Map(),
      unknown: (error) => unknown.push(error),
    });
    const answer = await fetch("/api/projects/preview/branches");
    expect(answer.status).toBe(501);
    expect(await answer.json()).toMatchObject({ problem: "preview_unsupported" });
    expect(unknown.map((error) => error.message)).toEqual([
      "The preview does not answer GET /projects/preview/branches",
    ]);
  });

  it("knows every call the screens make to the API", () => {
    // The functions of the generated client the screen components use: a call added later that the
    // preview cannot answer would break it for every author, so this fails until it can. The
    // document is read through `readShown` (readDraft, readRepositoryFile) and written through
    // `writeExtensionDocument`, which are in the table too.
    const sources = import.meta.glob(
      ["../components/extension-screens/*.{ts,tsx}", "../components/index-with-drafts.ts"],
      { query: "?raw", import: "default", eager: true },
    ) as Record<string, string>;
    const used = new Set<string>();
    for (const source of Object.values(sources)) {
      for (const [, names] of source.matchAll(
        /import \{([^}]*)\} from "#src\/api\/generated\/api"/g,
      )) {
        for (const name of names!
          .split(",")
          .map((one) => one.trim())
          .filter(Boolean)) {
          // A hook (`useX`), a query key or its options (`getXQueryKey`) name the function `x`.
          const call = name.replace(/^get(.*)Query(Key|Options)$/, "$1").replace(/^use/, "");
          used.add(call.replace(/^./, (first) => first.toLowerCase()));
        }
      }
    }
    // The preview has no extension the tool hides, so nothing restores one.
    const NOT_IN_PREVIEW = ["restoreExtensionScreens"];
    expect(
      [...used].filter((name) => !ROUTE_NAMES.includes(name) && !NOT_IN_PREVIEW.includes(name)),
    ).toEqual([]);
    for (const name of ["readDraft", "readRepositoryFile", "writeExtensionDocument"]) {
      expect(ROUTE_NAMES).toContain(name);
    }
  });
});
