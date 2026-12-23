import "../../styles.css";
import { describe, expect, it, vi } from "vitest";
import { render } from "vitest-browser-react";

import { familyOf, TypeBadge } from "#src/components/ui/type-badge";

describe("the type of a value", () => {
  it("tells the family of a type as the code, a union, a list or Postgres writes it", () => {
    expect(familyOf("string")).toBe("text");
    expect(familyOf("string | null")).toBe("text");
    expect(familyOf("Line[]")).toBe("list");
    expect(familyOf("uuid")).toBe("uuid");
    expect(familyOf("timestamp with time zone")).toBe("moment");
    expect(familyOf("character varying")).toBe("text");
    expect(familyOf("integer")).toBe("number");
    expect(familyOf("string | number")).toBe("object");
    expect(familyOf("Input")).toBe("object");
  });

  it("is a button to the definition of a named type, and plain text for a base type", async () => {
    const onOpen = vi.fn();
    const screen = await render(
      <div>
        <TypeBadge type="Order" onOpen={onOpen} />
        <TypeBadge type="string" />
      </div>,
    );
    await screen.getByRole("button", { name: "Order" }).click();
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button").elements()).toHaveLength(1);
    await expect.element(screen.getByText("string")).toBeVisible();
  });

  it("keeps its name when it shows the icon alone", async () => {
    const screen = await render(<TypeBadge type="date" iconOnly />);
    await expect.element(screen.getByRole("img", { name: "date" })).toBeVisible();
    expect(screen.container.querySelector("[title]")).toBeNull();
    expect(screen.container.textContent).toBe("");
  });

  it("draws the icon at the size of the text, the name on the line of what precedes it", async () => {
    const screen = await render(
      <div className="flex items-baseline font-mono text-xs">
        <span>email:</span>
        <TypeBadge type="text" />
      </div>,
    );
    const field = screen.getByText("email:").element().getBoundingClientRect();
    const name = screen.getByText("text", { exact: true }).element().getBoundingClientRect();
    expect(Math.abs(name.top - field.top)).toBeLessThan(1);
    // The console's root is not 16 px: the size of the text is read, not written here.
    const size = parseFloat(getComputedStyle(screen.getByText("email:").element()).fontSize);
    expect(screen.container.querySelector("svg")?.getBoundingClientRect().height).toBe(size);
  });
});
