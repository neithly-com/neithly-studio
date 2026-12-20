import { useState } from "react";
import { afterEach, expect, test, vi } from "vitest";
import { render } from "vitest-browser-react";
import { page } from "vitest/browser";

import "#src/styles.css";
import { Toasts } from "#src/components/ui/toasts";
import { TOAST_MS, useToast } from "#src/lib/toasts";

function Saying({ tone }: { tone?: "info" | "error" }) {
  const [text, setText] = useState<string | undefined>("Fichier déplacé.");
  useToast(
    "test",
    text === undefined
      ? undefined
      : {
          text,
          ...(tone ? { tone } : {}),
          closeLabel: "Fermer l'avis",
          onClose: () => setText(undefined),
          action: { label: "Annuler", onClick: () => setText("Annulé.") },
        },
  );
  return <Toasts />;
}

afterEach(() => {
  vi.useRealTimers();
});

test("shows what was said at the bottom right, with its action and a close button", async () => {
  await render(<Saying />);
  const toast = page.getByRole("status");
  await expect.element(toast).toHaveTextContent("Fichier déplacé.");
  const box = toast.element().getBoundingClientRect();
  expect(box.right).toBeGreaterThan(window.innerWidth - 40);
  expect(box.bottom).toBeGreaterThan(window.innerHeight - 40);
  await page.getByRole("button", { name: "Annuler" }).click();
  await expect.element(page.getByRole("status")).toHaveTextContent("Annulé.");
  await page.getByRole("button", { name: "Fermer l'avis" }).click();
  await expect.element(page.getByRole("status")).not.toBeInTheDocument();
});

test("closes by itself, a failure later than the rest, and reads a failure at once", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  await render(<Saying tone="error" />);
  await expect.element(page.getByRole("alert")).toHaveTextContent("Fichier déplacé.");
  vi.advanceTimersByTime(TOAST_MS.info + 100);
  await expect.element(page.getByRole("alert")).toBeInTheDocument();
  vi.advanceTimersByTime(TOAST_MS.error);
  await expect.element(page.getByRole("alert")).not.toBeInTheDocument();
});
