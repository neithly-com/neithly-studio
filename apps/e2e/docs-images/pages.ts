/**
 * Takes the screenshots of the main pages of the guide, in each language: `node docs-images/pages.ts`.
 * It reads the project of `clinic.ts`, in the state `troubles.ts` leaves (runs that failed, the
 * branch `task/owner-city`), and Basic Auth and FastAPI imported in the tool. What it types is
 * discarded. Needs `ffmpeg`.
 */
import { mkdirSync } from "node:fs";
import { join } from "node:path";

import { chromium, type Locator, type Page } from "@playwright/test";

import { OUT, report, signedIn, still, type Box } from "#docs-images/browser";
import { LANGUAGES, WEB, type Language } from "#docs-images/config";

const SLUG = process.env.DOCS_PROJECT ?? "les-trois-pattes";
const PROJECT = `${WEB}/projects/${SLUG}`;
const CONSULTATION = "apps/api/src/agenda/record-consultation.workflow.ts";
const REMINDER = "apps/api/src/agenda/vaccine-reminder.workflow.ts";
const source = (path: string, branch = "dev") =>
  `${PROJECT}/editor?path=${encodeURIComponent(path)}&branch=${encodeURIComponent(branch)}`;

const WORDS = {
  en: {
    addAfter: "Add a block after remind",
    settings: "Settings",
    chains: "Chains",
    invite: "Invite someone",
    merge: "Merge into another branch…",
    addModule: /Add to the applications of/,
  },
  fr: {
    addAfter: "Ajouter un bloc après remind",
    settings: "Réglages",
    chains: "Chaînes",
    invite: "Inviter quelqu'un",
    merge: "Fusionner dans une autre branche…",
    addModule: /Ajouter aux applications de/,
  },
} as const;

/** The part of the window right of the sidebar, under the top bar, down to `height`. */
const content = (height: number): Box => ({ x: 225, y: 46, width: 1055, height });

async function visit(page: Page, url: string): Promise<void> {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(3000);
}

async function element(page: Page, locator: Locator, file: string): Promise<void> {
  await locator.waitFor();
  await page.waitForTimeout(800);
  await still(page, file, (await locator.boundingBox())!);
}

/** The branch menu of the editor, under its selector. */
const openBranches = (page: Page) => page.mouse.click(352, 85);

async function discardDrafts(page: Page): Promise<void> {
  const { projects } = (await (await page.request.get(`${WEB}/api/projects`)).json()) as {
    projects: { id: string; slug: string; name: string }[];
  };
  const id = projects.find((project) => project.slug === SLUG)!.id;
  await page.request.delete(`${WEB}/api/projects/${id}/repository/drafts/branch?branch=dev`, {
    headers: { origin: WEB },
  });
  // The empty project `clinic.ts` makes would show in the lists of projects.
  for (const project of projects.filter((one) => one.name === "Docs")) {
    await page.request.delete(`${WEB}/api/projects/${project.id}`, { headers: { origin: WEB } });
  }
}

async function scenes(page: Page, language: Language): Promise<void> {
  const words = WORDS[language];
  const file = (name: string) => join(OUT, language, `${name}.webp`);
  const dialog = page.getByRole("dialog").last();
  await discardDrafts(page);

  await visit(page, `${WEB}/`);
  await still(page, file("projects-list"), content(360));
  await visit(page, PROJECT);
  await still(page, file("projects-overview"), content(322));

  await visit(page, source(CONSULTATION));
  await still(page, file("editor-overview"), { x: 0, y: 0, width: 1280, height: 800 });
  await openBranches(page);
  await page.waitForTimeout(1000);
  await still(page, file("branches-menu"), { x: 233, y: 108, width: 330, height: 319 });
  await page.keyboard.press("Escape");
  await page.getByText("record", { exact: true }).first().click();
  await page.waitForTimeout(1500);
  await still(page, file("visual-editor-drawer"), { x: 494, y: 86, width: 786, height: 714 });

  await visit(page, source(CONSULTATION));
  await page.getByRole("tab", { name: words.settings, exact: true }).click();
  await page.waitForTimeout(1500);
  await still(page, file("access-setting"), { x: 565, y: 166, width: 645, height: 290 });

  await visit(page, source(REMINDER));
  await page.getByText("remind", { exact: true }).first().click();
  await page.getByRole("button", { name: words.addAfter }).click({ force: true });
  await element(page, dialog, file("workflows-add-node"));

  await visit(page, source(CONSULTATION));
  // The switch of the three views has no word of its own in the two languages: its place.
  await page.mouse.click(1241, 65);
  await page.locator(".cm-scroller").waitFor();
  const line = page.locator(".cm-line").filter({ hasText: "async find(" }).first();
  for (let turn = 0; turn < 30 && (await line.count()) === 0; turn += 1) {
    await page.locator(".cm-scroller").evaluate((view) => view.scrollBy(0, 250));
    await page.waitForTimeout(200);
  }
  await line.click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("this.db.", { delay: 150 });
  await page.waitForTimeout(3000);
  await still(page, file("code-view-completion"), { x: 494, y: 420, width: 786, height: 352 });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(3000);
  await discardDrafts(page);

  await visit(page, source(CONSULTATION, "task/owner-city"));
  await openBranches(page);
  await page.getByText(words.merge, { exact: true }).click();
  await page.waitForTimeout(6000);
  await element(page, dialog, file("commit-merge"));

  await visit(page, `${PROJECT}/environments/dev/runs`);
  await still(page, file("runs-list"), content(460));
  await visit(page, `${PROJECT}/environments/dev/monitoring`);
  await still(page, file("runs-monitoring"), content(668));
  await visit(page, `${PROJECT}/environments/dev/events`);
  await still(page, file("events-list"), content(190));
  await visit(page, `${PROJECT}/environments/dev/flux`);
  await page.getByText(words.chains, { exact: true }).click();
  await page.getByRole("searchbox").first().fill("vaccin");
  await page.waitForTimeout(2000);
  await still(page, file("events-flow"), content(360));

  await visit(page, source("packages/db/src/tables/owners.table.ts"));
  await still(page, file("tables-form"), { x: 502, y: 92, width: 770, height: 575 });

  await visit(page, `${WEB}/extensions`);
  await still(page, file("extensions-installed"), content(430));
  // A module is added to the open project: the one visited last.
  await visit(page, PROJECT);
  await page.getByRole("link", { name: "Extensions", exact: true }).click();
  await page.getByText("Basic Auth").first().click();
  await page.getByRole("button", { name: words.addModule }).click();
  await page.waitForTimeout(5000);
  await element(page, dialog, file("extensions-add-module"));

  await visit(page, `${WEB}/people`);
  await page.getByRole("button", { name: words.invite }).click();
  await element(page, dialog, file("accounts-invite"));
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
