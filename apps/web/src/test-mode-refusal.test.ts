import { describe, expect, it } from "vitest";

import { testFailure } from "#src/lib/runs/test-mode";

describe("what a refusal of the test mode says", () => {
  const forbidden = (message: string) =>
    Object.assign(new Error(message), { status: 403, info: { message } });

  it("says a Dev the tool found protected is, though the console still showed it open", () => {
    const error = forbidden(
      "This environment is protected: the test mode, which starts runs, calls its routes and resets its data, does not run here",
    );
    expect(testFailure(error, undefined, { name: "Dev", local: false }, "")).toBe(
      "Dev est protégé : le mode test, qui lance des runs et remet sa base à zéro, n'y tourne pas. Choisissez Local, ou retirez sa protection.",
    );
  });

  it("says Staging and Production have none, as before", () => {
    const error = forbidden(
      "The test mode runs on Local and Dev only: an app deployed by its developer is tested there itself",
    );
    expect(testFailure(error, undefined, { name: "Staging", local: false }, "")).toBe(
      "Staging n'a pas de mode test : on teste l'application déployée elle-même. Choisissez Local ou Dev.",
    );
  });
});
