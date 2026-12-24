import "../styles.css";
import type { SchemaField, SchemaShape } from "@repo/element-index";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page, userEvent } from "vitest/browser";

import { FieldTable } from "#src/components/field-table";

const shape = (name: string): SchemaShape =>
  ({
    fields: [
      {
        name,
        type: "text",
        code: "z.string()",
        at: { from: 0, to: 10, line: 1, endLine: 1 },
      } satisfies SchemaField,
    ],
    rules: [],
    // Not a field of the form: only the fields are read.
  }) as unknown as SchemaShape;

describe("the name of a field, refused by TypeScript", () => {
  it("stays typed, with the reason under it, when the code is read again", async () => {
    // The rename TypeScript could not do: the name typed is not lost with it (scenario 01, point 9).
    const onEdit = vi.fn(async () => "TypeScript could not rename field2.");
    const table = (name: string) => (
      <FieldTable shape={shape(name)} label="Input" onEdit={onEdit} disabled={false} />
    );
    const screen = await render(table("field2"));
    const name = page.getByRole("textbox", { name: "Nom du champ 1" });
    await name.fill("day");
    await userEvent.keyboard("{Enter}");
    await expect.element(page.getByText("TypeScript could not rename field2.")).toBeVisible();

    // The code is read again, with another name there (a rename that landed meanwhile).
    await screen.rerender(table("field3"));
    await expect.element(name).toHaveValue("day");
    await expect.element(page.getByText("TypeScript could not rename field2.")).toBeVisible();
  });
});

describe("fields added one after the other (G18)", () => {
  it("gives each its own name while the form still shows the code before the last one", async () => {
    // The shape is read again a moment after an addition resolves: a click in between used to
    // take the name the one before had, and was refused as a duplicate ("field3" twice).
    const names: string[] = [];
    const onAdd = vi.fn(async (name: string) => {
      names.push(name);
      return undefined;
    });
    await render(
      <FieldTable
        shape={{ fields: [], rules: [] } as unknown as SchemaShape}
        label="Input"
        onAdd={onAdd}
        disabled={false}
      />,
    );
    const add = page.getByRole("button", { name: "Ajouter un champ" });
    await add.click();
    await add.click();
    await add.click();
    expect(names).toEqual(["field", "field2", "field3"]);
  });
});
