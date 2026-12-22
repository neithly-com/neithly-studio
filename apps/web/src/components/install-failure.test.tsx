import { QueryClientProvider } from "@tanstack/react-query";
import { HttpResponse, http } from "msw";
import { expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { getReadSessionQueryKey } from "#src/api/generated/api";
import { InstallFailure } from "#src/components/install-failure";
import { createQueryClient } from "#src/query-client";
import { signedIn } from "#src/test-fixtures";
import { mockApi } from "#src/testing";

mockApi(http.get("*/projects/:projectId/repository/jobs", () => HttpResponse.json({ jobs: [] })));

// The API leaves out the install of a reader: the button would do nothing.
it.each([
  ["developer", 1],
  ["reader", 0],
] as const)("offers a failed install again to who may start it: %s", async (role, shown) => {
  const queryClient = createQueryClient();
  queryClient.setQueryData(getReadSessionQueryKey(), {
    ...signedIn,
    account: { ...signedIn.account, role },
  });
  const screen = await render(
    <QueryClientProvider client={queryClient}>
      <InstallFailure
        projectId="0198f0b2-0000-7000-8000-000000000001"
        branch="main"
        onRetry={() => {}}
      />
    </QueryClientProvider>,
  );
  await expect.element(screen.getByText("L'installation de la branche a échoué.")).toBeVisible();
  expect(screen.getByRole("button", { name: "Réessayer" }).elements()).toHaveLength(shown);
});
