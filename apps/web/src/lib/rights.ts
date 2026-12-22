import { useReadSession } from "#src/api/generated/api";

/**
 * Whether the viewer may create a project (ADR 0062): the admins, and whoever opens a tool that has
 * no account yet, as the API accepts it.
 */
export function useCanCreateProjects() {
  const account = useReadSession().data?.account;
  return !account || account.role === "admin";
}
