import "../styles.css";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { getListProjectsQueryKey, getReadSessionQueryKey } from "#src/api/generated/api";
import type { Projects } from "#src/api/generated/api.schemas";
import { useRecordOpened } from "#src/components/last-opened";
import { project, PROJECT, signedIn } from "#src/test-fixtures";
import { mockApi } from "#src/testing";

const said: string[] = [];
mockApi(
  http.post("*/projects/:projectId/opened", ({ params }) => {
    said.push(params.projectId as string);
    return new HttpResponse(null, { status: 204 });
  }),
);

function Opened({ id = PROJECT }: { id?: string }) {
  useRecordOpened(id);
  return null;
}

describe("the opening of a project", () => {
  it("is shown in the list at once, by the viewer, before it is read again", async () => {
    const client = new QueryClient();
    client.setQueryData(getReadSessionQueryKey(), signedIn);
    client.setQueryData<Projects>(getListProjectsQueryKey(), { projects: [project] });
    await render(
      <QueryClientProvider client={client}>
        <Opened />
      </QueryClientProvider>,
    );

    await expect
      .poll(() => client.getQueryData<Projects>(getListProjectsQueryKey())!.projects[0]!.lastOpened)
      .toEqual({
        at: expect.any(String),
        by: { id: signedIn.account.id, name: signedIn.account.name },
      });
  });

  it("is not said again within a minute", async () => {
    said.length = 0;
    const client = new QueryClient();
    const shown = (ids: string[]) => (
      <QueryClientProvider client={client}>
        {ids.map((id, index) => (
          <Opened key={index} id={id} />
        ))}
      </QueryClientProvider>
    );
    const screen = await render(shown([PROJECT]));
    await expect.poll(() => said).toEqual([PROJECT]);
    // The same project again, then another: once the other is heard, the first would have been.
    await screen.rerender(shown([PROJECT, PROJECT, "other"]));
    await expect.poll(() => said).toEqual([PROJECT, "other"]);
  });
});
