// The routes an update no longer has (#2193): the applications that call them must follow.
import "./styles.css";
import { expect, it } from "vitest";
import { render } from "vitest-browser-react";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { GoneNamesStep } from "#src/components/extensions/updates/gone-names";
import { showLanguage } from "#src/i18n/i18n";

type Update = ExtensionPreview["updates"][number];

const route = { kind: "route", table: null, name: "GET /shop/orders" } as const;
const update = (gone: Update["gone"]): Update => ({
  key: "acme--orders",
  name: "Orders",
  from: "1.0.0",
  to: "2.0.0",
  repository: "acme/orders",
  gone,
  notes: [
    {
      version: "2.0.0",
      date: "2026-12-27",
      text: "- `GET /orders` is now `GET /purchases`.",
      names: gone.map(({ name }) => name),
    },
  ],
  silent: [],
});

const MOVED = /changez-le aussi dans les applications qui l'appellent/;
const RENAMED = /choisissez « Renommage de… »/;

it("are listed with what their callers get, and what to do of a path that changed", async () => {
  await showLanguage("fr");
  const screen = await render(<GoneNamesStep updates={[update([route])]} />);
  await expect
    .element(screen.getByRole("row", { name: /Route GET \/shop\/orders/ }))
    .toMatchTextContent(/Les applications qui l'appellent reçoivent une erreur 404/);
  await expect.element(screen.getByText(MOVED)).toBeVisible();
  // No migration is written for a route alone.
  expect(screen.getByText(RENAMED).elements()).toHaveLength(0);

  await screen.rerender(
    <GoneNamesStep updates={[update([{ kind: "table", table: null, name: "orders" }, route])]} />,
  );
  await expect.element(screen.getByText(RENAMED)).toBeVisible();
  await expect.element(screen.getByText(MOVED)).toBeVisible();
});
