import type { OutlineNode } from "@repo/element-index";
import { expect, test } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import "../../styles.css";
import { type NodeProblem, ProblemMark, ProblemsContext } from "./problem-mark";

const code: OutlineNode = { kind: "code", at: { from: 10, to: 40, line: 1, endLine: 1 } };
const group: OutlineNode = {
  kind: "try",
  at: { from: 0, to: 100, line: 1, endLine: 1 },
  try: [],
  catch: [],
  finally: [],
};
const problem = (severity: "error" | "warning", from: number): NodeProblem => ({
  key: "problem.unknown",
  message: `A ${severity} here`,
  severity,
  at: { from, to: from + 1 },
});

function shown(node: OutlineNode, problems: NodeProblem[]) {
  return render(
    <ProblemsContext value={problems}>
      <ProblemMark node={node} />
    </ProblemsContext>,
  );
}

test("(#509) a part with an error carries a mark named for it", async () => {
  await shown(code, [problem("error", 20)]);
  await expect.element(page.getByRole("img", { name: "Erreur : A error here" })).toBeVisible();
});

test("(#509) a part with only a warning carries a warning mark", async () => {
  await shown(code, [problem("warning", 20)]);
  await expect
    .element(page.getByRole("img", { name: "Avertissement : A warning here" }))
    .toBeVisible();
});

test("(#509) an error comes before a warning on the same part", async () => {
  await shown(code, [problem("warning", 15), problem("error", 30)]);
  await expect.element(page.getByRole("img", { name: /^Erreur/ })).toBeVisible();
  await expect.element(page.getByRole("img", { name: /^Avertissement/ })).not.toBeInTheDocument();
});

test("(#509) a part with no problem in it has no mark", async () => {
  await shown(code, [problem("error", 70)]);
  await expect.element(page.getByRole("img")).not.toBeInTheDocument();
});

const loop: OutlineNode = { kind: "for", at: group.at, over: "input.lines", body: [code] };

test.each([group, loop])(
  "(#509) a block has no mark for what is in its parts: $kind",
  async (block) => {
    await shown(block, [problem("error", 20)]);
    await expect.element(page.getByRole("img")).not.toBeInTheDocument();
  },
);
