import "../../styles.css";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { useChartTheme } from "#src/components/charts/chart";

function Series() {
  const theme = useChartTheme();
  return <output>{[theme.foreground, ...theme.series].join("|")}</output>;
}

describe("the colours of a chart", () => {
  it("gives the lines that tell series apart a colour each, none of the text", async () => {
    const screen = await render(<Series />);
    const [foreground, ...series] = screen.getByRole("status").element().textContent!.split("|");
    expect(series.length).toBeGreaterThanOrEqual(3);
    expect(new Set(series).size).toBe(series.length);
    expect(series).not.toContain(foreground);
    expect(series.every((color) => color !== "")).toBe(true);
  });
});
