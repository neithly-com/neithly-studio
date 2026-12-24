import { QueryClientProvider } from "@tanstack/react-query";
import { HttpResponse, http } from "msw";
import { expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { getReadSessionQueryKey } from "#src/api/generated/api";
import { PackagePage } from "#src/components/packages/package-page";
import { PackagesPanel } from "#src/components/packages/packages-panel";
import { createQueryClient } from "#src/query-client";
import { signedIn } from "#src/test-fixtures";
import { mockApi } from "#src/testing";

const PROJECT = "0198f0b2-0000-7000-8000-000000000001";
const sent: unknown[] = [];

const details = {
  name: "necord",
  version: "7.1.2",
  description: "A Discord library",
  license: "MIT",
  deprecated: null,
  publishedAt: "2026-12-01T10:00:00.000Z",
  installScripts: { postinstall: "node setup.js" },
  types: "included",
  dependencies: { discord: "^1.0.0" },
  peerDependencies: {},
  repository: "https://github.com/necord/necord",
  homepage: "javascript:alert(1)",
  maintainers: 2,
  readme: "# Necord\n\n![logo](https://example.com/logo.png)\n\nUse it.",
  versions: [{ version: "7.1.2", publishedAt: "2026-12-01T10:00:00.000Z" }],
  flags: ["copyleft"],
  weeklyDownloads: 1200,
};

mockApi(
  http.get(`*/projects/${PROJECT}/repository/files`, () =>
    HttpResponse.json({
      branch: "main",
      paths: ["package.json", "apps/bot/package.json"],
      truncated: false,
    }),
  ),
  http.get(`*/projects/${PROJECT}/repository/file`, ({ request }) => {
    const path = new URL(request.url).searchParams.get("path");
    const content =
      path === "apps/bot/package.json"
        ? JSON.stringify({ dependencies: { necord: "^7.0.0" } })
        : JSON.stringify({ devDependencies: { prettier: "3.8.0" } });
    return HttpResponse.json({
      branch: "main",
      path,
      sha: "a",
      size: content.length,
      commit: "c",
      encoding: "utf8",
      content,
    });
  }),
  http.get(`*/projects/${PROJECT}/packages/details`, () => HttpResponse.json(details)),
  http.get(`*/projects/${PROJECT}/repository/jobs`, () => HttpResponse.json({ jobs: [] })),
  http.post(`*/projects/${PROJECT}/packages`, async ({ request }) => {
    sent.push(await request.json());
    return HttpResponse.json({}, { status: 202 });
  }),
);

function withClient(children: React.ReactNode) {
  const queryClient = createQueryClient();
  queryClient.setQueryData(getReadSessionQueryKey(), signedIn);
  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

it("lists the packages of each manifest and opens one", async () => {
  const chosen: unknown[] = [];
  const screen = await render(
    withClient(
      <PackagesPanel
        projectId={PROJECT}
        branch="main"
        chosen={undefined}
        onChoose={(choice) => chosen.push(choice)}
      />,
    ),
  );
  await expect.element(screen.getByText("necord")).toBeVisible();
  await expect.element(screen.getByText("prettier")).toBeVisible();
  await screen.getByRole("button", { name: /necord/ }).click();
  expect(chosen).toEqual([{ name: "necord" }]);
});

it("shows the page of a package, with its scripts and flags, and removes it in one request", async () => {
  sent.length = 0;
  const screen = await render(
    withClient(
      <PackagePage
        projectId={PROJECT}
        branch="main"
        choice={{ name: "necord" }}
        installed={[
          { target: ".", dependencies: [] },
          {
            target: "apps/bot",
            dependencies: [{ name: "necord", range: "^7.0.0", dev: false }],
          },
        ]}
        blocked={undefined}
        onClose={() => {}}
      />,
    ),
  );
  await expect.element(screen.getByRole("heading", { name: /necord/ })).toBeVisible();
  // The image of the readme stays text and an unsafe link is not drawn.
  expect(document.querySelector("img")).toBeNull();
  expect(document.querySelector("a[href^='javascript']")).toBeNull();
  await screen.getByRole("tab", { name: "Sécurité" }).click();
  await expect.element(screen.getByText(/lance un script à l'installation/)).toBeVisible();
  await expect.element(screen.getByText(/code qui l'utilise/)).toBeVisible();
  await screen.getByRole("button", { name: "Retirer" }).click();
  await expect
    .poll(() => sent)
    .toEqual([{ branch: "main", action: "remove", name: "necord", target: "apps/bot" }]);
});

it("offers nothing to change for a role that only reads", async () => {
  const screen = await render(
    withClient(
      <PackagePage
        projectId={PROJECT}
        branch="main"
        choice={{ name: "necord" }}
        installed={[]}
        blocked="Votre rôle ne fait que lire : il ne peut pas modifier les paquets."
        onClose={() => {}}
      />,
    ),
  );
  await expect.element(screen.getByText(/ne fait que lire/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Retirer" }).elements()).toHaveLength(0);
});
