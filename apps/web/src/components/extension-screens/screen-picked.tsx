import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";

/**
 * What a `picker` of a screen holds (ADR 0090): a row looked at is not a setting, so it is written
 * in no document. It is kept in the address of the page, under the name of the picker, so that a
 * link or a reload brings it back, and the components that name it read it here.
 */
interface Picked {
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

export function PickedProvider({ children }: { children: ReactNode }) {
  const [values, setValues] = useState(fromAddress);
  const set = useCallback((name: string, value: string) => {
    setValues((current) => ({ ...current, [name]: value }));
    // The router is left alone: only the query of the address changes, the other keys stay.
    const url = new URL(window.location.href);
    if (value === "") url.searchParams.delete(name);
    else url.searchParams.set(name, value);
    window.history.replaceState(window.history.state, "", url);
  }, []);
  const context = useMemo(() => ({ values, set }), [values, set]);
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
