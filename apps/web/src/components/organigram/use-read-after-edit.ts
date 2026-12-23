import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { MakeEdit } from "#src/components/organigram/part-settings";

/**
 * Edits that name a part of a list by its place in it (a condition of a `where`, a case of a
 * switch), and the wait that makes them safe. Once an edit has landed, the drawer still shows the
 * list as it was until the code is read again: the place of a button is that of the code before,
 * and a click then names whatever the code holds at that place by now (a removal one click after
 * another removed the condition after the one asked, or none, with a refusal said). `waiting` holds
 * the controls of the list from the edit landing until `shown`, the list as the drawer reads it,
 * is another one.
 */
export function useReadAfterEdit(shown: unknown, onEdit: MakeEdit) {
  const latest = useRef(shown);
  useLayoutEffect(() => {
    latest.current = shown;
  });
  const [unread, setUnread] = useState<{ list: unknown }>();
  if (unread !== undefined && unread.list !== shown) setUnread(undefined);
  useEffect(() => {
    if (unread === undefined) return;
    // An edit that changed nothing is never read again: not waited for longer than a read takes.
    const given = setTimeout(() => setUnread(undefined), 1500);
    return () => clearTimeout(given);
  }, [unread]);
  const send: MakeEdit = async (asked) => {
    const before = latest.current;
    const why = await onEdit(asked);
    // Read again already, by the time the edit answers: nothing to wait for.
    if (why === undefined && latest.current === before) setUnread({ list: before });
    return why;
  };
  return { waiting: unread !== undefined, send };
}
