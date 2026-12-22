import "../styles.css";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { FacetMenu } from "#src/components/facet-menu";
import { ListHead, SearchField } from "#src/components/list-head";
import { QueryBar } from "#src/components/query-bar";
import { Button } from "#src/components/ui/button";
import { Segmented } from "#src/components/ui/segmented";

describe("the head of a list page", () => {
  it("puts the title, the search and the action on one line, the filters under, the note at their end", async () => {
    const screen = await render(
      <div style={{ width: 1000 }}>
        <ListHead
          title="Projets"
          search={<SearchField label="Chercher" value="" onChange={() => {}} />}
          aside={<button type="button">Nouveau</button>}
          filters={<button type="button">Filtre</button>}
          note="3 projets"
        />
      </div>,
    );
    const top = (name: string | RegExp) =>
      screen.getByRole("button", { name }).element().getBoundingClientRect().top;
    const heading = screen.getByRole("heading", { name: "Projets" }).element();
    const search = screen.getByRole("searchbox", { name: "Chercher" }).element();
    const action = screen.getByRole("button", { name: "Nouveau" }).element();
    const same = (a: Element, b: Element) =>
      Math.abs(a.getBoundingClientRect().top - b.getBoundingClientRect().top) < 24;
    expect(same(heading, search)).toBe(true);
    expect(same(search, action)).toBe(true);
    expect(top("Filtre")).toBeGreaterThan(action.getBoundingClientRect().bottom - 1);
    await expect.element(screen.getByText("3 projets")).toBeVisible();
  });

  it("draws no filters line when it has neither filters nor note, and keeps the title", async () => {
    const screen = await render(<ListHead title="Flow" />);
    await expect.element(screen.getByRole("heading", { name: "Flow" })).toBeVisible();
    expect(screen.container.querySelector("div > div:nth-child(2)")).toBeNull();
  });

  it("draws the search, the views switch and the action as tall as each other", async () => {
    const screen = await render(
      <div style={{ width: 1000 }}>
        <ListHead
          title="Projets"
          search={<SearchField label="Chercher" value="" onChange={() => {}} />}
          aside={
            <>
              <Segmented
                label="Vue"
                value="cards"
                options={[
                  { value: "cards", label: "Cartes" },
                  { value: "list", label: "Liste" },
                ]}
                onChange={() => {}}
              />
              <Button>Nouveau</Button>
            </>
          }
        />
      </div>,
    );
    const height = (element: Element) => element.getBoundingClientRect().height;
    const search = height(screen.getByRole("searchbox", { name: "Chercher" }).element());
    const views = height(screen.getByRole("group", { name: "Vue" }).element());
    const action = height(screen.getByRole("button", { name: "Nouveau" }).element());
    expect(views).toBeCloseTo(search, 0);
    expect(action).toBeCloseTo(search, 0);
  });

  it("makes its controls 30 px, the title and the icon of the search on their middle line", async () => {
    const screen = await render(
      <div style={{ width: 1000 }}>
        <ListHead
          title="Runs"
          search={
            <QueryBar
              label="Chercher"
              placeholder="statut:échoué"
              language={{
                keys: [],
                values: () => [],
                parse: () => ({ query: {}, problems: [] }),
                parts: () => [],
              }}
              query={{}}
              onApply={() => {}}
            />
          }
          aside={<Button>Vues</Button>}
          filters={<FacetMenu label="Statut" values={[]} options={[]} onChange={() => {}} />}
        />
      </div>,
    );
    const box = (element: Element) => element.getBoundingClientRect();
    const middle = (element: Element) => box(element).top + box(element).height / 2;
    const field = screen.container.querySelector('[data-slot="query-field"]')!;
    const action = screen.getByRole("button", { name: "Vues" }).element();
    const chip = screen.getByRole("button", { name: "Statut tous" }).element().parentElement!;
    // 30 px at the 15 px of the root text size (2rem): the height of the action.
    expect(box(action).height).toBeCloseTo(box(field).height, 0);
    expect(box(chip).height).toBeCloseTo(box(field).height, 0);
    const axis = middle(field);
    for (const element of [
      screen.getByRole("heading", { name: "Runs" }).element(),
      field.querySelector("svg")!,
      action,
    ]) {
      expect(Math.abs(middle(element) - axis)).toBeLessThanOrEqual(0.5);
    }
  });
});
