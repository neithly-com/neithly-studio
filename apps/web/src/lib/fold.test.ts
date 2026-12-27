import { expect, it } from "vitest";

import { fold } from "#src/lib/fold";

it("compares words without their accents and their case, and keeps the signs typed", () => {
  expect(fold("Écrit Église Expédier Ça")).toBe("ecrit eglise expedier ca");
  expect(fold("E\u0301chec")).toBe("echec");
  expect(fold("A^B `C` d_e-f")).toBe("a^b `c` d_e-f");
});
