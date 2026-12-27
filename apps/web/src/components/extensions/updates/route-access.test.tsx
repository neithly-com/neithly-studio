import { expect, it } from "vitest";
import { renderHook } from "vitest-browser-react";

import { useRouteChoice } from "#src/components/extensions/updates/route-access";
import { emptyPreview } from "#src/test-preview";

const settled = {
  extension: "acme--auth",
  name: "Auth",
  route: "POST /auth/new-password",
  state: "closed" as const,
  from: "POST /auth/reset",
  own: null,
};

const planWith = (access: "user" | "public") => ({
  ...emptyPreview,
  routeSettings: [{ ...settled, access }],
});

it("keeps a choice only for the settings it was offered with", async () => {
  const { result, rerender, act } = await renderHook(
    (access: "user" | "public" = "user") => useRouteChoice(planWith(access)),
    { initialProps: "user" },
  );
  await act(() => result.current.choice.onOpen({ ...settled, access: "user" }, "before"));
  const chosen = { openRoutes: { "acme--auth": { "POST /auth/new-password": "before" } } };
  expect(result.current.sent).toEqual(chosen);

  await rerender("public");
  expect(result.current.sent).toEqual({});
  await rerender("user");
  expect(result.current.sent).toEqual(chosen);
});
