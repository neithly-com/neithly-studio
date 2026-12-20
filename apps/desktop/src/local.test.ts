import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { LocalProjects, readAdminKey, setupSteps, type Runner, type Running } from "#src/local";

const KEY = "k".repeat(48);

/** A project folder: with its dependencies and a key, or fresh from git. */
function project(options: { ready?: boolean; infra?: boolean } = {}) {
  const folder = mkdtempSync(join(tmpdir(), "desktop-local-"));
  writeFileSync(
    join(folder, "package.json"),
    JSON.stringify({ scripts: options.infra ? { "infra:up": "docker compose up" } : {} }),
  );
  if (options.ready) {
    mkdirSync(join(folder, "node_modules"));
    mkdirSync(join(folder, "apps", "api"), { recursive: true });
    writeFileSync(join(folder, "apps", "api", ".env"), `PORT=3000\nADMIN_API_KEY=${KEY}\n`);
  }
  return folder;
}

/** A runner that records the commands and ends each one when the test says so. */
function fake() {
  const started: {
    args: string[];
    end: (code: number | null) => void;
    killed: boolean;
    say: (line: string) => void;
  }[] = [];
  const runner: Runner = (_command, args, _cwd, onLine) => {
    let end!: (code: number | null) => void;
    const exited = new Promise<number | null>((resolve) => (end = resolve));
    const entry = { args, end, killed: false, say: onLine };
    started.push(entry);
    const running: Running = {
      exited,
      kill: async () => {
        entry.killed = true;
        end(null);
      },
    };
    return running;
  };
  return { runner, started };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("readAdminKey", () => {
  it.each([
    ["ADMIN_API_KEY=abc", "abc"],
    ['A=1\nADMIN_API_KEY="abc"\nB=2', "abc"],
    ["  ADMIN_API_KEY = abc  \r\n", "abc"],
    ["ADMIN_API_KEY=", undefined],
    ["PORT=3000", undefined],
  ])("reads %j as %j", (text, key) => {
    expect(readAdminKey(text)).toBe(key);
  });
});

describe("setupSteps", () => {
  it("installs and bootstraps a fresh clone", () => {
    expect(setupSteps(project())).toEqual([["install"], ["bootstrap"]]);
  });

  it("only starts the infrastructure of a project that was set up", () => {
    expect(setupSteps(project({ ready: true, infra: true }))).toEqual([["infra:up"]]);
    expect(setupSteps(project({ ready: true }))).toEqual([]);
  });
});

describe("LocalProjects", () => {
  it("prepares a fresh clone, runs dev, and gives the key", async () => {
    const { runner, started } = fake();
    const seen: string[] = [];
    const locals = new LocalProjects(runner, (_id, status) => seen.push(status.state));
    const folder = project();
    const starting = locals.start("p1", folder);
    await settle();
    expect(started.map((entry) => entry.args)).toEqual([["install"]]);
    expect(locals.status("p1").state).toBe("preparing");
    started[0]!.end(0);
    await settle();
    // `pnpm bootstrap` writes the .env with the key.
    mkdirSync(join(folder, "node_modules"));
    mkdirSync(join(folder, "apps", "api"), { recursive: true });
    writeFileSync(join(folder, "apps", "api", ".env"), `ADMIN_API_KEY=${KEY}\n`);
    started[1]!.end(0);
    await starting;
    expect(started.map((entry) => entry.args)).toEqual([["install"], ["bootstrap"], ["dev"]]);
    expect(locals.status("p1")).toMatchObject({ state: "running", key: KEY, folder });
    expect(seen).toContain("preparing");
  });

  it("keeps the last lines of what the commands wrote", async () => {
    const { runner, started } = fake();
    const locals = new LocalProjects(runner, () => {});
    await locals.start("p1", project({ ready: true }));
    started[0]!.say("listening on 3000");
    expect(locals.status("p1").log.slice(-1)).toEqual(["listening on 3000"]);
  });

  it("says Docker when a step fails and mentions it", async () => {
    const { runner, started } = fake();
    const locals = new LocalProjects(runner, () => {});
    const starting = locals.start("p1", project({ ready: true, infra: true }));
    await settle();
    started[0]!.say("Cannot connect to the Docker daemon");
    started[0]!.end(1);
    await starting;
    expect(locals.status("p1")).toMatchObject({ state: "failed", problem: "docker" });
    expect(started).toHaveLength(1);
  });

  it("fails when bootstrap wrote no key, and when the folder is not a project", async () => {
    const { runner, started } = fake();
    const locals = new LocalProjects(runner, () => {});
    const noKey = locals.start("p1", project());
    await settle();
    started[0]!.end(0);
    await settle();
    started[1]!.end(0);
    await noKey;
    expect(locals.status("p1")).toMatchObject({ state: "failed", problem: "key" });

    await locals.start("p2", mkdtempSync(join(tmpdir(), "desktop-empty-")));
    expect(locals.status("p2")).toMatchObject({ state: "failed", problem: "folder" });
  });

  it("stops dev when asked, and says failed when it ends by itself with an error", async () => {
    const { runner, started } = fake();
    const locals = new LocalProjects(runner, () => {});
    await locals.start("p1", project({ ready: true }));
    await locals.stop("p1");
    expect(started[0]!.killed).toBe(true);
    expect(locals.status("p1").state).toBe("stopped");

    await locals.start("p1", project({ ready: true }));
    started[1]!.end(1);
    await settle();
    expect(locals.status("p1")).toMatchObject({ state: "failed", problem: "exit" });
  });

  it("does not start a project twice, and a stop while preparing starts nothing more", async () => {
    const { runner, started } = fake();
    const locals = new LocalProjects(runner, () => {});
    const folder = project();
    const starting = locals.start("p1", folder);
    await settle();
    await locals.start("p1", folder);
    expect(started).toHaveLength(1);
    await locals.stop("p1");
    await starting;
    expect(started).toHaveLength(1);
    expect(locals.status("p1").state).toBe("stopped");
  });

  it("stops every project at quit", async () => {
    const { runner, started } = fake();
    const locals = new LocalProjects(runner, () => {});
    await locals.start("p1", project({ ready: true }));
    await locals.start("p2", project({ ready: true }));
    await locals.stopAll();
    expect(started.map((entry) => entry.killed)).toEqual([true, true]);
  });
});
