import { Readable } from "node:stream";

import { describe, expect, it } from "vitest";

import type { ContainerInfo, Docker, ImageConfig } from "#src/docker";
import { configOf, type Parts, recreation, type Status, toolContainer, update } from "#src/update";

const OLD_IMAGE: ImageConfig = {
  Env: ["PATH=/bin", "TOOL_VERSION=v1"],
  Labels: { "org.opencontainers.image.version": "v1" },
  Cmd: ["node", "/app/supervisor/src/main.ts"],
};

function info(): ContainerInfo {
  return {
    Image: "sha256:old",
    Config: {
      Image: "ghcr.io/neithly-com/nocode-platform:latest",
      Env: ["PATH=/bin", "TOOL_VERSION=v1", "SITE_ADDRESS=tool.example.com"],
      Labels: { "org.opencontainers.image.version": "v1", team: "ops" },
      Cmd: ["node", "/app/supervisor/src/main.ts"],
      Hostname: "abc123",
    },
    HostConfig: {
      Binds: ["neithly-studio-data:/data"],
      PortBindings: { "80/tcp": [{ HostPort: "80" }] },
    },
    NetworkSettings: {
      Networks: { bridge: { Aliases: null }, tool: { Aliases: ["neithly-studio"] } },
    },
    State: { Running: true, Health: { Status: "healthy" } },
  };
}

/** A Docker in memory: the calls it gets, in order, and what it answers. */
function fake(options: {
  pulled?: string;
  health?: string[];
  failOn?: string;
  archive?: () => Promise<Readable>;
}) {
  const calls: string[] = [];
  const health = [...(options.health ?? ["healthy"])];
  const step = (name: string) => {
    calls.push(name);
    if (options.failOn === name) {
      throw new Error(`${name} refused`);
    }
  };
  const docker: Docker = {
    inspect: async (container) => {
      step(`inspect ${container}`);
      // The first answers are about the old tool: the health that is scripted is the new one's.
      const status = calls.includes("create neithly-studio")
        ? (health.shift() ?? "healthy")
        : "healthy";
      return { ...info(), State: { Running: true, Health: { Status: status } } };
    },
    image: async (reference) => {
      step(`image ${reference}`);
      const id = reference === "sha256:old" ? "sha256:old" : (options.pulled ?? "sha256:new");
      return { id, config: OLD_IMAGE };
    },
    pull: async (reference) => step(`pull ${reference}`),
    stop: async (container) => step(`stop ${container}`),
    start: async (container) => step(`start ${container}`),
    rename: async (container, name) => step(`rename ${container} ${name}`),
    create: async (name, body) => {
      step(`create ${name}`);
      created.push(body);
    },
    remove: async (container) => step(`remove ${container}`),
    archive: async (container, path) => {
      step(`archive ${container} ${path}`);
      return options.archive ? options.archive() : Readable.from(["tar"]);
    },
  };
  const created: unknown[] = [];
  return { docker, calls, created };
}

function parts(docker: Docker, extra: Partial<Parts> = {}): Parts {
  let time = 0;
  return {
    docker,
    settings: {
      container: "neithly-studio",
      data: "/data",
      healthyWithinMs: 60_000,
      pollMs: 1000,
      stopSeconds: 60,
    },
    backup: async () => "2026-12-20T11-30-00Z.tar",
    sleep: async (ms) => {
      time += ms;
    },
    now: () => time,
    log: () => {},
    ...extra,
  };
}

const run = (given: Parts) => {
  const steps: Partial<Status>[] = [];
  return update(given, (step) => steps.push(step)).then((result) => ({ result, steps }));
};

describe("the configuration of the new container", () => {
  it("keeps what the user gave and leaves what the old image gave, which the new image gives again", () => {
    const body = recreation(info(), OLD_IMAGE) as Record<string, unknown>;

    expect(body.Image).toBe("ghcr.io/neithly-com/nocode-platform:latest");
    expect(body.Env).toEqual(["SITE_ADDRESS=tool.example.com"]);
    expect(body.Labels).toEqual({ team: "ops" });
    expect(body).not.toHaveProperty("Cmd");
    expect(body.Hostname).toBe("abc123");
    expect(body.HostConfig).toEqual(info().HostConfig);
    expect(body.NetworkingConfig).toEqual({
      EndpointsConfig: { bridge: { Aliases: [] }, tool: { Aliases: ["neithly-studio"] } },
    });
    expect(configOf(info(), OLD_IMAGE)).not.toHaveProperty("NetworkingConfig");
  });
});

describe("the update of the tool", () => {
  it("stops nothing when the image is the one that runs", async () => {
    const { docker, calls } = fake({ pulled: "sha256:old" });

    const { result } = await run(parts(docker));

    expect(result).toEqual({ outcome: "up_to_date" });
    expect(calls.some((call) => call.startsWith("stop"))).toBe(false);
  });

  it("backs the volume up while the tool is stopped, then replaces the tool and keeps nothing of the old one", async () => {
    const { docker, calls, created } = fake({});

    const { result, steps } = await run(parts(docker));

    expect(result).toEqual({ outcome: "updated", backup: "2026-12-20T11-30-00Z.tar" });
    expect(
      calls.filter((call) => !call.startsWith("inspect") && !call.startsWith("image")),
    ).toEqual([
      "pull ghcr.io/neithly-com/nocode-platform:latest",
      "stop neithly-studio",
      "archive neithly-studio /data",
      "rename neithly-studio neithly-studio-previous",
      "create neithly-studio",
      "start neithly-studio",
      "remove neithly-studio-previous",
    ]);
    expect(created).toHaveLength(1);
    expect(steps.map((step) => step.step)).toEqual([
      "pulling",
      "stopping",
      "backing_up",
      "replacing",
      "checking",
    ]);
  });

  it("waits for the new version to be healthy, as long as it is starting", async () => {
    const { docker } = fake({ health: ["starting", "starting", "healthy"] });

    const { result } = await run(parts(docker));

    expect(result.outcome).toBe("updated");
  });

  it("starts the old tool again, and says so, when the backup fails: nothing was replaced", async () => {
    const { docker, calls } = fake({
      archive: async () =>
        Readable.from(
          (async function* () {
            yield "half";
            throw new Error("disk full");
          })(),
        ),
    });

    const { result } = await run(
      parts(docker, {
        backup: async (tar) => {
          for await (const chunk of tar) void chunk;
          return "never";
        },
      }),
    );

    expect(result).toMatchObject({
      outcome: "failed",
      reason: "backup_failed",
      detail: "disk full",
    });
    expect(calls.at(-1)).toBe("start neithly-studio");
    expect(calls).not.toContain("rename neithly-studio neithly-studio-previous");
  });

  it("puts the old tool back, with the backup named, when the new version is not healthy", async () => {
    const { docker, calls } = fake({ health: ["starting", "unhealthy"] });

    const { result } = await run(parts(docker));

    expect(result).toMatchObject({
      outcome: "rolled_back",
      reason: "unhealthy",
      backup: "2026-12-20T11-30-00Z.tar",
    });
    expect(calls.slice(-3)).toEqual([
      "remove neithly-studio",
      "rename neithly-studio-previous neithly-studio",
      "start neithly-studio",
    ]);
  });

  it("gives up on a version that is not healthy in time", async () => {
    const { docker } = fake({ health: Array.from({ length: 100 }, () => "starting") });

    const { result } = await run(parts(docker));

    expect(result.outcome).toBe("rolled_back");
    expect(result.detail).toContain("in time");
  });

  it("says the tool is broken when the old one cannot be put back", async () => {
    const { docker } = fake({
      health: ["unhealthy"],
      failOn: "rename neithly-studio-previous neithly-studio",
    });

    const { result } = await run(parts(docker));

    expect(result).toMatchObject({ outcome: "broken", reason: "rollback_failed" });
  });

  it("changes nothing when the pull fails", async () => {
    const { docker, calls } = fake({ failOn: "pull ghcr.io/neithly-com/nocode-platform:latest" });

    const { result } = await run(parts(docker));

    expect(result).toMatchObject({ outcome: "failed", reason: "pull_failed" });
    expect(calls.some((call) => call.startsWith("stop"))).toBe(false);
  });
});

describe("the container of the tool", () => {
  const having = (...names: string[]) =>
    ({
      inspect: async (name: string) => {
        if (!names.includes(name)) throw new Error("no such container");
        return info();
      },
    }) as unknown as Docker;

  it("is the one configured, else the one of its two names that exists", async () => {
    const OLD_name = "nocode";
    expect(await toolContainer(having(), "mine")).toBe("mine");
    expect(await toolContainer(having(OLD_name), undefined)).toBe(OLD_name);
    expect(await toolContainer(having(OLD_name, "neithly-studio"), undefined)).toBe(
      "neithly-studio",
    );
    expect(await toolContainer(having(), undefined)).toBe("neithly-studio");
  });
});
