import "#src/styles.css";
import { expect, it } from "vitest";
import { render } from "vitest-browser-react";

import type { ExtensionPreview } from "#src/api/generated/api.schemas";
import { useBringsOf } from "#src/components/extensions/what-it-brings";
import { FoldList } from "#src/components/fold-list";
import { showLanguage } from "#src/i18n/i18n";
import { emptyPreview } from "#src/test-preview";

function Brings({ preview }: { preview: ExtensionPreview }) {
  return <FoldList groups={useBringsOf()(preview)} />;
}

it("says the workflows a module brings, what starts each, and which starts by itself", async () => {
  await showLanguage("fr");
  const at = (file: string, label: string, cron: string, timezone: string) => ({
    file,
    label,
    extension: null,
    event: null,
    schedule: { cron, timezone },
    added: true,
    drawn: null,
  });
  const preview = {
    ...emptyPreview,
    events: [{ file: "src/payment-received.event.ts", label: "Payment received", extension: null }],
    workflows: [
      {
        file: "src/thank-customer.workflow.ts",
        label: "Thank the customer",
        extension: "Stripe",
        event: "Payment received",
        schedule: null,
        added: true,
        drawn: null,
      },
      at("src/retry.workflow.ts", "Retry the failed payments", "0 8 * * *", "UTC"),
      at("src/sweep.workflow.ts", "Sweep", "*/12 * * * *", "Europe/Paris"),
    ],
  };
  const screen = await render(<Brings preview={preview} />);

  const row = (name: string) => screen.getByRole("listitem").filter({ hasText: name }).last();
  const thank = row("Thank the customer");
  await expect.element(thank.getByText("À chaque « Payment received »")).toBeVisible();
  // It comes with another extension, whose name it says.
  await expect.element(thank.getByText("Thank the customer (Stripe)")).toBeVisible();
  await expect.element(thank.getByText("Démarre tout seul")).not.toBeInTheDocument();
  for (const [name, time] of [
    ["Retry the failed payments", "Chaque jour à 08:00, heure UTC."],
    ["Sweep", "Toutes les 12 minutes, heure de Paris."],
  ] as const) {
    await expect.element(row(name).getByText(time)).toBeVisible();
    await expect.element(row(name).getByText("Démarre tout seul")).toBeVisible();
  }
  await expect.element(screen.getByText("Événements", { exact: true })).toBeVisible();
  await screen.getByText("Retry the failed payments").hover();
  await expect.element(screen.getByText("Défini dans src/retry.workflow.ts")).toBeVisible();
});
