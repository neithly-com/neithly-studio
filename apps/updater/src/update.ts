import type { Readable } from "node:stream";

import type { ContainerInfo, Docker, ImageConfig } from "#src/docker";

/** The step an update is at, which the console says. */
export type Step = "pulling" | "stopping" | "backing_up" | "replacing" | "checking";

/** How an update ended; `up_to_date` and `updated` are the good ones. */
export type Outcome =
  | "up_to_date"
  | "updated"
  /** The new version failed, and the previous one runs again. The database was not restored. */
  | "rolled_back"
  /** Nothing changed: the update stopped before replacing the tool (the pull, the backup). */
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
  pollMs: number;
  stopSeconds: number;
}

export interface Parts {
  docker: Docker;
  settings: Settings;
  /** Writes the backup and returns its name; the tar is that of the volume. */
  backup(tar: Readable): Promise<string>;
  sleep(ms: number): Promise<void>;
  now(): number;
  log(message: string): void;
}

const SUFFIX = "-previous";

const CONTAINER = "neithly-studio";
/** The name of the container of an install made before the rename, which keeps it. */
const OLD_CONTAINER = "nocode";

/** The container of the tool: the one configured, else the one of the two names that exists. */
export async function toolContainer(docker: Docker, configured: string | undefined) {
  if (configured !== undefined) return configured;
  for (const name of [CONTAINER, OLD_CONTAINER]) {
    try {
      await docker.inspect(name);
      return name;
    } catch {
      // Not this one. When neither is there, the update says so for the new name.
    }
  }
  return CONTAINER;
}

/** What the user gave a container, and not what its image did: the image gives its own again. */
export function configOf(info: ContainerInfo, image: ImageConfig): Record<string, unknown> {
  const { Env, Labels, Image, ...rest } = info.Config;
  const own: Record<string, unknown> = { Image };
  for (const [key, value] of Object.entries(rest)) {
    if (JSON.stringify(value) !== JSON.stringify(image[key])) {
      own[key] = value;
    }
  }
  const inherited = new Set(image.Env ?? []);
  const env = (Env ?? []).filter((entry) => !inherited.has(entry));
  if (env.length > 0) {
    own.Env = env;
  }
  const labels = Object.fromEntries(
    Object.entries(Labels ?? {}).filter(([key, value]) => image.Labels?.[key] !== value),
  );
  if (Object.keys(labels).length > 0) {
    own.Labels = labels;
  }
  return own;
}

/** The body that makes the container again, from the same image reference. */
export function recreation(info: ContainerInfo, image: ImageConfig) {
  const endpoints = Object.fromEntries(
    Object.entries(info.NetworkSettings.Networks).map(([network, settings]) => [
      network,
      { Aliases: settings.Aliases ?? [] },
    ]),
  );
  return {
    ...configOf(info, image),
    HostConfig: info.HostConfig,
    NetworkingConfig: { EndpointsConfig: endpoints },
  };
}

const detailOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Brings the tool to the version its image reference now points to, and keeps what can be kept
 * (the idea is ADR 0046):
 *
 * 1. pull the image: if it is the one running, there is nothing to do and the tool never stops;
 * 2. stop the tool, then make a cold backup of its volume: copied while nothing writes in it;
 * 3. keep the old container under another name, make the new one from the same configuration, start it;
 * 4. wait for it to be healthy. If it is not, put the old one back and say so. The database is
 *    not restored by itself: a migration of the new version may have changed it, and the backup
 *    is a decision for a person.
 */
export async function update(
  parts: Parts,
  report: (status: Partial<Status>) => void,
): Promise<{ outcome: Outcome; reason?: string; detail?: string; backup?: string }> {
  const { docker, settings } = parts;
  const { container } = settings;
  const previous = `${container}${SUFFIX}`;
  let backup: string | undefined;

  report({ step: "pulling" });
  let info: ContainerInfo;
  let before: { id: string; config: ImageConfig } | undefined;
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
  } catch (error) {
    return { outcome: "failed", reason: "pull_failed", detail: detailOf(error) };
  }

  // Nothing is lost up to here: the tool is still the old one, stopped, if the backup fails.
  report({ step: "stopping" });
  try {
    await docker.stop(container, settings.stopSeconds);
    report({ step: "backing_up" });
    backup = await parts.backup(await docker.archive(container, settings.data));
  } catch (error) {
    await docker
      .start(container)
      .catch((failure) => parts.log(`start again: ${detailOf(failure)}`));
    return { outcome: "failed", reason: "backup_failed", detail: detailOf(error) };
  }

  report({ step: "replacing", backup });
  const body = recreation(info, before?.config ?? {});
  try {
    await docker.rename(container, previous);
    await docker.create(container, body);
    await docker.start(container);
    report({ step: "checking" });
    await healthy(parts, container);
    await docker.remove(previous).catch((failure) => parts.log(`remove: ${detailOf(failure)}`));
    return { outcome: "updated", backup };
  } catch (error) {
    parts.log(`the new version failed: ${detailOf(error)}`);
    return rollBack(parts, container, previous, backup, detailOf(error));
  }
}

async function healthy(parts: Parts, container: string) {
  const { docker, settings } = parts;
  const until = parts.now() + settings.healthyWithinMs;
  for (;;) {
    const { State } = await docker.inspect(container);
    if (!State.Running) {
      throw new Error("The new version stopped");
    }
    if (State.Health?.Status === "healthy") {
      return;
    }
    if (State.Health?.Status === "unhealthy") {
      throw new Error("The new version is not healthy");
    }
    if (parts.now() >= until) {
      throw new Error("The new version was not healthy in time");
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
) {
  const { docker } = parts;
  try {
    await docker.remove(container);
    await docker.rename(previous, container);
    await docker.start(container);
    return { outcome: "rolled_back" as const, reason: "unhealthy", detail, backup };
  } catch (error) {
    return {
      outcome: "broken" as const,
      reason: "rollback_failed",
      detail: `${detail}; ${detailOf(error)}`,
      backup,
    };
  }
}
