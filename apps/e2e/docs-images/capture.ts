/**
 * Takes the screenshots of the documentation, in each language, from the
 * example project of `seed.ts`: `node docs-images/capture.ts`. Needs `ffmpeg`. Run it again when
 * the interface changes. `DOCS_THEME=light` takes them on the light theme.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { chromium, type APIRequestContext, type Browser, type Page } from "@playwright/test";

import { ACCOUNT, LANGUAGES, PROJECT, WEB, type Language } from "#docs-images/config";

/** A part of the page, in CSS pixels. */
type Box = { x: number; y: number; width: number; height: number };

const OUT = resolve(process.env.DOCS_IMAGES_DIR ?? "../../docs/user/images");
const THEME = process.env.DOCS_THEME ?? "dark";
const WORKFLOW = "apps/api/src/orders/confirm-order.workflow.ts";
const FUNCTION = "apps/api/src/orders/functions/send-invoice.function.ts";

const WORDS = {
  en: {
    newFunction: "New function…",
    addAfter: "Add a node after reserveStock",
    functions: "Functions of the project",
    code: "Code",
    retries: "Failures and retries",
    retry: "Retry",
    tries: "3 attempts",
    delay: "Delay between attempts",
  },
  fr: {
    newFunction: "Nouvelle fonction…",
    addAfter: "Ajouter un nœud après reserveStock",
    functions: "Fonctions du projet",
    code: "Code",
    retries: "Échecs et nouveaux essais",
    retry: "Nouvel essai",
    tries: "3 essais",
    delay: "Délai entre les essais",
  },
} as const;

const written: string[] = [];

async function still(page: Page, file: string, clip: Box): Promise<void> {
  const scratch = mkdtempSync(join(tmpdir(), "docs-"));
  const png = join(scratch, "shot.png");
  await page.screenshot({ path: png, clip });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", png, "-quality", "88", file]);
  rmSync(scratch, { recursive: true });
  written.push(file);
}

async function open(browser: Browser, language: Language): Promise<Page> {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 2,
    locale: language,
  });
  await context.addInitScript(
    (preferences) =>
      localStorage.setItem("neithly-studio.preferences", JSON.stringify(preferences)),
    { language, theme: THEME },
  );
  const signedIn = await context.request.post(`${WEB}/api/session`, {
    data: { email: ACCOUNT.email, password: ACCOUNT.password },
    headers: { origin: WEB },
  });
  if (!signedIn.ok()) {
    throw new Error(`Sign in: ${signedIn.status()}`);
  }
  await discardDrafts(context.request);
  return context.newPage();
}

/** Choosing a setting in a capture saves a draft: each run starts from the committed code. */
async function discardDrafts(request: APIRequestContext): Promise<void> {
  const { projects } = (await (await request.get(`${WEB}/api/projects`)).json()) as {
    projects: { id: string; slug: string }[];
  };
  const id = projects.find((project) => project.slug === PROJECT.slug)?.id;
  const drafts = `${WEB}/api/projects/${id}/repository/drafts/branch?branch=dev`;
  const discarded = await request.delete(drafts, { headers: { origin: WEB } });
  if (!discarded.ok()) {
    throw new Error(`Discard the drafts: ${discarded.status()}`);
  }
}

async function visit(page: Page, path: string): Promise<void> {
  await page.goto(`${WEB}/projects/${PROJECT.slug}/editor?path=${encodeURIComponent(path)}`);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1500);
}

async function functionsPage(page: Page, language: Language): Promise<void> {
  const words = WORDS[language];
  const file = (name: string) => join(OUT, language, `functions-${name}.webp`);

  await visit(page, WORKFLOW);
  const folder = page.getByText("orders", { exact: true }).first();
  // Far right of the row, so the menu does not cover the folder it is about.
  const row = (await folder.boundingBox())!;
  await page.mouse.click(row.x + 110, row.y + row.height / 2, { button: "right" });
  const item = page.getByRole("menuitem", { name: words.newFunction });
  await item.waitFor();
  await page.waitForTimeout(300);
  await still(page, file("create"), { x: 225, y: 250, width: 620, height: 420 });
  await page.keyboard.press("Escape");

  await visit(page, FUNCTION);
  await page.getByText(words.code, { exact: true }).first().click();
  const line = (text: string) => page.locator(".cm-line").filter({ hasText: text }).first();
  await line("@WorkflowFunction").waitFor();
  await page.waitForTimeout(800);
  const editor = (await page.locator(".cm-editor").boundingBox())!;
  await still(page, file("code"), { x: editor.x, y: editor.y, width: 760, height: 200 });

  await visit(page, WORKFLOW);
  await page.getByText("reserveStock", { exact: true }).first().click();
  await page.getByRole("button", { name: words.addAfter }).click();
  await page.keyboard.type("send");
  const group = page.getByText(words.functions, { exact: true }).first();
  await group.waitFor();
  await page.waitForTimeout(500);
  const picker = (await page.getByRole("dialog").last().boundingBox())!;
  await still(page, file("call"), picker);
  await page.keyboard.press("Escape");
}

async function retryGuide(page: Page, language: Language): Promise<void> {
  const words = WORDS[language];
  const file = (name: string) => join(OUT, language, `retry-a-step-${name}.webp`);

  await visit(page, WORKFLOW);
  await page.getByText("reserveStock", { exact: true }).first().click();
  const heading = page.getByRole("button", { name: words.retries });
  await heading.evaluate((element) => element.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(500);
  await still(page, file("open"), { x: 510, y: 120, width: 770, height: 420 });

  await page.getByLabel(words.retry, { exact: true }).click();
  await page.getByRole("option", { name: words.tries }).click();
  const delay = page.getByLabel(words.delay).first();
  await delay.fill("2");
  await delay.press("Tab");
  await heading.evaluate((element) => element.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(800);
  await still(page, file("set"), { x: 510, y: 120, width: 770, height: 420 });
}

async function routesReference(page: Page, language: Language): Promise<void> {
  const words = WORDS[language];
  await visit(page, "apps/api/src/app.controller.ts");
  await page.getByText(words.code, { exact: true }).first().click();
  const line = (text: string) => page.locator(".cm-line").filter({ hasText: text }).first();
  await line("@ForKey()").waitFor();
  await page.waitForTimeout(800);
  const from = (await line("@ApiOperation").boundingBox())!;
  await still(page, join(OUT, language, "routes-for-key.webp"), {
    x: from.x - 60,
    y: from.y - 16,
    width: 700,
    height: 130,
  });
}

const browser = await chromium.launch();
for (const language of LANGUAGES) {
  mkdirSync(join(OUT, language), { recursive: true });
  const page = await open(browser, language);
  await functionsPage(page, language);
  await routesReference(page, language);
  await retryGuide(page, language);
  await page.context().close();
}
await browser.close();
for (const file of written) {
  console.log(`${Math.round(statSync(file).size / 1024)} KB  ${file}`);
}
