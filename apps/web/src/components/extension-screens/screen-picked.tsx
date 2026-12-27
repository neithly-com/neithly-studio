import type { PickedRows } from "@repo/extensions/screens";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";

import type { Where } from "#src/components/extension-screens/document-field";
import { useResolvedRows } from "#src/components/extension-screens/picked-rows";

/**
 * What a `picker` of a screen holds (ADR 0090): a row looked at is not a setting, so it is written
 * in no document. It is kept in the address of the page, under the name of the picker, so that a
 * link or a reload brings it back, and the components that name it read it here.
 */
interface Picked {
  /** Where each picker of the screen looks its rows up, by its name. */
  pickers: Readonly<Record<string, PickedRows>>;
  values: Readonly<Record<string, string>>;
  set: (name: string, value: string) => void;
}

const PickedContext = createContext<Picked | undefined>(undefined);

export function useHasPicked() {
  return useContext(PickedContext) !== undefined;
}

/** What the address holds, for the names asked: read once, when the screen opens. */
function fromAddress() {
  const found: Record<string, string> = {};
  for (const [name, value] of new URLSearchParams(window.location.search)) found[name] = value;
  return found;
}

export function PickedProvider({
  children,
  pickers = {},
}: {
  children: ReactNode;
  pickers?: Picked["pickers"];
}) {
  const [values, setValues] = useState(fromAddress);
  const set = useCallback((name: string, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    // The router is left alone: only the query of the address changes, the other keys stay.
    const url = new URL(window.location.href);
    if (value === "") url.searchParams.delete(name);
    else url.searchParams.set(name, value);
    window.history.replaceState(window.history.state, "", url);
  }, []);
  const context = useMemo(() => ({ pickers, values, set }), [pickers, values, set]);
  return <PickedContext.Provider value={context}>{children}</PickedContext.Provider>;
}

/** The value of a picker by its name, and how to change it; the empty text when none is chosen. */
export function usePicked(name: string | undefined): [string, (value: string) => void] {
  const context = useContext(PickedContext);
  const value = name === undefined ? "" : (context?.values[name] ?? "");
  const set = useCallback(
    (next: string) => name !== undefined && context?.set(name, next),
    [context, name],
  );
  return [value, set];
}

/** Where the picker of this name looks its rows up (its table and the column of its value). */
export function usePickerRows(name: string | undefined, where: Where) {
  const context = useContext(PickedContext);
  return useResolvedRows(name === undefined ? undefined : context?.pickers[name], where);
}

/** The pickers of a body, nested ones included, by name. */
export function pickersOf(body: readonly unknown[]): Picked["pickers"] {
  const found: Record<string, PickedRows> = {};
  for (const component of body) {
    if (typeof component !== "object" || component === null) continue;
    const one = component as {
      type?: string;
      name?: string;
      rows?: PickedRows;
      children?: unknown;
    };
    if (one.type === "picker" && one.name !== undefined && one.rows) {
      found[one.name] = one.rows;
    }
    if (Array.isArray(one.children)) Object.assign(found, pickersOf(one.children));
  }
  return found;
}
