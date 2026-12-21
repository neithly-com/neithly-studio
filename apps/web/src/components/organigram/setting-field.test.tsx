import { expect, test } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import "../../styles.css";
import "#src/i18n/i18n";

import { SettingField } from "./part-settings";

const field = (value: string) => (
  <SettingField label="Message" value={value} disabled={false} onCommit={async () => undefined} />
);

// The code read again after a write must not give a field back its old text, while it is typed in
// (the flaky G3 test of the messages of a rule).
test("keeps what is being typed when the code is read again with what was written before", async () => {
  const screen = await render(field("Un jour ouvré"));
  const input = page.getByRole("textbox", { name: "Message" });
  await input.fill("");
  await screen.rerender(field("Un jour de semaine"));
  await expect.element(input).toHaveValue("");
});

test("takes what the code says when nothing was typed", async () => {
  const screen = await render(field("Un jour ouvré"));
  await screen.rerender(field("Un jour de semaine"));
  await expect
    .element(page.getByRole("textbox", { name: "Message" }))
    .toHaveValue("Un jour de semaine");
});
