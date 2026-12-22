import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { AnsiText } from "#src/components/ansi-text";

describe("the output of a command in its colours (R63)", () => {
  it("colours what the terminal coloured and shows no escape", async () => {
    const screen = await render(
      <pre>
        <AnsiText text={"\u001b[32m✓\u001b[39m built \u001b[31mfailed\u001b[0m"} />
      </pre>,
    );
    const ok = screen.getByText("✓").element();
    const failed = screen.getByText("failed").element();

    expect(screen.container.textContent).toBe("✓ built failed");
    expect(ok.className).toContain("text-status-completed");
    expect(failed.className).toContain("text-status-failed");
  });
});
