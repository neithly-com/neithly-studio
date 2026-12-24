import "../../styles.css";
import type { HttpRequest, OutlineNode } from "@repo/element-index";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import {
  type KnownApplication,
  PartValues,
  type ValuesContext,
} from "#src/components/organigram/part-values";

type Edit = Record<string, unknown>;

const AT = { from: 0, to: 1, line: 1, endLine: 1 };

const BILLING_ROUTES = [
  { method: "POST", path: "/invoices" },
  { method: "GET", path: "/invoices/:id" },
  { method: "DELETE", path: "/invoices/:id" },
];

const APPLICATIONS: KnownApplication[] = [
  { slug: "billing", name: "API facturation", framework: "NestJS", routes: BILLING_ROUTES },
  { slug: "stock", name: "API stock", framework: "FastAPI" },
];

/** A step that calls a service, its edits kept and applied to what the drawer reads. */
async function open(first: Partial<HttpRequest>) {
  const edits: Edit[] = [];
  function Drawer() {
    const [request, setRequest] = useState<HttpRequest>({ at: AT, ...first });
    const node = {
      kind: "step",
      at: AT,
      request,
    } as unknown as OutlineNode;
    const context = {
      namesAt: () => [{ name: "input", origin: "input", whole: true }],
      inputFields: ["invoice_id"],
      eventFields: () => [],
      tableColumns: () => [],
      applications: APPLICATIONS,
    } as unknown as ValuesContext;
    return (
      <PartValues
        node={node}
        part={{ at: 0 } as never}
        context={context}
        readOnly={false}
        disabled={false}
        onEdit={async (edit) => {
          edits.push(edit as Edit);
          const made = edit as {
            method?: string;
            url?: HttpRequest["url"];
            application?: HttpRequest["application"];
          };
          // What the writer leaves: an address replaces an application, and the other way round.
          setRequest((before) => {
            const { url: oldUrl, application: oldApplication, ...rest } = before;
            return {
              ...rest,
              ...(made.method === undefined ? {} : { method: made.method }),
              ...(made.application
                ? { application: made.application }
                : made.url
                  ? { url: { ...made.url, kind: "fixed" } as never }
                  : {
                      ...(oldUrl ? { url: oldUrl } : {}),
                      ...(oldApplication ? { application: oldApplication } : {}),
                    }),
            };
          });
          return undefined as never;
        }}
      />
    );
  }
  const screen = await render(<Drawer />);
  return { screen, edits };
}

const method = () => page.getByRole("combobox", { name: "Méthode" });

describe("an HTTP call in two modes", () => {
  it("opens a call written for an application in its mode, and changes nothing", async () => {
    const { edits } = await open({
      method: "POST",
      application: { slug: "billing", path: "/invoices" },
    });
    await expect
      .element(page.getByRole("combobox", { name: "Application" }))
      .toHaveValue("API facturation · NestJS");
    await expect
      .element(page.getByRole("combobox", { name: "Route" }))
      .toHaveValue("POST /invoices");
    // The route gives the method: no field says it twice.
    await expect.element(method()).not.toBeInTheDocument();
    expect(edits).toEqual([]);
  });

  it("chooses a route that exists, which writes its method and its path", async () => {
    const { edits } = await open({ application: { slug: "billing", path: "/" } });
    await page.getByRole("combobox", { name: "Route" }).click();
    await page.getByRole("option", { name: "DELETE /invoices/:id" }).click();
    await expect
      .poll(() => edits.at(-1))
      .toMatchObject({
        method: "DELETE",
        application: { slug: "billing", path: "/invoices/:id" },
      });
  });

  it("asks the value of the parameter of a route, and writes it in the path", async () => {
    const { edits } = await open({
      method: "GET",
      application: { slug: "billing", path: "/invoices/:id" },
    });
    const value = page.getByRole("textbox", { name: "Valeur de :id" });
    await expect.element(value).toHaveValue("");
    await value.fill("input.invoice_id");
    value.element().blur();
    await expect
      .poll(() => edits.at(-1))
      .toMatchObject({
        method: "GET",
        application: { slug: "billing", path: "/invoices/${input.invoice_id}" },
      });
    await expect
      .element(page.getByRole("textbox", { name: "Valeur de :id" }))
      .toHaveValue("input.invoice_id");
  });

  it("shows a route the list no longer holds as written, with no alert and its method", async () => {
    await open({
      method: "GET",
      application: { slug: "billing", path: "/invoices/legacy" },
    });
    await expect
      .element(page.getByRole("combobox", { name: "Route" }))
      .toHaveValue("GET /invoices/legacy");
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
    await expect.element(method()).not.toBeInTheDocument();
  });

  it("asks the method and the path of an application whose routes are not read", async () => {
    const { edits } = await open({
      method: "POST",
      application: { slug: "stock", path: "/stock" },
    });
    await expect.element(page.getByRole("combobox", { name: "Route" })).not.toBeInTheDocument();
    await expect.element(method()).toHaveValue("POST");
    await expect.element(page.getByRole("textbox", { name: "Chemin" })).toHaveValue("/stock");
    await method().click();
    await page.getByRole("option", { name: "PUT" }).click();
    await expect.poll(() => edits.at(-1)).toMatchObject({ method: "PUT" });
  });

  it("writes a path by hand when asked, in an application whose routes are read", async () => {
    await open({ method: "POST", application: { slug: "billing", path: "/invoices" } });
    await page.getByRole("combobox", { name: "Route" }).click();
    await page.getByRole("option", { name: "Écrire un autre chemin…" }).click();
    await expect.element(method()).toHaveValue("POST");
    await expect.element(page.getByRole("textbox", { name: "Chemin" })).toHaveValue("/invoices");
  });

  it("opens an address outside in its mode, with its method, and never checks it", async () => {
    const { edits } = await open({
      method: "GET",
      url: { kind: "fixed", fixed: "https://carrier.example/track" } as never,
    });
    await expect
      .element(page.getByRole("combobox", { name: "Application" }))
      .not.toBeInTheDocument();
    await expect.element(method()).toHaveValue("GET");
    await expect
      .element(page.getByRole("textbox", { name: "Adresse" }))
      .toHaveValue("https://carrier.example/track");
    await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
    expect(edits).toEqual([]);
  });

  it("switches to the application mode without writing anything until one is chosen", async () => {
    const { edits } = await open({
      method: "GET",
      url: { kind: "fixed", fixed: "https://carrier.example/track" } as never,
    });
    await page
      .getByRole("group", { name: "Où part l'appel" })
      .getByRole("button", { name: "Application du projet" })
      .click();
    await expect.element(page.getByRole("combobox", { name: "Application" })).toBeVisible();
    expect(edits).toEqual([]);
  });

  it("leaves a call written for an application with an address to give when its mode is left", async () => {
    const { edits } = await open({
      method: "POST",
      application: { slug: "billing", path: "/invoices" },
    });
    await page
      .getByRole("group", { name: "Où part l'appel" })
      .getByRole("button", { name: "Adresse externe" })
      .click();
    await expect.poll(() => edits.at(-1)).toMatchObject({ url: { fixed: "https://" } });
    await expect.element(page.getByRole("textbox", { name: "Adresse" })).toBeVisible();
  });
});
