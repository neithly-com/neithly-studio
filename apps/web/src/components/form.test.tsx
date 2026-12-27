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
        problem: "hidden_stats_limit",
        message: "The project hides 20 workflows already",
        values: { max: 20 },
      },
    });
    expect(errorMessage(refused)).toBe(
      "Un projet cache 20 workflows de ses statistiques au plus, et celui-ci a atteint cette limite.",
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
