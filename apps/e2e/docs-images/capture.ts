/**
 * Takes the annotated screenshots and the GIF of the documentation, in each language, from the
 * example project of `seed.ts`: `node docs-images/capture.ts`. Needs `ffmpeg`. Run it again when
 * the interface changes. `DOCS_THEME=light` takes them on the light theme.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { chromium, type APIRequestContext, type Browser, type Page } from "@playwright/test";

import { annotate, clear, type Box, type Mark } from "#docs-images/annotate";
import { ACCOUNT, LANGUAGES, PROJECT, WEB, type Language } from "#docs-images/config";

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
    stillFails: "If the step still fails",
    stop: "Stop the run",
    goOn: "Continue with a value",
    notes: {
      folder: "Right-click a folder of an API",
      choose: "Choose New function…",
      name: "The name the function is listed under",
      step: "One step: its code goes here",
      call: "Each step of each function is listed here",
      select: "Select the call",
      open: "Open Failures and retries",
      tries: "Choose 3 attempts",
      delay: "2 seconds, doubled at each attempt",
      after: "Then choose what happens",
      key: "Only a call that carries the API key gets in",
    },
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
    stillFails: "Si l'étape échoue encore",
    stop: "Arrêter le run",
    goOn: "Continuer avec une valeur",
    notes: {
      folder: "Clic droit sur un dossier d'une API",
      choose: "Choisissez Nouvelle fonction…",
      name: "Le nom sous lequel la fonction est listée",
      step: "Une étape : son code va ici",
      call: "Chaque étape de chaque fonction est listée ici",
      select: "Sélectionnez l'appel",
      open: "Ouvrez Échecs et nouveaux essais",
      tries: "Choisissez 3 essais",
      delay: "2 secondes, doublées à chaque essai",
      after: "Puis choisissez la suite",
      key: "Seul un appel qui porte la clé d'API entre",
    },
  },
} as const;

const written: string[] = [];

async function still(page: Page, file: string, clip: Box, marks: Mark[]): Promise<void> {
  const scratch = mkdtempSync(join(tmpdir(), "docs-"));
  const png = join(scratch, "shot.png");
  await annotate(page, marks);
  await page.screenshot({ path: png, clip });
  await clear(page);
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", png, "-quality", "88", file]);
  rmSync(scratch, { recursive: true });
  written.push(file);
}

/** A GIF of annotated screenshots, each one held long enough to be read. */
function gif(file: string, frames: Buffer[], seconds: number): void {
  const scratch = mkdtempSync(join(tmpdir(), "docs-"));
  const list = frames.map((frame, index) => {
    const png = join(scratch, `${index}.png`);
    writeFileSync(png, frame);
    return `file '${png}'\nduration ${seconds}`;
  });
  // The concat format ignores the duration of its last entry unless the file is named again.
  list.push(`file '${join(scratch, `${frames.length - 1}.png`)}'`);
  writeFileSync(join(scratch, "list.txt"), list.join("\n"));
  const filter = "split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none";
  const input = `-y -loglevel error -f concat -safe 0 -i ${join(scratch, "list.txt")}`;
  const output = `-vf ${filter} -fps_mode vfr -loop 0 ${file}`;
  execFileSync("ffmpeg", `${input} ${output}`.split(" "));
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
  await still(page, file("create"), { x: 225, y: 250, width: 720, height: 420 }, [
    { target: folder, step: 1, label: words.notes.folder, side: "top" },
    { target: item, step: 2, label: words.notes.choose, padding: 0 },
  ]);
  await page.keyboard.press("Escape");

  await visit(page, FUNCTION);
  await page.getByText(words.code, { exact: true }).first().click();
  const line = (text: string) => page.locator(".cm-line").filter({ hasText: text }).first();
  await line("@WorkflowFunction").waitFor();
  await page.waitForTimeout(800);
  const editor = (await page.locator(".cm-editor").boundingBox())!;
  await still(page, file("code"), { x: editor.x, y: editor.y, width: 760, height: 200 }, [
    { target: line("@WorkflowFunction"), label: words.notes.name, padding: 2, textOnly: true },
    { target: line("@Step()"), label: words.notes.step, padding: 2, textOnly: true, gap: 300 },
  ]);

  await visit(page, WORKFLOW);
  await page.getByText("reserveStock", { exact: true }).first().click();
  await page.getByRole("button", { name: words.addAfter }).click();
  await page.keyboard.type("send");
  const group = page.getByText(words.functions, { exact: true }).first();
  await group.waitFor();
  await page.waitForTimeout(500);
  const picker = (await page.getByRole("dialog").last().boundingBox())!;
  await still(page, file("call"), picker, [
    { target: page.getByText("send-invoice.run").first(), label: words.notes.call, side: "bottom" },
  ]);
  await page.keyboard.press("Escape");
}

async function retryGuide(page: Page, language: Language): Promise<void> {
  const words = WORDS[language];
  const frames: Buffer[] = [];
  const clip = { x: 510, y: 120, width: 770, height: 660 };
  const frame = async (marks: Mark[]) => {
    await annotate(page, marks);
    frames.push(await page.screenshot({ clip }));
    await clear(page);
  };

  await visit(page, WORKFLOW);
  const call = page.getByText("reserveStock", { exact: true }).first();
  const card = call.locator("xpath=ancestor::*[self::button or @role='button'][1]");
  await frame([{ target: card, step: 1, label: words.notes.select, side: "bottom" }]);

  await call.click();
  const heading = page.getByRole("button", { name: words.retries });
  await heading.evaluate((element) => element.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(500);
  await frame([{ target: heading, step: 2, label: words.notes.open, side: "left" }]);

  const retry = page.getByLabel(words.retry, { exact: true });
  await retry.click();
  const tries = page.getByRole("option", { name: words.tries });
  await tries.waitFor();
  await page.waitForTimeout(300);
  await frame([{ target: tries, step: 3, label: words.notes.tries, side: "left", padding: 1 }]);
  await tries.click();

  const delay = page.getByLabel(words.delay).first();
  await delay.fill("2");
  await delay.press("Tab");
  await page.waitForTimeout(500);
  await frame([{ target: delay, step: 4, label: words.notes.delay, side: "left" }]);

  const stop = page.getByText(words.stop, { exact: true });
  await stop.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await page.waitForTimeout(500);
  await frame([
    { target: stop, step: 5, label: words.notes.after, side: "left" },
    { target: page.getByText(words.goOn, { exact: true }) },
  ]);
  gif(join(OUT, language, "retry-a-step.gif"), frames, 2.5);
}

async function routesReference(page: Page, language: Language): Promise<void> {
  const words = WORDS[language];
  await visit(page, "apps/api/src/app.controller.ts");
  await page.getByText(words.code, { exact: true }).first().click();
  const line = (text: string) => page.locator(".cm-line").filter({ hasText: text }).first();
  await line("@ForKey()").waitFor();
  await page.waitForTimeout(800);
  const from = (await line("@ApiOperation").boundingBox())!;
  await still(
    page,
    join(OUT, language, "routes-for-key.webp"),
    { x: from.x - 60, y: from.y - 16, width: 700, height: 130 },
    [{ target: line("@ForKey()"), label: words.notes.key, padding: 2, textOnly: true, gap: 290 }],
  );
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
