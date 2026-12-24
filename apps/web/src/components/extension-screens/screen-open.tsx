import { createContext, type ReactNode, useContext, useMemo, useState } from "react";

import type { Vars } from "#src/components/extension-screens/document-field";

/** What a screen has opened: a dialog or a drawer by its `id`, the vars it was opened with. */
export interface Opened {
  id: string;
  /** The card or the row it was opened from, for the paths in its body (`{node}`). */
  vars: Vars;
  /** What the tool does when the dialog is confirmed with `remove-node`. */
  removeNode?: () => void;
}

interface Opener {
  opened: Opened | undefined;
  open: (opened: Opened) => void;
  close: () => void;
}

const OpenContext = createContext<Opener | undefined>(undefined);

/** One per screen: a button, a menu or a tree card opens a dialog or a drawer of the same screen. */
export function OpenProvider({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<Opened>();
  const value = useMemo(
    () => ({ opened, open: setOpened, close: () => setOpened(undefined) }),
    [opened],
  );
  return <OpenContext.Provider value={value}>{children}</OpenContext.Provider>;
}

const NOTHING: Opener = { opened: undefined, open: () => undefined, close: () => undefined };

export const useOpener = () => useContext(OpenContext) ?? NOTHING;

/** Whether a place for dialogs and drawers is already there: only the screen's own body makes one. */
export const useHasOpener = () => useContext(OpenContext) !== undefined;
