import { describe, expect, it } from "vitest";

import { setting } from "#src/main";

describe("a setting of before the rename to Neithly Studio", () => {
  it("is still read, and gives way to the new name", () => {
    const OLD_env = { NOCODE_URL: "https://old.example.com" };
    expect(setting(OLD_env, "URL")).toBe("https://old.example.com");
    expect(setting({ ...OLD_env, NEITHLY_STUDIO_URL: "https://new.example.com" }, "URL")).toBe(
      "https://new.example.com",
    );
    expect(setting({}, "URL")).toBeUndefined();
  });
});
