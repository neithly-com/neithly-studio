import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { Avatar, initialsOf } from "#src/components/accounts/avatar";

describe("the avatar", () => {
  it("takes the first letters of the first and last word of a name", () => {
    expect(initialsOf("Ada Lovelace")).toBe("AL");
    expect(initialsOf("  grace  brewster murray hopper ")).toBe("GH");
    expect(initialsOf("Ada")).toBe("A");
    expect(initialsOf("  ")).toBe("");
  });

  it("draws the initials with no image, and the image when there is one", async () => {
    const without = await render(<Avatar name="Ada Lovelace" url={null} />);
    expect(without.container.textContent).toBe("AL");
    expect(without.container.querySelector("img")).toBeNull();
    const withImage = await render(<Avatar name="Ada Lovelace" url="/api/avatars/x?v=1" />);
    expect(withImage.container.querySelector("img")?.getAttribute("src")).toBe(
      "/api/avatars/x?v=1",
    );
  });
});
