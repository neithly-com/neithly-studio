import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { ControllerField } from "#src/components/route-controller";

const SENTENCE = "Choisissez dans l'explorateur un dossier d'une application";

/** The field as « Nouvelle route » holds it in a folder outside any application: nothing to pick. */
function Outside({ choosing = true }: { choosing?: boolean }) {
  const [name, setName] = useState("");
  return (
    <ControllerField
      controllers={[]}
      unlisted={undefined}
      value=""
      making
      problem={SENTENCE}
      choosing={choosing}
      name={{ value: name, onChange: setName }}
      prefix={{ value: "", onChange: () => undefined }}
      folder={{ value: "apps", onChange: () => undefined }}
      onPick={() => undefined}
    />
  );
}

describe("the controller field with no application to go in", () => {
  it("says what to choose as a plain hint on opening, not as an error", async () => {
    const screen = await render(<Outside />);
    await expect.element(screen.getByText(SENTENCE)).toBeVisible();
    expect(screen.getByRole("alert").elements()).toHaveLength(0);
    await expect.element(screen.getByRole("combobox", { name: "Contrôleur" })).not.toBeInvalid();
  });

  it("says it as the error once the field is touched", async () => {
    const screen = await render(<Outside />);
    await screen.getByLabelText("Nom du fichier").fill("refunds");
    await expect.element(screen.getByRole("alert")).toHaveTextContent(SENTENCE);
  });

  it("keeps any other problem an error at once", async () => {
    const screen = await render(<Outside choosing={false} />);
    await expect.element(screen.getByRole("alert")).toHaveTextContent(SENTENCE);
  });
});
