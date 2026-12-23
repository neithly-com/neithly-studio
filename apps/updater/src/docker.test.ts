import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { DockerError, dockerOn } from "#src/docker";

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

/** A Docker that answers `routes` (`METHOD path`) and records what it was asked. */
async function engine(routes: Record<string, [number, string]>) {
  const directory = await mkdtemp(join(tmpdir(), "docker-"));
  const socket = join(directory, "docker.sock");
  const asked: string[] = [];
  const server: Server = createServer((request, response) => {
    const key = `${request.method} ${request.url}`;
    asked.push(key);
    const [status, body] = routes[key] ?? [500, `no route for ${key}`];
    response.writeHead(status);
    response.end(body);
  });
  await new Promise<void>((resolve) => server.listen(socket, resolve));
  cleanups.push(async () => {
    server.close();
    await rm(directory, { recursive: true });
  });
  return { docker: dockerOn(socket), asked };
}

describe("the Docker Engine over its socket", () => {
  it("reads a container, and an image by its reference, which may be missing", async () => {
    const { docker } = await engine({
      "GET /containers/neithly-studio/json": [200, '{"Image":"sha256:old"}'],
      "GET /images/ghcr.io%2Fa%2Fb%3Alatest/json": [200, '{"Id":"sha256:new","Config":{"Env":[]}}'],
      "GET /images/gone/json": [404, '{"message":"no such image"}'],
    });

    expect((await docker.inspect("neithly-studio")).Image).toBe("sha256:old");
    expect(await docker.image("ghcr.io/a/b:latest")).toEqual({
      id: "sha256:new",
      config: { Env: [] },
    });
    expect(await docker.image("gone")).toBeUndefined();
  });

  it("pulls an image by its name and its tag, and reads a failure said in the progress", async () => {
    const { docker, asked } = await engine({
      "POST /images/create?fromImage=ghcr.io%2Fa%2Fb&tag=dev": [
        200,
        '{"status":"Pulling"}\n{"status":"Done"}\n',
      ],
      "POST /images/create?fromImage=ghcr.io%2Fa%2Fc&tag=latest": [
        200,
        '{"status":"Pulling"}\n{"error":"denied"}\n',
      ],
    });

    await docker.pull("ghcr.io/a/b:dev");
    await expect(docker.pull("ghcr.io/a/c")).rejects.toThrow("denied");
    expect(asked).toHaveLength(2);
  });

  it("takes a stopped container for stopped, and a removed one for removed", async () => {
    const { docker } = await engine({
      "POST /containers/neithly-studio/stop?t=60": [304, ""],
      "DELETE /containers/neithly-studio-previous?force=true": [404, ""],
      "POST /containers/neithly-studio/rename?name=neithly-studio-previous": [
        409,
        '{"message":"name in use"}',
      ],
    });

    await docker.stop("neithly-studio", 60);
    await docker.remove("neithly-studio-previous");
    await expect(docker.rename("neithly-studio", "neithly-studio-previous")).rejects.toBeInstanceOf(
      DockerError,
    );
  });

  it("streams the archive of a path, and refuses one that is not there", async () => {
    const { docker } = await engine({
      "GET /containers/neithly-studio/archive?path=%2Fdata": [200, "TAR"],
      "GET /containers/neithly-studio/archive?path=%2Fnone": [404, "no such path"],
    });

    const chunks: Buffer[] = [];
    for await (const chunk of await docker.archive("neithly-studio", "/data"))
      chunks.push(chunk as Buffer);
    expect(Buffer.concat(chunks).toString()).toBe("TAR");
    await expect(docker.archive("neithly-studio", "/none")).rejects.toThrow("no such path");
  });
});
