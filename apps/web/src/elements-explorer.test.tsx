import "./styles.css";
import { readFile } from "@repo/element-index";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { userEvent } from "vitest/browser";

import {
  getListProjectsMockHandler,
  getReadElementIndexMockHandler,
} from "#src/api/generated/api.msw";
import { ElementsExplorer } from "#src/components/elements-explorer";
import { showLanguage } from "#src/i18n/i18n";
import { getPreferences, resetPreferences } from "#src/lib/preferences";
import { project } from "#src/test-fixtures";
import { mockApi } from "#src/testing";

// The versions a workflow keeps (#1321): one row for the latest, the older ones folded under it.

const source = (
  slug: string,
  name: string,
  version: number,
) => `import { Workflow } from "#src/workflows/workflow.decorator";

@Workflow({
  slug: "${slug}",
  name: "${name}",
  version: ${version},
  trigger: { type: "manual" },
})
export class W${version} {
  async run() {
    return { ok: true };
  }
}
`;
const file = (path: string, slug: string, name: string, version: number) =>
  readFile(path, source(slug, name, version)).elements;
const dir = "apps/api/src/booking/";
const elements = [
  ...file(`${dir}book.workflow.ts`, "book", "Book appointment", 1),
  ...file(`${dir}confirm.v1.workflow.ts`, "confirm", "Confirm booking", 1),
  ...file(`${dir}confirm.v2.workflow.ts`, "confirm", "Confirm booking", 2),
  ...file(`${dir}confirm.workflow.ts`, "confirm", "Confirm booking", 3),
];
const ofExtension = (path: string) =>
  readFile(
    `packages/acme--stripe/${path}`,
    `import { workflow } from "@neithly-com/sdk";
export default workflow({ en: "Thank", fr: "Remercier" }, { every: "hour" }, () => 1);
`,
  ).elements;

const indexOf = (found: readonly unknown[]) =>
  getReadElementIndexMockHandler({
    branch: "dev",
    head: "a".repeat(40),
    elements: found as never,
    problems: [],
    oldVersionColumns: [],
    permissionUses: [],
    truncated: false,
  });
const worker = mockApi(getListProjectsMockHandler({ projects: [project] }), indexOf(elements));

const explorer = (selected?: string, onOpen: (path: string) => void = () => {}) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ElementsExplorer projectId={project.id} branch="dev" selected={selected} onOpen={onOpen} />
    </QueryClientProvider>,
  );

describe("the versions in the list of elements", () => {
  it("shows one row for a workflow kept in several versions, the latest, numbered", async () => {
    const screen = await explorer();
    await expect.element(screen.getByText("v3 · actuelle")).toBeVisible();
    expect(screen.getByRole("button", { name: /Confirm booking/ }).elements()).toHaveLength(2);
    await expect
      .element(screen.getByRole("heading", { name: /Workflows/ }))
      .toMatchTextContent(/· 2/);
    expect(screen.getByText("v2").elements()).toHaveLength(0);
  });

  it("draws the version as a Tag: the height of every tag, the current one in the primary tone", async () => {
    const screen = await explorer();
    await expect.element(screen.getByText("v3 · actuelle")).toBeVisible();
    const tag = screen.getByText("v3 · actuelle").element().parentElement!;
    // A 15 px root: a 1.25 rem line and a 1 px border on each side, 20.75 px.
    expect(Math.round(tag.getBoundingClientRect().height * 10)).toBeGreaterThan(200);
    expect(Math.round(tag.getBoundingClientRect().height * 10)).toBeLessThan(215);
    expect(tag.className).toContain("text-primary");
  });

  it("unfolds the older versions under it, and opens the one clicked", async () => {
    const opened: string[] = [];
    const screen = await explorer(undefined, (path) => opened.push(path));
    await userEvent.click(
      screen.getByRole("button", { name: "Afficher les anciennes versions de Confirm booking" }),
    );
    await expect.element(screen.getByText("v2", { exact: true })).toBeVisible();
    await expect.element(screen.getByText("v1", { exact: true })).toBeVisible();
    await userEvent.click(screen.getByText("v2", { exact: true }));
    expect(opened).toEqual([`${dir}confirm.v2.workflow.ts`]);
  });

  it("keeps an older version in view while its file is the one open", async () => {
    const screen = await explorer(`${dir}confirm.v1.workflow.ts`);
    await expect.element(screen.getByText("v1", { exact: true })).toBeVisible();
  });
});

describe("folding a group of the list of elements", () => {
  beforeEach(() => resetPreferences(["elementsFolded"]));

  it("folds and unfolds a group by its title, the chevron at the right edge", async () => {
    const screen = await explorer();
    const title = screen.getByRole("button", { name: /Workflows/ });
    await expect.element(title).toHaveAttribute("aria-expanded", "true");
    await expect.element(screen.getByText("Book appointment")).toBeVisible();
    await userEvent.click(title);
    await expect.element(title).toHaveAttribute("aria-expanded", "false");
    await expect.element(screen.getByText("Book appointment")).not.toBeVisible();
    // The count stays in the title of a folded group; the chevron is the last thing in its row.
    await expect.element(title).toMatchTextContent(/Workflows\s*· 2/);
    const row = title.element() as HTMLElement;
    const chevron = row.querySelector("svg:last-of-type")!.getBoundingClientRect();
    expect(Math.round(row.getBoundingClientRect().right - chevron.right)).toBeLessThanOrEqual(8);
    await userEvent.click(title);
    await expect.element(screen.getByText("Book appointment")).toBeVisible();
  });

  it("keeps a folded group folded from one visit to the next, by project", async () => {
    const first = await explorer();
    await userEvent.click(first.getByRole("button", { name: /Workflows/ }));
    expect(getPreferences().elementsFolded[project.id]).toEqual(["workflow"]);
    await first.unmount();
    const again = await explorer();
    await expect
      .element(again.getByRole("button", { name: /Workflows/ }))
      .toHaveAttribute("aria-expanded", "false");
  });

  // The group of the open file used to stay open whatever was clicked: the title looked dead (24 Dec).
  it("folds the group of the open file when its title is pressed, by mouse and by keyboard", async () => {
    const screen = await explorer(`${dir}book.workflow.ts`);
    const title = screen.getByRole("button", { name: /Workflows/ });
    await userEvent.click(title);
    await expect.element(title).toHaveAttribute("aria-expanded", "false");
    await expect.element(screen.getByText("Book appointment")).not.toBeVisible();
    // The whole row answers: the chevron at its edge as well as its text.
    const chevron = (title.element() as HTMLElement).querySelector("svg:last-of-type")!;
    await userEvent.click(chevron);
    await expect.element(title).toHaveAttribute("aria-expanded", "true");
    (title.element() as HTMLElement).focus();
    await userEvent.keyboard("{Enter}");
    await expect.element(title).toHaveAttribute("aria-expanded", "false");
    await userEvent.keyboard(" ");
    await expect.element(title).toHaveAttribute("aria-expanded", "true");
  });

  it("opens the group of a file that is opened, so the viewer sees where they are", async () => {
    const first = await explorer();
    await userEvent.click(first.getByRole("button", { name: /Workflows/ }));
    await first.unmount();
    const screen = await explorer(`${dir}book.workflow.ts`);
    await expect
      .element(screen.getByRole("button", { name: /Workflows/ }))
      .toHaveAttribute("aria-expanded", "true");
    await expect.element(screen.getByText("Book appointment")).toBeVisible();
  });
});

it("lists the workflows of an extension with those of the project, without its old code (#2195)", async () => {
  const path = "src/thank-customer.workflow.ts";
  worker.use(
    indexOf([...elements, ...ofExtension(path), ...ofExtension(`kept/thank-customer.v1/${path}`)]),
  );
  await showLanguage("fr");
  const opened: string[] = [];
  const screen = await explorer(undefined, (each) => opened.push(each));
  await expect
    .element(screen.getByRole("heading", { name: /Workflows/ }))
    .toMatchTextContent(/· 3/);
  await screen.getByRole("button", { name: /Remercier/ }).click();
  expect(opened).toEqual([`packages/acme--stripe/${path}`]);
});
