import { describe, expect, it } from "vitest";

import { errorMessage } from "#src/components/form";

describe("errorMessage", () => {
  it("says a failed fetch as the forms do, not as the browser does", () => {
    expect(errorMessage(new TypeError("Failed to fetch"))).toBe(
      "Le serveur ne répond pas : réessayez.",
    );
  });

  it("says a refusal of the API by its code, in the language of the console", () => {
    const refused = Object.assign(new Error(), {
      status: 409,
      info: {
        problem: "applications_limit",
        message: "The project has 20 applications already",
        values: { max: 20 },
      },
    });
    expect(errorMessage(refused)).toBe(
      "Un projet compte 20 applications au plus, et celui-ci les a atteintes.",
    );
  });

  it("says the origin refusal of a passkey as a French sentence, not the English one", () => {
    const refused = Object.assign(new Error(), {
      status: 400,
      info: {
        problem: "origin_mismatch",
        message: "Passkeys need the page of the tool: its origin did not match",
      },
    });
    expect(errorMessage(refused)).toMatch(/^Une clé d'accès se fait depuis la page de l'outil/);
  });

  it("keeps the message of a refusal that has no code", () => {
    const refused = Object.assign(new Error(), { status: 400, info: { message: "Not a code" } });
    expect(errorMessage(refused)).toBe("Not a code");
  });
});
