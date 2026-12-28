import "../../styles.css";
import { Package } from "lucide-react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { Tag } from "#src/components/ui/tag";
import { Tooltip } from "#src/components/ui/tooltip";
import { ValueChip } from "#src/components/ui/value-chip";

describe("a tag", () => {
  it("is read, never pressed: no button, no link, no handler", async () => {
    const screen = await render(<Tag>missing</Tag>);
    expect(screen.getByRole("button").elements()).toHaveLength(0);
    expect(screen.getByRole("link").elements()).toHaveLength(0);
  });

  it("has one height, whatever its tone, its font or its icon", async () => {
    const screen = await render(
      <div>
        <Tag>a</Tag>
        <Tag tone="info">b</Tag>
        <Tag tone="success">c</Tag>
        <Tag tone="warning">d</Tag>
        <Tag tone="danger">e</Tag>
        <Tag tone="primary" mono icon={Package}>
          f
        </Tag>
        <Tag tone="production">g</Tag>
        <ValueChip>h</ValueChip>
      </div>,
    );
    const heights = screen
      .getByText(/^[a-h]$/)
      .elements()
      .map((el) => Math.round((el.parentElement?.getBoundingClientRect().height ?? 0) * 10));
    expect(new Set(heights).size).toBe(1);
    // A 15 px root: a 1.25 rem line and a 1 px border on each side.
    expect(heights[0]).toBeGreaterThan(200);
    expect(heights[0]).toBeLessThan(215);
  });

  it("sets its text as the native title, unless noTitle says a Tooltip holds it", async () => {
    const screen = await render(
      <div>
        <Tag>plain</Tag>
        <Tag noTitle>wrapped</Tag>
      </div>,
    );
    expect(screen.getByText("plain").element().getAttribute("title")).toBe("plain");
    expect(screen.getByText("wrapped").element().hasAttribute("title")).toBe(false);
  });

  it("passes its other span props on, so that a Tooltip can wrap it", async () => {
    const screen = await render(
      <Tooltip content="Environment prod">
        <Tag tone="production">PROD</Tag>
      </Tooltip>,
    );
    await screen.getByText("PROD").hover();
    await expect.element(screen.getByText("Environment prod")).toBeVisible();
  });

  it("draws mono for what comes from the code, and a tint for a tone", async () => {
    const screen = await render(
      <div>
        <Tag mono>apps/api</Tag>
        <Tag tone="danger">missing</Tag>
      </div>,
    );
    const mono = screen.getByText("apps/api").element().parentElement;
    const tinted = screen.getByText("missing").element().parentElement;
    if (!mono || !tinted) throw new Error("tags not drawn");
    expect(getComputedStyle(mono).fontFamily).toContain("mono");
    expect(getComputedStyle(tinted).fontFamily).not.toBe(getComputedStyle(mono).fontFamily);
    expect(getComputedStyle(tinted).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  });

  it("takes a palette for the colour of an extension, on the same height as a tone", async () => {
    const screen = await render(
      <div>
        <Tag tone="info">state</Tag>
        <Tag palette={{ tint: "bg-red-500/15", text: "text-red-700" }}>extension</Tag>
      </div>,
    );
    const tone = screen.getByText("state").element().parentElement;
    const palette = screen.getByText("extension").element().parentElement;
    if (!tone || !palette) throw new Error("tags not drawn");
    expect(palette.getBoundingClientRect().height).toBe(tone.getBoundingClientRect().height);
    expect(getComputedStyle(palette).backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
  });

  it("cuts a long text and keeps its whole value", async () => {
    const long = "a-very-long-identifier-".repeat(8);
    const screen = await render(
      <div style={{ width: 120 }}>
        <Tag mono>{long}</Tag>
      </div>,
    );
    const text = screen.getByText(long).element();
    expect(text.getAttribute("title")).toBe(long);
    expect(text.scrollWidth).toBeGreaterThan(text.clientWidth);
    expect(text.parentElement?.getBoundingClientRect().width).toBeLessThanOrEqual(120);
  });

  it("draws a 65 % border on the five state tones, and leaves neutral and primary as they were", async () => {
    const tones = ["info", "success", "warning", "danger", "production"] as const;
    const screen = await render(
      <div>
        {tones.map((tone) => (
          <Tag key={tone} tone={tone}>
            {tone}
          </Tag>
        ))}
        <Tag tone="neutral">neutral</Tag>
        <Tag tone="primary">primary</Tag>
      </div>,
    );
    const classOf = (name: string) =>
      screen.getByText(name).element().parentElement?.className ?? "";
    for (const tone of tones) {
      expect(classOf(tone)).toMatch(/border-\S+\/65(\s|$)/);
      expect(classOf(tone)).not.toContain("/35");
    }
    expect(classOf("neutral")).not.toContain("border-");
    expect(classOf("primary")).toContain("border-primary/60");
  });
});
