import type { Readable } from "node:stream";

import { type ContainerInfo, type Docker, DockerError, type ImageConfig } from "#src/docker";
import type { State, StateStore } from "#src/state";

/** The step an update is at, which the console says. */
export type Step = "pulling" | "stopping" | "backing_up" | "replacing" | "checking";

/** How an update ended; `up_to_date` and `updated` are the good ones. */
export type Outcome =
  | "up_to_date"
  | "updated"
  /** The new version failed, and the previous one runs again. The database was not restored. */
  | "rolled_back"
  /** The tool was not replaced: the update stopped before (the pull, the backup). */
  | "failed"
  /** The tool is down, and the previous version could not be started again. */
  | "broken";

export interface Status {
  state: "idle" | "running" | "finished";
  step?: Step;
  outcome?: Outcome;
  /** A short code for the console, with the Docker's own words in `detail`. */
  reason?: string;
  detail?: string;
  /** The backup the update made, when it made one. */
  backup?: string;
  startedAt?: string;
  finishedAt?: string;
}

export interface Settings {
  /** The container of the tool. */
  container: string;
  /** What the tool asks of the volume: its path in the container. */
  data: string;
  /** How long the new version has to say it is healthy. */
  healthyWithinMs: number;
  /** How long it must then stay so: a version may answer once and stop just after. */
  stableMs: number;
  pollMs: number;
  stopSeconds: number;
}

export interface Parts {
  docker: Docker;
  settings: Settings;
  /** What an update leaves on the disk for the next one. */
  state: StateStore;
  /** Why the next backup would not fit, or nothing: asked while the tool still runs. */
  lacksRoom(): Promise<string | undefined>;
  /**
   * Writes the backup and returns its name; the tar is that of the volume. `keep` names an older
   * backup that must not be removed to make room for it.
   */
  backup(tar: Readable, keep: string | undefined): Promise<string>;
  sleep(ms: number): Promise<void>;
  now(): number;
  log(message: string): void;
}

const SUFFIX = "-previous";

/** The label of a container the updater made: the id of the one it replaced. */
export const REPLACES = "com.neithly.updater.replaces";

const CONTAINER = "neithly-studio";
/** The name of the container of an install made before the rename, which keeps it. */
const OLD_CONTAINER = "nocode";

/** The container of the tool: the one configured, else the one of the two names that exists. */
export async function toolContainer(docker: Docker, configured: string | undefined) {
  if (configured !== undefined) return configured;
  // Then under the name an update gives it while replacing it: one cut there is settled.
  const names = [CONTAINER, OLD_CONTAINER];
  for (const found of [...names, ...names.map((name) => `${name}${SUFFIX}`)]) {
    try {
      await docker.inspect(found);
      return found.endsWith(SUFFIX) ? found.slice(0, -SUFFIX.length) : found;
    } catch {
      // Not this one. When neither is there, the update says so for the new name.
    }
  }
  return CONTAINER;
}

/**
 * What describes the image itself, never the user's to set, so always taken from the new one:
 * an earlier update may have copied an old value into the container.
 */
const IMAGE_ENV = new Set([
  "TOOL_VERSION",
  "TOOL_COMMIT",
  "TOOL_CHANNEL",
  "PATH",
  "PG_MAJOR",
  "PG_VERSION",
  "PGDATA",
  "GOSU_VERSION",
]);
const IMAGE_LABELS = "org.opencontainers.image.";

/** What an image may set and a user may override, besides the variables and the labels. */
const IMAGE_KEYS = new Set([
  "Cmd",
  "Entrypoint",
  "Healthcheck",
  "ExposedPorts",
  "Volumes",
  "WorkingDir",
  "User",
  "StopSignal",
  "Shell",
  "ArgsEscaped",
  "OnBuild",
]);

const nameOf = (entry: string) => entry.split("=", 1)[0] as string;

/**
 * What the user gave a container, and not what its image did: the image gives its own again.
 *
 * Docker may no longer have the image of the container, once its tag has moved (a pull made
 * before the update). Nothing then tells what the user gave from what that image did, so whatever
 * the new image sets is left to it: the guide has the user set none of it.
 */
export function configOf(
  info: ContainerInfo,
  image: ImageConfig | undefined,
  next: ImageConfig,
): Record<string, unknown> {
  const { Env, Labels, Image, ...rest } = info.Config;
  const own: Record<string, unknown> = { Image };
  for (const [key, value] of Object.entries(rest)) {
    const inherited =
      image === undefined
        ? IMAGE_KEYS.has(key)
        : JSON.stringify(value) === JSON.stringify(image[key]);
    if (!inherited) {
      own[key] = value;
    }
  }
  const given = new Set(image?.Env ?? []);
  const set = new Set((next.Env ?? []).map(nameOf));
  const env = (Env ?? []).filter((entry) => {
    const name = nameOf(entry);
    if (set.has(name) && (image === undefined || IMAGE_ENV.has(name))) {
      return false;
    }
    return !given.has(entry);
  });
  if (env.length > 0) {
    own.Env = env;
  }
  const labels = Object.fromEntries(
    Object.entries(Labels ?? {}).filter(([key, value]) => {
      const set = next.Labels?.[key] !== undefined;
      if (set && (image === undefined || key.startsWith(IMAGE_LABELS))) {
        return false;
      }
      return image?.Labels?.[key] !== value;
    }),
  );
  if (Object.keys(labels).length > 0) {
    own.Labels = labels;
  }
  return own;
}

/** The body that makes the container again, from the same image reference. */
export function recreation(info: ContainerInfo, image: ImageConfig | undefined, next: ImageConfig) {
  const endpoints = Object.fromEntries(
    Object.entries(info.NetworkSettings.Networks).map(([network, settings]) => [
      network,
      { Aliases: settings.Aliases ?? [] },
    ]),
  );
  return {
    ...configOf(info, image, next),
    HostConfig: info.HostConfig,
    NetworkingConfig: { EndpointsConfig: endpoints },
  };
}

const detailOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

type Result = { outcome: Outcome; reason?: string; detail?: string; backup?: string };

/**
 * Brings the tool to the version its image reference now points to, and keeps what can be kept
 * (the idea is ADR 0046):
 *
 * 1. pull the image: if it is the one running, there is nothing to do and the tool never stops;
 * 2. note on the disk which container is replaced, stop it, then make a cold backup of its
 *    volume: copied while nothing writes in it;
 * 3. keep the old container under another name, make the new one from the same configuration, start it;
 * 4. wait for it to be healthy and to stay so. If it does not, put the old one back and say so.
 *    The database is not restored by itself: a migration of the new version may have changed it,
 *    and the backup is a decision for a person.
 *
 * An updater that stops in the middle finishes or undoes it when it starts again (`recover`).
 */
export async function update(
  parts: Parts,
  report: (status: Partial<Status>) => void,
): Promise<Result> {
  const { docker, settings, state } = parts;
  const { container } = settings;
  const previous = `${container}${SUFFIX}`;

  // One that could not be settled when the updater started: first.
  const left = await recover(parts, report);
  if (left?.outcome === "broken") {
    return left;
  }

  report({ step: "pulling" });
  let info: ContainerInfo;
  let before: { id: string; config: ImageConfig } | undefined;
  let next: ImageConfig;
  try {
    info = await docker.inspect(container);
    before = await docker.image(info.Image);
    await docker.pull(info.Config.Image);
    const after = await docker.image(info.Config.Image);
    if (after === undefined) {
      return { outcome: "failed", reason: "image_missing" };
    }
    if (after.id === info.Image) {
      return { outcome: "up_to_date" };
    }
    next = after.config;
  } catch (error) {
    return { outcome: "failed", reason: "pull_failed", detail: detailOf(error) };
  }

  // Nothing is lost up to the replacement: the tool is still the old one, stopped, if a step fails.
  let backup: string | undefined;
  let saved: State;
  try {
    const room = await parts.lacksRoom();
    if (room !== undefined) {
      return { outcome: "failed", reason: "backup_failed", detail: room };
    }
    saved = await state.read();
    await state.write({ ...saved, replacing: info.Id });
    report({ step: "stopping" });
    await docker.stop(container, settings.stopSeconds);
    report({ step: "backing_up" });
    backup = await parts.backup(await docker.archive(container, settings.data), saved.keep);
  } catch (error) {
    return stayed(parts, container, { reason: "backup_failed", detail: detailOf(error) });
  }

  // For an updater cut from here: the copy to keep if the new version fails.
  await note(parts, (noted) => ({ ...noted, backup }));
  report({ step: "replacing", backup });
  const made = recreation(info, before?.config, next) as Record<string, unknown>;
  const labels = made.Labels as Record<string, string> | undefined;
  const body = { ...made, Labels: { ...labels, [REPLACES]: info.Id } };
  let renamed = false;
  try {
    // Left by an update that was cut: the tool that runs is `container`, and the name is needed.
    await docker.remove(previous);
    await docker.rename(container, previous);
    renamed = true;
    await docker.create(container, body);
    await docker.start(container);
  } catch (error) {
    parts.log(`the new version failed: ${detailOf(error)}`);
    if (renamed) {
      return rollBack(parts, container, previous, backup, detailOf(error));
    }
    // Nothing was made: the container under the name of the tool is the tool, never removed.
    const failure = { reason: "replace_failed", detail: detailOf(error), backup };
    return stayed(parts, container, failure);
  }
  return check(parts, report, container, previous, backup);
}

/** Keeps the new version if it stays healthy, else puts the old one back. */
async function check(
  parts: Parts,
  report: (status: Partial<Status>) => void,
  container: string,
  previous: string,
  backup: string | undefined,
): Promise<Result> {
  report({ step: "checking" });
  try {
    await healthy(parts, container);
  } catch (error) {
    parts.log(`the new version failed: ${detailOf(error)}`);
    return rollBack(parts, container, previous, backup, detailOf(error));
  }
  // Noted before the old one goes: a cut in between must not bring it back.
  await note(parts, () => ({}));
  await parts.docker.remove(previous).catch((failure) => parts.log(`remove: ${detailOf(failure)}`));
  return { outcome: "updated", ...(backup === undefined ? {} : { backup }) };
}

/**
 * Changes the note of the update, after its first write: one that cannot be written is logged, and
 * stops nothing, as a full disk must not keep the tool from being put back.
 */
async function note(parts: Parts, change: (saved: State) => State) {
  try {
    await parts.state.write(change(await parts.state.read()));
  } catch (error) {
    parts.log(`note: ${detailOf(error)}`);
  }
}

/** The update is over: what it was replacing is forgotten. */
const over = (saved: State): State => ({ ...saved, replacing: undefined, backup: undefined });

/** The container of that name, or none. */
async function find(docker: Docker, container: string) {
  try {
    return await docker.inspect(container);
  } catch (error) {
    if (error instanceof DockerError && error.status === 404) {
      return undefined;
    }
    throw error;
  }
}

/**
 * Settles the update the updater stopped in the middle of, from what Docker has: the tool not yet
 * renamed is started again; renamed, with no new one, it takes its name back; with a new one, that
 * one is checked as after any update. Nothing when no update was cut.
 */
export async function recover(
  parts: Parts,
  report: (status: Partial<Status>) => void,
): Promise<Result | undefined> {
  const { docker, settings, state } = parts;
  const { container } = settings;
  const previous = `${container}${SUFFIX}`;
  try {
    const saved = await state.read();
    if (saved.replacing === undefined) {
      return undefined;
    }
    parts.log("an update was cut: settling it");
    const current = await find(docker, container);
    const old = await find(docker, previous);
    if (current?.Id === saved.replacing) {
      await docker.start(container);
      await note(parts, over);
      return { outcome: "failed", reason: "interrupted" };
    }
    if (old?.Id === saved.replacing) {
      if (current === undefined) {
        await docker.rename(previous, container);
        await docker.start(container);
        await note(parts, over);
        return { outcome: "failed", reason: "interrupted" };
      }
      // Made by someone since, by hand: neither is touched.
      if (current.Config.Labels?.[REPLACES] !== saved.replacing) {
        await note(parts, over);
        const outcome = current.State.Running ? "failed" : "broken";
        return { outcome, reason: "interrupted" };
      }
      try {
        await docker.start(container);
      } catch (error) {
        return await rollBack(parts, container, previous, saved.backup, detailOf(error));
      }
      return await check(parts, report, container, previous, saved.backup);
    }
    if (current === undefined) {
      return { outcome: "broken", reason: "interrupted", detail: `No container ${container}` };
    }
    // The new one is there and the old one gone: it was checked.
    await note(parts, over);
    return undefined;
  } catch (error) {
    return { outcome: "broken", reason: "interrupted", detail: detailOf(error) };
  }
}

const START_TRIES = 3;

/**
 * The tool as it was, after a step that failed before it was replaced: `failed` once it runs,
 * `broken` if it cannot be started. The note of the update is then kept, for the next start of the
 * updater.
 */
async function stayed(
  parts: Parts,
  container: string,
  failure: Omit<Result, "outcome">,
): Promise<Result> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await parts.docker.start(container);
      await note(parts, over);
      return { outcome: "failed", ...failure };
    } catch (error) {
      parts.log(`start again: ${detailOf(error)}`);
      if (attempt === START_TRIES) {
        const detail = `${failure.detail}; ${detailOf(error)}`;
        return { ...failure, outcome: "broken", detail };
      }
      await parts.sleep(parts.settings.pollMs);
    }
  }
}

/** The failed checks of the health of a container, named by when they ended. */
const failedChecks = (info: ContainerInfo) =>
  (info.State.Health?.Log ?? []).filter((one) => one.ExitCode !== 0).map((one) => one.End);

/**
 * Waits for the new version to say it is healthy, then watches it for `stableMs`: it fails if it
 * stops, or if two checks fail, long before Docker would call it unhealthy.
 */
async function healthy(parts: Parts, container: string) {
  const { docker, settings } = parts;
  const until = parts.now() + settings.healthyWithinMs;
  let since: { at: number; startedAt: string | undefined; failed: Set<string> } | undefined;
  const failures = new Set<string>();
  for (;;) {
    const info = await docker.inspect(container);
    const { State } = info;
    if (!State.Running || (since !== undefined && State.StartedAt !== since.startedAt)) {
      throw new Error("The new version stopped");
    }
    if (State.Health?.Status === "unhealthy") {
      throw new Error("The new version is not healthy");
    }
    if (since === undefined) {
      if (State.Health?.Status === "healthy") {
        // Those that failed while it was starting do not count.
        since = {
          at: parts.now(),
          startedAt: State.StartedAt,
          failed: new Set(failedChecks(info)),
        };
      } else if (parts.now() >= until) {
        throw new Error("The new version was not healthy in time");
      }
    } else {
      for (const end of failedChecks(info)) {
        if (!since.failed.has(end)) failures.add(end);
      }
      if (failures.size >= 2) {
        throw new Error("The new version did not stay healthy");
      }
      if (parts.now() - since.at >= settings.stableMs) {
        return;
      }
    }
    await parts.sleep(settings.pollMs);
  }
}

/** The old container back under its name, started: the new one is removed, the volume is kept. */
async function rollBack(
  parts: Parts,
  container: string,
  previous: string,
  backup: string | undefined,
  detail: string,
): Promise<Result> {
  const { docker } = parts;
  const named = backup === undefined ? {} : { backup };
  // The copy made before this version stays while no update goes through: later ones are of the
  // data it may have changed.
  const keeping = (saved: State): State => ({ ...saved, keep: saved.keep ?? backup });
  await note(parts, keeping);
  try {
    // Pruned while it was stopped: the new one is then the only container, and stays.
    if ((await find(docker, previous)) === undefined) {
      await note(parts, over);
      const gone = `${detail}; no container ${previous} to put back`;
      return { outcome: "broken", reason: "rollback_failed", detail: gone, ...named };
    }
    await docker.remove(container);
    await docker.rename(previous, container);
    await docker.start(container);
    await note(parts, over);
    return { outcome: "rolled_back", reason: "unhealthy", detail, ...named };
  } catch (error) {
    return {
      outcome: "broken",
      reason: "rollback_failed",
      detail: `${detail}; ${detailOf(error)}`,
      ...named,
    };
  }
}
