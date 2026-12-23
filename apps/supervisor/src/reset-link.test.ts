import { describe, expect, it } from "vitest";

import { addressOf } from "./reset-link";

describe("addressOf", () => {
  const path = "/password-resets/abc";

  it("opens the domain of the site over https", () => {
    expect(addressOf({ SITE_ADDRESS: "tool.example.com" }, path)).toBe(
      "https://tool.example.com/password-resets/abc",
    );
  });

  it("keeps the scheme an address gives, and takes the first of a list", () => {
    expect(addressOf({ SITE_ADDRESS: "http://tool.lan/, other.lan" }, path)).toBe(
      "http://tool.lan/password-resets/abc",
    );
  });

  it("leaves the name to fill in when the tool has no domain", () => {
    expect(addressOf({}, path)).toBe("http://<the address of your tool>/password-resets/abc");
  });
});
