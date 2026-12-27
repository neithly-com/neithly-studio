import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { GitHub } from "#src/extensions/github";

/** The addresses a GitHub asked, and what each answered: a repository and its archive. */
function asked(origins?: { api: string; codeload: string }) {
  const urls: { url: string; headers: Record<string, string> }[] = [];
  const get = (url: string, init?: RequestInit) => {
    urls.push({ url, headers: { ...(init?.headers as Record<string, string>) } });
    return Promise.resolve(
      url.includes("/tar.gz/") ? new Response(new Uint8Array(0)) : Response.json({ id: 7 }),
    );
  };
  return { urls, github: new GitHub(get, origins) };
}

describe("the addresses GitHub is read at", () => {
  it("asks GitHub's own API and archive host by default", async () => {
    const { urls, github } = asked();
    await github.repositoryId("owner/name");
    expect(urls.map((each) => each.url)).toEqual(["https://api.github.com/repos/owner/name"]);
  });

  it("asks the addresses it was given, and sends no token to them", async () => {
    const { urls, github } = asked({
      api: "http://127.0.0.1:3903",
      codeload: "http://127.0.0.1:3904",
    });
    await github.repositoryId("owner/name");
    const into = await mkdtemp(join(tmpdir(), "github-test-"));
    try {
      // The archive is empty, so that unpacking it fails: only the address asked matters here.
      await expect(github.download("owner/name", "a".repeat(40), into)).rejects.toThrow(
        "Command failed: tar",
      );
    } finally {
      await rm(into, { recursive: true, force: true });
    }
    expect(urls.map((each) => each.url)).toEqual([
      "http://127.0.0.1:3903/repos/owner/name",
      `http://127.0.0.1:3904/owner/name/tar.gz/${"a".repeat(40)}`,
    ]);
    for (const each of urls) {
      expect(Object.keys(each.headers).map((name) => name.toLowerCase())).not.toContain(
        "authorization",
      );
    }
  });
});
