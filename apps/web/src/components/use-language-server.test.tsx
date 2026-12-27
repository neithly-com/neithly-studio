import { QueryClientProvider } from "@tanstack/react-query";
import { HttpResponse, http } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { useReconnectWhenInstalled } from "#src/components/use-language-server";
import type { LanguageServerStatus } from "#src/lib/editor/language-server";
import { createQueryClient } from "#src/query-client";
import { mockApi } from "#src/testing";

const worker = mockApi();

// The hook waits (1.5 s, 3 s) before it connects again: the tests let those pauses run out on a
// clock they advance, and wait for no real second. The clock still moves by itself, so the
// requests and the renders that the pauses wait for are not held.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"], shouldAdvanceTime: true });
});
afterEach(() => {
  vi.useRealTimers();
});

/** Past every pause of the hook, once the reads that were asked have been answered. */
async function afterThePauses(client?: ReturnType<typeof createQueryClient>) {
  if (client) await expect.poll(() => client.isFetching()).toBe(0);
  await vi.advanceTimersByTimeAsync(4_000);
}

const job = (install: "passed" | "failed") => ({
  id: "0198f0b2-0000-7000-8000-0000000000d2",
  kind: "checks",
  branch: "main",
  commit: null,
  status: install,
  createdAt: "2026-12-22T06:00:00Z",
  startedAt: "2026-12-22T06:00:00Z",
  endedAt: "2026-12-22T06:01:00Z",
  steps: [
    {
      name: "install",
      status: install,
      startedAt: "2026-12-22T06:00:00Z",
      endedAt: "2026-12-22T06:01:00Z",
      exitCode: 0,
      output: "",
    },
  ],
});

function Probe({
  status,
  reconnect,
  head,
}: {
  status: LanguageServerStatus;
  reconnect: () => void;
  head?: string;
}) {
  useReconnectWhenInstalled(
    "0198f0b2-0000-7000-8000-000000000001",
    "main",
    [{ status, reconnect }],
    head,
  );
  return null;
}

const probe = (status: LanguageServerStatus, reconnect: () => void) => (
  <QueryClientProvider client={createQueryClient()}>
    <Probe status={status} reconnect={reconnect} />
  </QueryClientProvider>
);

// A language server that answered « not installed » before the checks stayed so after them: no
// expression of the drawer was completed until « Reconnecter » was pressed (R3, live).
describe("the language server and the checks that install the branch", () => {
  it("connects again a server that found the branch not installed, once its checks installed it", async () => {
    worker.use(
      http.get("*/projects/:projectId/repository/jobs", () =>
        HttpResponse.json({ jobs: [job("passed")] }),
      ),
    );
    const reconnect = vi.fn();
    await render(probe("not-installed", reconnect));
    await expect.poll(() => reconnect.mock.calls.length).toBeGreaterThan(0);
  });

  it("leaves alone a server that is ready, and a branch whose install failed", async () => {
    worker.use(
      http.get("*/projects/:projectId/repository/jobs", () =>
        HttpResponse.json({ jobs: [job("failed")] }),
      ),
    );
    const reconnect = vi.fn();
    await render(probe("not-installed", reconnect));
    await afterThePauses();
    expect(reconnect).not.toHaveBeenCalled();

    worker.use(
      http.get("*/projects/:projectId/repository/jobs", () =>
        HttpResponse.json({ jobs: [job("passed")] }),
      ),
    );
    const other = vi.fn();
    await render(probe("ready", other));
    await afterThePauses();
    expect(other).not.toHaveBeenCalled();
  });

  // A table that adds the database commits `packages/db` after TypeScript started: the install of
  // that commit brings `drizzle-orm`, which the server running does not see (live, 2026-12-22).
  it("connects again a ready server when a later commit's install passes, not for the ones before", async () => {
    let jobs = [job("passed")];
    worker.use(
      http.get("*/projects/:projectId/repository/jobs", () => HttpResponse.json({ jobs })),
    );
    const reconnect = vi.fn();
    const client = createQueryClient();
    const { rerender } = await render(
      <QueryClientProvider client={client}>
        <Probe status="ready" reconnect={reconnect} />
      </QueryClientProvider>,
    );
    await afterThePauses(client);
    expect(reconnect).not.toHaveBeenCalled();

    jobs = [job("passed"), { ...job("passed"), id: "0198f0b2-0000-7000-8000-0000000000d3" }];
    await client.invalidateQueries();
    await rerender(
      <QueryClientProvider client={client}>
        <Probe status="ready" reconnect={reconnect} />
      </QueryClientProvider>,
    );
    await expect.poll(() => reconnect.mock.calls.length).toBe(1);
  });

  // H1: a push from outside moves the head with no install after it, and the errors of modules the
  // server could not resolve stayed until the page was opened again.
  describe("a head of the branch that moves", () => {
    const at = (
      client: ReturnType<typeof createQueryClient>,
      head: string,
      reconnect: () => void,
    ) => (
      <QueryClientProvider client={client}>
        <Probe status="ready" reconnect={reconnect} head={head} />
      </QueryClientProvider>
    );

    it("connects again a ready server when no job follows, not at the first read", async () => {
      worker.use(
        http.get("*/projects/:projectId/repository/jobs", () => HttpResponse.json({ jobs: [] })),
      );
      const reconnect = vi.fn();
      const client = createQueryClient();
      const { rerender } = await render(at(client, "a".repeat(40), reconnect));
      await afterThePauses(client);
      expect(reconnect).not.toHaveBeenCalled();

      await rerender(at(client, "b".repeat(40), reconnect));
      await vi.advanceTimersByTimeAsync(3_000);
      await expect.poll(() => reconnect.mock.calls.length).toBe(1);
    });

    it("waits for the job of a commit of this page, whose install connects it again", async () => {
      const running = { ...job("passed"), status: "running" };
      worker.use(
        http.get("*/projects/:projectId/repository/jobs", () =>
          HttpResponse.json({ jobs: [running] }),
        ),
      );
      const reconnect = vi.fn();
      const client = createQueryClient();
      const { rerender } = await render(at(client, "a".repeat(40), reconnect));
      await rerender(at(client, "b".repeat(40), reconnect));
      await afterThePauses(client);
      expect(reconnect).not.toHaveBeenCalled();
    });
  });

  // The editor starts the install of a branch that has none (C14): the server answers
  // « installing », and goes when its job ends, whatever the way it ends.
  describe("the install the editor starts", () => {
    const installJob = (status: "running" | "passed" | "failed") => ({
      ...job("passed"),
      kind: "install",
      status,
      endedAt: status === "running" ? null : "2026-12-22T06:01:00Z",
    });
    const jobsOf = (install: unknown[]) =>
      http.get("*/projects/:projectId/repository/jobs", ({ request }) =>
        HttpResponse.json({
          jobs: new URL(request.url).searchParams.get("kind") === "install" ? install : [],
        }),
      );

    it("waits while the install runs, then connects again when it passed or failed", async () => {
      let jobs: unknown[] = [installJob("running")];
      worker.use(
        http.get("*/projects/:projectId/repository/jobs", ({ request }) =>
          HttpResponse.json({
            jobs: new URL(request.url).searchParams.get("kind") === "install" ? jobs : [],
          }),
        ),
      );
      const reconnect = vi.fn();
      await render(probe("installing", reconnect));
      // Past the pause it takes once the jobs are quiet, and the two seconds between two reads.
      await afterThePauses();
      expect(reconnect).not.toHaveBeenCalled();

      jobs = [installJob("failed")];
      await vi.advanceTimersByTimeAsync(6_000);
      await expect.poll(() => reconnect.mock.calls.length).toBeGreaterThan(0);
    });

    it("connects again a server told « installing » when no job of the branch runs", async () => {
      worker.use(jobsOf([installJob("passed")]));
      const reconnect = vi.fn();
      await render(probe("installing", reconnect));
      await vi.advanceTimersByTimeAsync(2_000);
      await expect.poll(() => reconnect.mock.calls.length).toBeGreaterThan(0);
    });

    it("does not connect again a server that is ready, nor one that failed to install", async () => {
      worker.use(jobsOf([installJob("failed")]));
      const reconnect = vi.fn();
      for (const status of ["ready", "install-failed"] as const) {
        await render(probe(status, reconnect));
      }
      await afterThePauses();
      expect(reconnect).not.toHaveBeenCalled();
    });
  });
});
