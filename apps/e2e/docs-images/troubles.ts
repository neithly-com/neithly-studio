/**
 * Takes the screenshots of what goes wrong, and of the flowchart, in each language:
 * `node docs-images/troubles.ts`. It reads the clinic project of `clinic.ts`, which also needs a
 * failed run in Dev and a branch `task/owner-city` whose migration Dev refuses (a required column
 * added to a table with rows). Needs `ffmpeg`.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { chromium, type Page } from "@playwright/test";

import { OUT, report, signedIn, still } from "#docs-images/browser";
import { LANGUAGES, WEB, type Language } from "#docs-images/config";

const PROJECT = `${WEB}/projects/${process.env.DOCS_PROJECT ?? "les-trois-pattes"}`;
const REMINDER = "apps/api/src/agenda/vaccine-reminder.workflow.ts";
const FAILED = { en: "Failed", fr: "Échoué" } as const;

async function visit(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(2500);
}

async function scenes(page: Page, language: Language): Promise<void> {
  const file = (name: string) => join(OUT, language, `${name}.webp`);

  // The flowchart of a workflow with a condition and a wait.
  await visit(page, `${PROJECT}/editor?path=${encodeURIComponent(REMINDER)}`);
  await still(page, file("visual-editor-flowchart"), { x: 496, y: 46, width: 784, height: 738 });

  // The page of the latest failed run, where the guide reads why it failed and on what.
  await visit(page, `${PROJECT}/environments/dev/runs`);
  await page.getByRole("row").filter({ hasText: FAILED[language] }).first().click();
  await page.waitForTimeout(2000);
  const id = new URL(page.url()).searchParams.get("run");
  await visit(page, `${PROJECT}/environments/dev/runs/${id}`);
  await still(page, file("understand-a-failed-run-page"), {
    x: 232,
    y: 46,
    width: 1048,
    height: 740,
  });

  await visit(page, `${PROJECT}/environments/dev/migration?branch=task%2Fowner-city`);
  await page.getByText("city", { exact: true }).first().waitFor();
  await page.waitForTimeout(800);
  // Down to the buttons: the texts above them take more lines in some languages.
  const last = (await page.locator("main button").last().boundingBox())!;
  await still(page, file("environments-fix-the-migration"), {
    x: 232,
    y: 62,
    width: 1032,
    height: last.y + last.height + 16 - 62,
  });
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
