/**
 * Takes the screenshots that need a filled application, in each language:
 * `node docs-images/clinic.ts`. It reads a project of the account of `config.ts` (a veterinary
 * clinic: its owners, animals and appointments, deployed to Dev), named by `DOCS_PROJECT`. Needs
 * `ffmpeg`.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { chromium, type Page } from "@playwright/test";

import { OUT, report, signedIn, still } from "#docs-images/browser";
import { LANGUAGES, WEB, type Language } from "#docs-images/config";

const PROJECT = `${WEB}/projects/${process.env.DOCS_PROJECT ?? "les-trois-pattes"}`;
const source = (path: string) => `${PROJECT}/editor?path=${encodeURIComponent(path)}`;
const CREATE_OWNER = "apps/api/src/clients/create-owner.workflow.ts";
const REMINDER = "apps/api/src/agenda/vaccine-reminder.workflow.ts";
const CONSULTATION = "apps/api/src/agenda/record-consultation.workflow.ts";

const WORDS = {
  en: {
    newWorkflow: "New workflow",
    schedule: "Schedule",
    addAtEnd: "Add a node at the end of the workflow",
    waitSearch: "wait",
    apiKeys: "API keys",
    keyName: "My assistant",
    readOnly: "Read only",
    testMode: "Open the test mode",
    send: "Send the request",
    code: "Code",
  },
  fr: {
    newWorkflow: "Nouveau workflow",
    schedule: "Planifié",
    addAtEnd: "Ajouter un nœud à la fin du workflow",
    waitSearch: "attendre",
    apiKeys: "Clés d'API",
    keyName: "Mon assistant",
    readOnly: "Lecture seule",
    testMode: "Ouvrir le mode test",
    send: "Envoyer la requête",
    code: "Code",
  },
} as const;

async function visit(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(2500);
}

/** A picture of one element of the page, such as a window or a card. */
async function element(page: Page, selector: ReturnType<Page["locator"]>, file: string) {
  await selector.waitFor();
  await page.waitForTimeout(600);
  await still(page, file, (await selector.boundingBox())!);
}

async function scenes(page: Page, language: Language): Promise<void> {
  const words = WORDS[language];
  const file = (name: string) => join(OUT, language, `${name}.webp`);
  const dialog = page.getByRole("dialog").last();

  await visit(page, `${PROJECT}/editor`);
  await page.getByRole("button", { name: words.newWorkflow }).click();
  await element(page, dialog, file("first-project-new-workflow"));
  await dialog.getByText(words.schedule, { exact: true }).click();
  await element(page, dialog, file("start-on-a-schedule-new-workflow"));

  // A workflow that answers a request cannot wait: the event's one can.
  await visit(page, source(REMINDER));
  await page.getByText("remind", { exact: true }).first().click();
  await page.getByRole("button", { name: words.addAtEnd }).click({ force: true });
  await page.keyboard.type(words.waitSearch);
  await element(page, dialog, file("wait-for-an-event-add"));

  await visit(page, source(CONSULTATION));
  await page.getByText(words.code, { exact: true }).first().click();
  const step = page.locator(".cm-line").filter({ hasText: "transactional: true" }).first();
  // The editor only draws the lines near the view: scroll down until the step is drawn.
  const scroller = page.locator(".cm-scroller");
  await scroller.waitFor();
  while ((await step.count()) === 0) {
    await scroller.evaluate((view) => view.scrollBy(0, 300));
    await page.waitForTimeout(200);
  }
  await step.evaluate((line) => line.scrollIntoView({ block: "start" }));
  await page.waitForTimeout(800);
  const editor = (await page.locator(".cm-editor").boundingBox())!;
  await still(page, file("workflows-step-code"), {
    x: editor.x,
    y: editor.y,
    width: 760,
    height: 320,
  });

  await visit(page, `${PROJECT}/environments/dev/database`);
  await still(page, file("tables-database"), { x: 225, y: 46, width: 1055, height: 560 });
  await visit(page, `${PROJECT}/environments/dev/database?table=owners`);
  await still(page, file("import-data-table"), { x: 225, y: 150, width: 1055, height: 410 });

  await visit(page, `${WEB}/account`);
  const keys = page
    .locator("section")
    .filter({ has: page.getByText(words.apiKeys, { exact: true }) })
    .last();
  await keys.scrollIntoViewIfNeeded();
  await keys.getByRole("textbox").fill(words.keyName);
  await keys.getByRole("combobox").click();
  await page.getByRole("option", { name: words.readOnly }).click();
  await element(page, keys, file("connect-an-ai-assistant-key"));

  await visit(page, source(CREATE_OWNER));
  await page.getByText(words.testMode, { exact: true }).click();
  await page.waitForTimeout(3000);
  // An email is taken once: each run gives another, or the answer pictured would be a refusal.
  const owner = { name: "Nadia Perrin", email: `nadia.${Date.now() % 10_000}@example.com` };
  await page.getByRole("textbox", { name: /JSON/ }).fill(JSON.stringify(owner, null, 2));
  await page.getByRole("button", { name: words.send }).click();
  await page.waitForTimeout(3000);
  await still(page, file("first-project-test-mode"), { x: 896, y: 46, width: 384, height: 754 });
}

const browser = await chromium.launch();
for (const language of LANGUAGES) {
  mkdirSync(join(OUT, language), { recursive: true });
  const page = await signedIn(browser, language);
  await scenes(page, language);
  await page.context().close();
}
await browser.close();
report();
