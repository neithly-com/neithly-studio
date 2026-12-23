import { Readable } from "node:stream";

import { describe, expect, it } from "vitest";

import { type ContainerInfo, type Docker, DockerError, type ImageConfig } from "#src/docker";
import type { State, StateStore } from "#src/state";
import {
  configOf,
  type Parts,
  recover,
  recreation,
  REPLACES,
  type Status,
  toolContainer,
  update,
} from "#src/update";

const OLD_IMAGE: ImageConfig = {
  Env: ["PATH=/bin", "TOOL_VERSION=v1"],
  Labels: { "org.opencontainers.image.version": "v1" },
  Cmd: ["node", "/app/supervisor/src/main.ts"],
};

const NEW_IMAGE: ImageConfig = {
  Env: ["PATH=/usr/bin", "TOOL_VERSION=v2"],
  Labels: { "org.opencontainers.image.version": "v2" },
  Cmd: ["node", "/app/supervisor/src/main.ts"],
};

function info(): ContainerInfo {
  return {
    Id: "old",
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

function memory(state: State = {}): StateStore & { now: () => State } {
  let kept = state;
  return {
    read: async () => kept,
    write: async (next) => {
      kept = next;
    },
    now: () => kept,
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
      stableMs: 5000,
      pollMs: 1000,
      stopSeconds: 60,
    },
    state: memory(),
    lacksRoom: async () => undefined,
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
    const body = recreation(info(), OLD_IMAGE, NEW_IMAGE) as Record<string, unknown>;

    expect(body.Image).toBe("ghcr.io/neithly-com/nocode-platform:latest");
    expect(body.Env).toEqual(["SITE_ADDRESS=tool.example.com"]);
    expect(body.Labels).toEqual({ team: "ops" });
    expect(body).not.toHaveProperty("Cmd");
    expect(body.Hostname).toBe("abc123");
    expect(body.HostConfig).toEqual(info().HostConfig);
    expect(body.NetworkingConfig).toEqual({
      EndpointsConfig: { bridge: { Aliases: [] }, tool: { Aliases: ["neithly-studio"] } },
    });
    expect(configOf(info(), OLD_IMAGE, NEW_IMAGE)).not.toHaveProperty("NetworkingConfig");
  });
});

describe("an old image that Docker no longer has, once the tag has moved", () => {
  it("leaves the new image its own values, and keeps what only the user can have given", () => {
    const body = recreation(info(), undefined, NEW_IMAGE) as Record<string, unknown>;

    expect(body.Env).toEqual(["SITE_ADDRESS=tool.example.com"]);
    expect(body.Labels).toEqual({ team: "ops" });
    expect(body).not.toHaveProperty("Cmd");
    expect(body.Hostname).toBe("abc123");
  });

  it("takes what describes the image from the new one when an earlier update had kept older values", () => {
    const stale = info();
    stale.Config.Env = ["TOOL_VERSION=v0", "PATH=/old", "SITE_ADDRESS=tool.example.com"];
    stale.Config.Labels = { "org.opencontainers.image.version": "v0", team: "ops" };

    const body = recreation(stale, OLD_IMAGE, NEW_IMAGE) as Record<string, unknown>;

    expect(body.Env).toEqual(["SITE_ADDRESS=tool.example.com"]);
    expect(body.Labels).toEqual({ team: "ops" });
  });

  it("makes the new container so when the update cannot read the old image", async () => {
    const { docker, created } = fake({});
    docker.image = async (reference) =>
      reference === "sha256:old" ? undefined : { id: "sha256:new", config: NEW_IMAGE };

    await run(parts(docker));

    expect((created[0] as { Env: string[] }).Env).toEqual(["SITE_ADDRESS=tool.example.com"]);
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
      "remove neithly-studio-previous",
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

type Box = {
  id: string;
  image: string;
  running: boolean;
  labels?: Record<string, string>;
};

/**
 * A Docker that keeps its containers by name, for what depends on which ones are there. `checks`
 * are the health of the new version, one look after the other; the last one stays.
 */
function engine(boxes: Record<string, Box>, checks: ("ok" | "ko")[] = ["ok"]) {
  const containers = new Map(Object.entries(boxes));
  const log: { End: string; ExitCode: number }[] = [];
  let looks = 0;
  const get = (name: string) => {
    const box = containers.get(name);
    if (!box) throw new DockerError(404, `No such container: ${name}`);
    return box;
  };
  const docker: Docker = {
    inspect: async (name) => {
      const box = get(name);
      let status = "healthy";
      if (box.image === "sha256:new") {
        const check = checks[Math.min(looks, checks.length - 1)]!;
        if (check === "ko") log.push({ End: `${looks}`, ExitCode: 1 });
        looks += 1;
        status = "healthy";
      }
      return {
        ...info(),
        Id: box.id,
        Image: box.image,
        Config: { ...info().Config, Labels: box.labels ?? {} },
        State: { Running: box.running, Health: { Status: status, Log: log.slice(-5) } },
      };
    },
    image: async (reference) => ({
      id: reference.startsWith("sha256:") ? reference : "sha256:new",
      config: OLD_IMAGE,
    }),
    pull: async () => {},
    stop: async (name) => {
      get(name).running = false;
    },
    start: async (name) => {
      get(name).running = true;
    },
    rename: async (name, to) => {
      if (containers.has(to)) throw new DockerError(409, "The name is already in use");
      containers.set(to, get(name));
      containers.delete(name);
    },
    create: async (name, body) => {
      const { Labels } = body as { Labels: Record<string, string> };
      containers.set(name, { id: "new", image: "sha256:new", running: false, labels: Labels });
    },
    remove: async (name) => {
      containers.delete(name);
    },
    archive: async () => Readable.from(["tar"]),
  };
  const there = () =>
    Object.fromEntries(
      [...containers].map(([name, box]) => [name, `${box.id}${box.running ? "" : " stopped"}`]),
    );
  return { docker, there };
}

const old = { id: "old", image: "sha256:old", running: true };
const fresh = {
  id: "new",
  image: "sha256:new",
  running: true,
  labels: { [REPLACES]: "old" },
};

describe("an update over what a cut one left", () => {
  it("removes the old container left aside, never the tool that runs", async () => {
    const stale = { id: "older", image: "sha256:older", running: false };
    const { docker, there } = engine({
      "neithly-studio": { ...old },
      "neithly-studio-previous": stale,
    });

    const { result } = await run(parts(docker));

    expect(result.outcome).toBe("updated");
    expect(there()).toEqual({ "neithly-studio": "new" });
  });

  it("keeps the tool that runs when the name it needs cannot be freed", async () => {
    const { docker, there } = engine({
      "neithly-studio": { ...old },
      "neithly-studio-previous": { id: "older", image: "sha256:older", running: false },
    });
    docker.remove = async () => {
      throw new Error("removal refused");
    };

    const { result } = await run(parts(docker));

    expect(result).toMatchObject({ outcome: "failed", reason: "replace_failed" });
    expect(there()).toEqual({
      "neithly-studio": "old",
      "neithly-studio-previous": "older stopped",
    });
  });
});

describe("a new version that answers, then does not", () => {
  it("is put back when two checks fail after the first that passed", async () => {
    const { docker, there } = engine({ "neithly-studio": { ...old } }, ["ok", "ko", "ok", "ko"]);

    const { result } = await run(parts(docker));

    expect(result).toMatchObject({ outcome: "rolled_back", reason: "unhealthy" });
    expect(there()).toEqual({ "neithly-studio": "old" });
  });

  it("stays after one check that fails alone", async () => {
    const { docker, there } = engine({ "neithly-studio": { ...old } }, ["ok", "ko", "ok"]);

    const { result } = await run(parts(docker));

    expect(result.outcome).toBe("updated");
    expect(there()).toEqual({ "neithly-studio": "new" });
  });
});

describe("an updater started again after a cut", () => {
  const settle = async (boxes: Record<string, Box>, checks?: ("ok" | "ko")[]) => {
    const { docker, there } = engine(boxes, checks);
    const state = memory({ replacing: "old" });
    const result = await recover(parts(docker, { state }), () => {});
    return { result, there: there(), state: state.now() };
  };

  it("starts the tool cut while it was copied", async () => {
    const { result, there, state } = await settle({
      "neithly-studio": { ...old, running: false },
    });

    expect(result).toEqual({ outcome: "failed", reason: "interrupted" });
    expect(there).toEqual({ "neithly-studio": "old" });
    expect(state.replacing).toBeUndefined();
  });

  it("gives the old container its name back when no new one was made", async () => {
    const { result, there } = await settle({
      "neithly-studio-previous": { ...old, running: false },
    });

    expect(result).toEqual({ outcome: "failed", reason: "interrupted" });
    expect(there).toEqual({ "neithly-studio": "old" });
  });

  it("starts the new version and keeps it when it stays healthy", async () => {
    const { result, there } = await settle({
      "neithly-studio": { ...fresh, running: false },
      "neithly-studio-previous": { ...old, running: false },
    });

    expect(result).toEqual({ outcome: "updated" });
    expect(there).toEqual({ "neithly-studio": "new" });
  });

  it("puts the old one back when the new version does not stay healthy", async () => {
    const { result, there } = await settle(
      {
        "neithly-studio": { ...fresh },
        "neithly-studio-previous": { ...old, running: false },
      },
      ["ok", "ko", "ko"],
    );

    expect(result).toMatchObject({ outcome: "rolled_back" });
    expect(there).toEqual({ "neithly-studio": "old" });
  });

  it("puts the old one back when the new one cannot start, and keeps its backup", async () => {
    const { docker, there } = engine({
      "neithly-studio": { ...fresh, running: false },
      "neithly-studio-previous": { ...old, running: false },
    });
    const start = docker.start.bind(docker);
    docker.start = async (name) => {
      if ((await docker.inspect(name)).Id === "new") throw new Error("port taken");
      await start(name);
    };
    const state = memory({ replacing: "old", backup: "before" });

    const result = await recover(parts(docker, { state }), () => {});

    expect(result).toMatchObject({ outcome: "rolled_back", backup: "before" });
    expect(there()).toEqual({ "neithly-studio": "old" });
    expect(state.now()).toEqual({ keep: "before" });
  });

  it("leaves alone a container made by hand under the name of the tool", async () => {
    const { result, there } = await settle({
      "neithly-studio": { id: "mine", image: "sha256:new", running: true },
      "neithly-studio-previous": { ...old, running: false },
    });

    expect(result).toEqual({ outcome: "failed", reason: "interrupted" });
    expect(there).toEqual({ "neithly-studio": "mine", "neithly-studio-previous": "old stopped" });
  });

  it("does nothing when no update was cut", async () => {
    const { docker, there } = engine({ "neithly-studio": { ...old, running: false } });

    expect(await recover(parts(docker), () => {})).toBeUndefined();
    expect(there()).toEqual({ "neithly-studio": "old stopped" });
  });
});

describe("a step that fails twice over", () => {
  it("keeps the new version when the old one was removed by someone else", async () => {
    const { docker, there } = engine({ "neithly-studio": { ...old } }, ["ok", "ko", "ko"]);
    const sleep = async () => {
      await docker.remove("neithly-studio-previous");
    };
    let time = 0;

    const { result } = await run(
      parts(docker, { sleep: async () => sleep(), now: () => (time += 100) }),
    );

    expect(result).toMatchObject({ outcome: "broken", reason: "rollback_failed" });
    expect(there()).toEqual({ "neithly-studio": "new" });
  });

  it("says the tool is down when it cannot be started again, and keeps the note", async () => {
    const { docker } = fake({ failOn: "start neithly-studio" });
    const state = memory();

    const { result } = await run(
      parts(docker, {
        state,
        backup: async () => {
          throw new Error("disk full");
        },
      }),
    );

    expect(result).toMatchObject({ outcome: "broken", reason: "backup_failed" });
    expect(state.now().replacing).toBe("old");
  });
});

describe("what an update keeps for the next", () => {
  it("protects the backup made before a version that failed, until one goes through", async () => {
    const state = memory();
    const kept: (string | undefined)[] = [];
    let made = 0;
    const attempt = async (checks: ("ok" | "ko")[]) => {
      const { docker } = engine({ "neithly-studio": { ...old } }, checks);
      await update(
        parts(docker, {
          state,
          backup: async (tar, keep) => {
            for await (const chunk of tar) void chunk;
            kept.push(keep);
            made += 1;
            return `backup-${made}`;
          },
        }),
        () => {},
      );
    };

    await attempt(["ok", "ko", "ko"]);
    await attempt(["ok", "ko", "ko"]);
    await attempt(["ok"]);

    expect(kept).toEqual([undefined, "backup-1", "backup-1"]);
    expect(state.now()).toEqual({});
  });

  it("does not stop the tool when the backup would not fit", async () => {
    const { docker, calls } = fake({});

    const { result } = await run(parts(docker, { lacksRoom: async () => "Not enough room" }));

    expect(result).toEqual({
      outcome: "failed",
      reason: "backup_failed",
      detail: "Not enough room",
    });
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
    // Cut while it was replaced: only the name an update gives it is there.
    expect(await toolContainer(having(`${OLD_name}-previous`), undefined)).toBe(OLD_name);
  });
});
