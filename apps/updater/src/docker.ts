import { request } from "node:http";
import type { Readable } from "node:stream";

/** What the updater asks of a container: the part of `docker inspect` it uses. */
export interface ContainerInfo {
  /** The id of the container, which stays when it is renamed. */
  Id: string;
  /** The id of the image the container was made from. */
  Image: string;
  Config: ImageConfig & { Image: string };
  HostConfig: Record<string, unknown>;
  NetworkSettings: { Networks: Record<string, { Aliases?: string[] | null }> };
  State: {
    Running: boolean;
    StartedAt?: string;
    /** `Log` is the last checks Docker made, the oldest first. */
    Health?: { Status: string; Log?: { End: string; ExitCode: number }[] };
  };
}

/** The parts of a configuration that an image sets and a container may override. */
export type ImageConfig = Record<string, unknown> & {
  Env?: string[] | null;
  Labels?: Record<string, string> | null;
};

/** The Docker Engine, as far as the update goes: a seam, so the tests need no Docker. */
export interface Docker {
  inspect(container: string): Promise<ContainerInfo>;
  /** The id of an image, and the configuration it gives its containers; none if absent. */
  image(reference: string): Promise<{ id: string; config: ImageConfig } | undefined>;
  pull(reference: string): Promise<void>;
  stop(container: string, seconds: number): Promise<void>;
  start(container: string): Promise<void>;
  rename(container: string, name: string): Promise<void>;
  create(name: string, body: unknown): Promise<void>;
  remove(container: string): Promise<void>;
  /** A path of a container, stopped or not, as a tar stream. */
  archive(container: string, path: string): Promise<Readable>;
}

export class DockerError extends Error {
  // Not a parameter property: Node strips the types of the file and runs the rest as it is.
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** The Docker Engine API over its socket, with no client: the few calls the update makes. */
export function dockerOn(socketPath: string): Docker {
  function call(method: string, path: string, body?: unknown) {
    return new Promise<import("node:http").IncomingMessage>((resolve, reject) => {
      const payload = body === undefined ? undefined : JSON.stringify(body);
      const req = request(
        {
          socketPath,
          method,
          path,
          headers:
            payload === undefined
              ? {}
              : {
                  "content-type": "application/json",
                  "content-length": Buffer.byteLength(payload),
                },
        },
        resolve,
      );
      req.on("error", reject);
      req.end(payload);
    });
  }

  async function text(response: Readable) {
    const chunks: Buffer[] = [];
    for await (const chunk of response) {
      chunks.push(chunk as Buffer);
    }
    return Buffer.concat(chunks).toString("utf8");
  }

  async function json<Result>(method: string, path: string, body?: unknown, ok = [200, 201]) {
    const response = await call(method, path, body);
    const content = await text(response);
    if (!ok.includes(response.statusCode ?? 0)) {
      throw new DockerError(response.statusCode ?? 0, content.slice(0, 500));
    }
    return (content === "" ? undefined : JSON.parse(content)) as Result;
  }

  const name = encodeURIComponent;
  return {
    inspect: (container) => json("GET", `/containers/${name(container)}/json`),
    async image(reference) {
      try {
        const found = await json<{ Id: string; Config: ImageConfig }>(
          "GET",
          `/images/${name(reference)}/json`,
        );
        return { id: found.Id, config: found.Config };
      } catch (error) {
        if (error instanceof DockerError && error.status === 404) {
          return undefined;
        }
        throw error;
      }
    },
    async pull(reference) {
      const at = reference.lastIndexOf(":");
      const hasTag = at > reference.lastIndexOf("/");
      const image = hasTag ? reference.slice(0, at) : reference;
      const tag = hasTag ? reference.slice(at + 1) : "latest";
      const response = await call(
        "POST",
        `/images/create?fromImage=${name(image)}&tag=${name(tag)}`,
      );
      const content = await text(response);
      if (response.statusCode !== 200) {
        throw new DockerError(response.statusCode ?? 0, content.slice(0, 500));
      }
      // The progress is a line of JSON a step; a failure comes as one of them, after a 200.
      for (const line of content.split("\n")) {
        if (line.trim() === "") {
          continue;
        }
        const step = JSON.parse(line) as { error?: string };
        if (step.error !== undefined) {
          throw new DockerError(500, step.error);
        }
      }
    },
    async stop(container, seconds) {
      // 304: already stopped.
      await json("POST", `/containers/${name(container)}/stop?t=${seconds}`, undefined, [204, 304]);
    },
    async start(container) {
      await json("POST", `/containers/${name(container)}/start`, undefined, [204, 304]);
    },
    async rename(container, to) {
      await json(
        "POST",
        `/containers/${name(container)}/rename?name=${name(to)}`,
        undefined,
        [204],
      );
    },
    async create(to, body) {
      await json("POST", `/containers/create?name=${name(to)}`, body, [201]);
    },
    async remove(container) {
      await json("DELETE", `/containers/${name(container)}?force=true`, undefined, [204, 404]);
    },
    async archive(container, path) {
      const response = await call(
        "GET",
        `/containers/${name(container)}/archive?path=${name(path)}`,
      );
      if (response.statusCode !== 200) {
        throw new DockerError(response.statusCode ?? 0, (await text(response)).slice(0, 500));
      }
      return response;
    },
  };
}
