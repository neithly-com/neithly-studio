import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import {
  JobStatusIcon,
  RunStatusIcon,
  RunStatusLabel,
  RunStatusPill,
  StepStatusIcon,
} from "#src/components/status";

describe("a status the console does not know", () => {
  // A step status is any string the project sends: one may name a member of every object.
  it.each(["constructor", "__proto__", "valueOf", "hasOwnProperty", "toString"])(
    "reads as itself, « %s », instead of breaking the page",
    async (status) => {
      const screen = await render(
        <>
          <StepStatusIcon status={status} />
          <RunStatusLabel status={status} />
          <RunStatusPill status={status} />
        </>,
      );

      await expect.element(screen.getByRole("img", { name: status })).toBeVisible();
      expect(screen.getByText(status, { exact: true }).elements()).toHaveLength(2);
    },
  );
});

describe("the icon of a job of the tool", () => {
  // A deployment, the checks and the tests show what a run of the same outcome shows.
  it.each([
    ["running", "running"],
    ["passed", "completed"],
    ["failed", "failed"],
    ["held", "paused"],
    ["none", "pending"],
  ] as const)("shows %s as the run status %s does", async (state, status) => {
    const screen = await render(
      <>
        <span data-testid="job">
          <JobStatusIcon state={state} />
        </span>
        <span data-testid="run">
          <RunStatusIcon status={status} live={state === "running"} />
        </span>
      </>,
    );
    const icon = (id: string) => screen.getByTestId(id).element().querySelector("svg")!;
    expect(icon("job").getAttribute("class")).toBe(icon("run").getAttribute("class"));
    expect(icon("job").innerHTML).toBe(icon("run").innerHTML);
  });
});
