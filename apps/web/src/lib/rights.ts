import { useQuery } from "@tanstack/react-query";

import { getReadSessionQueryOptions, useReadSession } from "#src/api/generated/api";

/**
 * Whether the viewer may create a project (ADR 0066): the admins, and whoever opens a tool that has
 * no account yet, as the API accepts it.
 */
export function useCanCreateProjects() {
  return useIsAdmin();
}

/**
 * Whether the viewer is an admin, or opens a tool that has no account yet: what only an admin does
 * (ADR 0039) is theirs, as the API accepts it.
 */
export function useIsAdmin() {
  const account = useReadSession().data?.account;
  return !account || account.role === "admin";
}

/**
 * Whether the viewer may write: all but a reader, whom the API refuses every write. A page shows a
 * reader what it holds and none of what changes it (`docs/dev/interface.md`).
 *
 * It only looks at the session `SessionGate` keeps, and never asks for it: a page has dozens of
 * places that call this, and each would read the session again as it shows.
 */
export function useCanWrite() {
  const { data } = useQuery(getReadSessionQueryOptions({ query: { enabled: false } }));
  return data?.account?.role !== "reader";
}

/**
 * Whether the viewer may do what only an admin does, such as importing an extension, which every
 * project of the tool gets. As `useCanWrite`, it only looks at the session already read; whoever
 * opens a tool that has no account yet may, as the API accepts it.
 */
export function useIsAdmin() {
  const { data } = useQuery(getReadSessionQueryOptions({ query: { enabled: false } }));
  const account = data?.account;
  return !account || account.role === "admin";
}
