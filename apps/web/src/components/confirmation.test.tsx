import "../styles.css";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { Consequence } from "#src/components/confirmation";

describe("a block of consequences of a confirmation dialog", () => {
  it("draws several lines as a list and a single one as plain text", async () => {
    const screen = await render(
      <>
        <Consequence tone="lost" title="Lost">
          {["one", "two"]}
        </Consequence>
        <Consequence tone="kept">stays</Consequence>
      </>,
    );
    expect(screen.getByRole("listitem").elements()).toHaveLength(2);
    await expect.element(screen.getByText("stays")).toBeVisible();
  });

  it("names its region and keeps a single line a list when it is labelled", async () => {
    const screen = await render(
      <Consequence tone="warning" label="Still named">
        only
      </Consequence>,
    );
    await expect
      .element(screen.getByRole("region", { name: "Still named" }).getByRole("listitem"))
      .toBeVisible();
  });

  it("says a block that must be read before going on as an alert", async () => {
    const screen = await render(
      <Consequence tone="lost" alert>
        three runs go on
      </Consequence>,
    );
    await expect.element(screen.getByRole("alert")).toHaveTextContent("three runs go on");
  });
});
