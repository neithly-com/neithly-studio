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

  // The panel of the latest failed run: why it failed, its steps and its input.
  await visit(page, `${PROJECT}/environments/dev/runs`);
  await page.getByRole("row").filter({ hasText: FAILED[language] }).first().click();
  await page.waitForTimeout(2000);
  await still(page, file("understand-a-failed-run-panel"), {
    x: 911,
    y: 46,
    width: 369,
    height: 468,
  });

  await visit(page, `${PROJECT}/environments/dev/migration?branch=task%2Fowner-city`);
  await page.getByText("city", { exact: true }).first().waitFor();
  await page.waitForTimeout(800);
  await still(page, file("environments-fix-the-migration"), {
    x: 232,
    y: 62,
    width: 1032,
    height: 346,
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
