import { describe, expect, it } from "vitest";

import { decideNavigation, parseAddress } from "#src/address";

describe("parseAddress", () => {
  it.each([
    ["http://localhost:8080", "http://localhost:8080"],
    ["https://tool.example.com/", "https://tool.example.com"],
    ["  https://tool.example.com/projects?x=1#y  ", "https://tool.example.com"],
    ["tool.example.com", "https://tool.example.com"],
    ["localhost:8080", "http://localhost:8080"],
    ["127.0.0.1:8080", "http://127.0.0.1:8080"],
    ["[::1]:8080", "http://[::1]:8080"],
  ])("makes %j the origin %j", (input, origin) => {
    expect(parseAddress(input)).toBe(origin);
  });

  it.each([
    "",
    "   ",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "ftp://tool.example.com",
    "https://user:secret@tool.example.com",
    "https://",
    "not an address",
  ])("refuses %j", (input) => {
    expect(parseAddress(input)).toBeUndefined();
  });
});

describe("decideNavigation", () => {
  const origin = "http://localhost:8080";
  const connectPage = "file:///opt/app/dist/connect/connect.html";

  it("keeps the console and the page of the address in the window", () => {
    expect(decideNavigation("http://localhost:8080/projects/1", origin, connectPage)).toBe("allow");
    expect(decideNavigation(`${connectPage}?failed=x`, origin, connectPage)).toBe("allow");
  });

  it("sends another website to the browser of the machine", () => {
    expect(decideNavigation("https://github.com/neithly-com", origin, connectPage)).toBe(
      "external",
    );
    // Same host, other port: another origin, another program.
    expect(decideNavigation("http://localhost:9000/", origin, connectPage)).toBe("external");
  });

  it("blocks what is neither the web nor the page of the address", () => {
    expect(decideNavigation("file:///etc/passwd", origin, connectPage)).toBe("block");
    expect(decideNavigation("javascript:alert(1)", origin, connectPage)).toBe("block");
    expect(decideNavigation("nonsense", origin, connectPage)).toBe("block");
  });
});
