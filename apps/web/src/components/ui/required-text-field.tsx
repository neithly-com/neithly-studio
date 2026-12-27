import type { ComponentProps } from "react";

import { Field, FieldError } from "#src/components/ui/field";
import { Input } from "#src/components/ui/input";
import { RequiredLabel } from "#src/components/ui/required-label";

/**
 * A text field that must be given, as a window that creates asks it: its label with the Required
 * tag, and what is wrong with it said once under it, the label and the ring turning red
 * (`docs/dev/interface.md`, windows that create). `error` is set only once something was typed or
 * sent.
 */
export function RequiredTextField({
  id,
  label,
  error,
  ...input
}: { id: string; label: string; error?: string | undefined } & Omit<
  ComponentProps<typeof Input>,
  "id" | "required" | "aria-invalid" | "aria-describedby"
>) {
  const invalid = error !== undefined;
  return (
    <Field data-invalid={invalid || undefined}>
      <RequiredLabel htmlFor={id}>{label}</RequiredLabel>
      <Input
        id={id}
        required
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-error` : undefined}
        {...input}
      />
      {invalid && <FieldError id={`${id}-error`}>{error}</FieldError>}
    </Field>
  );
}
