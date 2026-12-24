import { describe, expect, it } from "vitest";

import { commitLink } from "#src/lib/commit-link";

const SHA = "1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b";

describe("the page of a commit at the host", () => {
  it("is made from the web or the ssh address of the remote", () => {
    for (const remote of [
      "https://github.com/acme/shop.git",
      "https://user:token@github.com/acme/shop",
      "git@github.com:acme/shop.git",
      "ssh://git@github.com/acme/shop.git",
    ]) {
      expect(commitLink(remote, "github", SHA), remote).toBe(
        `https://github.com/acme/shop/commit/${SHA}`,
      );
    }
  });

  it("has the form of each host", () => {
    expect(commitLink("https://gitlab.com/acme/shop.git", "gitlab", SHA)).toBe(
      `https://gitlab.com/acme/shop/-/commit/${SHA}`,
    );
    expect(commitLink("https://git.example.com/acme/shop", "forgejo", SHA)).toBe(
      `https://git.example.com/acme/shop/commit/${SHA}`,
    );
  });

  it("is none for a host whose pages are not known, or an address it cannot read", () => {
    expect(commitLink("https://git.example.com/acme/shop", "git", SHA)).toBeUndefined();
    expect(commitLink("https://github.com/acme/shop", undefined, SHA)).toBeUndefined();
    expect(commitLink("/srv/repos/shop", "github", SHA)).toBeUndefined();
    expect(commitLink("https://github.com", "github", SHA)).toBeUndefined();
  });
});
