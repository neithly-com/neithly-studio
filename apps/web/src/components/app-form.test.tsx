import { describe, expect, it } from "vitest";
import { render } from "vitest-browser-react";

import { useAppForm } from "#src/components/app-form";

/** A form whose server refuses, as the generated client throws: a status, its body in `info`. */
function RefusedForm({ info }: { info?: unknown }) {
  const form = useAppForm({
    defaultValues: {},
    onSubmit: async () => {
      throw Object.assign(new Error(), { status: 415, info });
    },
  });
  return (
    <form.AppForm>
      <form.Form>
        <form.SubmitButton>Send</form.SubmitButton>
      </form.Form>
    </form.AppForm>
  );
}

function NameForm() {
  const form = useAppForm({ defaultValues: { name: "" } });
  return (
    <form.AppField name="name">{(field) => <field.TextField required label="Nom" />}</form.AppField>
  );
}

describe("a form", () => {
  it("wears the Required tag on a field that must be given", async () => {
    const screen = await render(<NameForm />);
    await expect.element(screen.getByText("Obligatoire")).toBeVisible();
    await expect.element(screen.getByRole("textbox", { name: "Nom" })).toBeRequired();
  });

  it("says the status of a refusal that has no message", async () => {
    const screen = await render(<RefusedForm />);
    await screen.getByRole("button", { name: "Send" }).click();
    await expect.element(screen.getByRole("alert")).toHaveTextContent("Le serveur a répondu 415.");
  });

  it("says the message of the API, which the generated client keeps aside", async () => {
    const screen = await render(
      <RefusedForm info={{ message: "This type of file is not accepted" }} />,
    );
    await screen.getByRole("button", { name: "Send" }).click();
    await expect
      .element(screen.getByRole("alert"))
      .toHaveTextContent("This type of file is not accepted");
  });
});
