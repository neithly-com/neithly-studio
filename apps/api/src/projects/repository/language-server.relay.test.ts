import type { Account } from "@repo/schemas";
import { describe, expect, it } from "vitest";

import { installAsked } from "#src/projects/repository/language-server.relay";

const as = (role: Account["role"]) => ({ role }) as Account;

describe("whether the editor may have a branch installed", () => {
  it("passes the ask of whoever writes", () => {
    expect(installAsked("1", as("developer"))).toBe("1");
    expect(installAsked("retry", as("admin"))).toBe("retry");
  });

  it("never passes it for a reader, who only looks, nor for no session, nor before the first account", () => {
    expect(installAsked("1", as("reader"))).toBeUndefined();
    expect(installAsked("1", "none yet")).toBeUndefined();
    expect(installAsked("retry", as("reader"))).toBeUndefined();
    expect(installAsked("1", undefined)).toBeUndefined();
  });

  it("drops a value it does not know", () => {
    expect(installAsked(null, as("developer"))).toBeUndefined();
    expect(installAsked("yes", as("developer"))).toBeUndefined();
    expect(installAsked("", as("admin"))).toBeUndefined();
  });
});
