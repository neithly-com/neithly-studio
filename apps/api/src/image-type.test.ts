import { expect, it } from "vitest";

import { imageTypeOf } from "#src/image-type";

it("reads the type of an image from its first bytes, and of nothing else", () => {
  const of = (...bytes: (number | string)[]) =>
    imageTypeOf(
      Buffer.concat(bytes.map((each) => Buffer.from(typeof each === "string" ? each : [each]))),
    );
  expect(of(0x89, "PNG\r\n", 0x1a, "\n")).toBe("image/png");
  expect(of(0xff, 0xd8, 0xff, 0xe0)).toBe("image/jpeg");
  expect(of("GIF89a")).toBe("image/gif");
  expect(of("RIFF", "0000", "WEBP")).toBe("image/webp");
  expect(of(0x89, "PNG")).toBeUndefined();
  expect(of("<svg></svg>")).toBeUndefined();
});
