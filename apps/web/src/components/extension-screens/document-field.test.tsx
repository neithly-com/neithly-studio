import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HttpResponse, http } from "msw";
import { describe, expect, it } from "vitest";
import { render, renderHook } from "vitest-browser-react";

import {
  DocumentField,
  useExtensionDocument,
  type Where,
} from "#src/components/extension-screens/document-field";
import { mockApi } from "#src/testing";

const worker = mockApi();

const where: Where = {
  projectId: "p",
  branch: "dev",
  extension: "hello",
  messages: {},
  screens: [],
  documents: [],
};

describe("writing a document of an extension twice before it is read back (#1713)", () => {
  it("keeps both changes, the second saying the draft the first left", async () => {
    const writes: { value: unknown; previous: string | null }[] = [];
    worker.use(
      http.get("*/repository/drafts/file", () =>
        HttpResponse.json({
          content: "{}",
          base: "h",
          baseSha: null,
          updatedAt: "t0",
        }),
      ),
      http.put("*/documents", async ({ request }) => {
        writes.push((await request.json()) as (typeof writes)[number]);
        return HttpResponse.json({ path: "p", updatedAt: `t${writes.length}` });
      }),
    );
    const client = new QueryClient();
    const hook = await renderHook(() => useExtensionDocument(where, "menu.json"), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      ),
    });
    await expect.poll(() => hook.result.current.document.data).toBeDefined();

    await Promise.all([hook.result.current.save("a", 1), hook.result.current.save("b", 2)]);

    expect(writes.map(({ value, previous }) => ({ value, previous }))).toEqual([
      { value: { a: 1 }, previous: "t0" },
      { value: { a: 1, b: 2 }, previous: "t1" },
    ]);
  });
});

describe("a field whose document cannot be read", () => {
  it("says it as every field says an error: a FieldError, under the same rule", async () => {
    worker.use(
      http.get("*/repository/drafts/file", () => HttpResponse.json({}, { status: 500 })),
      http.get("*/repository/file", () => HttpResponse.json({}, { status: 500 })),
    );
    const screen = await render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <DocumentField
          where={where}
          component={{
            type: "field",
            control: "toggle",
            label: "Strict",
            document: "menu.json",
            path: "strict",
          }}
        />
      </QueryClientProvider>,
    );
    const alert = screen.getByRole("alert");
    await expect.element(alert).toHaveTextContent("Cette valeur n'a pas pu être lue.");
    expect(alert.element().getAttribute("data-slot")).toBe("field-error");
  });
});
