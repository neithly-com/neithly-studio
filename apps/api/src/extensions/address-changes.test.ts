import { describe, expect, it } from "vitest";

import { addressChanges } from "./address-changes";

const locked = {
  stripe: { baseAddress: "/stripe", routes: [1, 2, 3] },
  "basic-auth": { baseAddress: "/auth", routes: [1, 2] },
  plain: { routes: [1] },
  quiet: { baseAddress: "/quiet", routes: [] },
};
const nameOf = (slug: string) => slug.toUpperCase();

describe("the addresses that change when the runtime is rewritten (#1977)", () => {
  it("lists, for each extension with routes, its address before and under the prefix", () => {
    expect(addressChanges(locked, { prefix: "/api", rewritten: true, nameOf })).toEqual([
      { extension: "STRIPE", routes: 3, before: "/stripe", after: "/api/stripe" },
      { extension: "BASIC-AUTH", routes: 2, before: "/auth", after: "/api/auth" },
      { extension: "PLAIN", routes: 1, before: "/", after: "/api" },
    ]);
  });

  it("says nothing without a prefix, nor when the runtime stays as it is", () => {
    expect(addressChanges(locked, { prefix: null, rewritten: true, nameOf })).toEqual([]);
    expect(addressChanges(locked, { prefix: "/api", rewritten: false, nameOf })).toEqual([]);
  });

  it("leaves out the extension this operation adds", () => {
    expect(
      addressChanges(locked, { prefix: "/api", rewritten: true, except: ["stripe"], nameOf }).map(
        (change) => change.extension,
      ),
    ).toEqual(["BASIC-AUTH", "PLAIN"]);
  });
});
