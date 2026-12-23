import { cloneElement, isValidElement, type ReactNode, useId } from "react";

// The rows of the settings page: a section and its settings, which the version of the tool shares.

export function Section({ title, children }: { title: string; children: ReactNode }) {
  // The title has spaces: as an id, `aria-labelledby` would read it as a list of ids.
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-xl border bg-card">
      <h2 id={id} className="border-b px-4 py-2.5 text-sm font-semibold">
        {title}
      </h2>
      <div className="divide-y">{children}</div>
    </section>
  );
}

/**
 * A setting: its name and what it does, its control beside them when the row has room, under them
 * otherwise, as wide as the row on a phone. The choices of a control never wrap. The hint describes
 * the control (`aria-describedby`): a screen reader on it hears what it is for.
 */
export function Setting({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: ReactNode;
  /** The one control of the setting, which takes `aria-describedby`. */
  children: ReactNode;
}) {
  const hintId = useId();
  const control =
    hint && isValidElement<{ "aria-describedby"?: string }>(children)
      ? cloneElement(children, { "aria-describedby": hintId })
      : children;
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
      <div className="min-w-0 grow basis-48">
        <div className="text-sm font-medium">{label}</div>
        {hint && (
          <p id={hintId} className="text-xs text-muted-foreground">
            {hint}
          </p>
        )}
      </div>
      <div className="max-w-full shrink-0 max-sm:w-full max-sm:[&>[role=group]]:flex max-sm:[&>[role=group]>button]:flex-1">
        {control}
      </div>
    </div>
  );
}
