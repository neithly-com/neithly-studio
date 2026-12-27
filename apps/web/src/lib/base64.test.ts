import { expect, it } from "vitest";

import { toBase64 } from "#src/lib/base64";

it("writes bytes in base64, whatever their number", () => {
  expect(toBase64(new Uint8Array([104, 105]))).toBe("aGk=");
  expect(atob(toBase64(new Uint8Array(200_000).fill(65)))).toHaveLength(200_000);
});
