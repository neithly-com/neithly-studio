import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { AddressChanges } from "#src/components/extensions/address-changes";

describe("the warning of addresses that change (#1977)", () => {
  it("shows nothing when no extension changes its address (mockup 08)", async () => {
    const { container } = await render(<AddressChanges changes={[]} prefix="/api" />);
    expect(container.textContent).toBe("");
  });
});
