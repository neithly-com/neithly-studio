import type { RepositoryRemoteHostKind } from "#src/api/generated/api.schemas";

/**
 * The page of a commit at the host of the remote (VP-2), from the address the remote is linked
 * with: `https://…`, `ssh://git@…` or `git@host:owner/repo.git`. None for a host the tool does not
 * know the pages of (`git`, or no host): a link to nothing would be worse than the bare hash.
 */
export function commitLink(
  remote: string,
  host: RepositoryRemoteHostKind | undefined,
  commit: string,
) {
  if (host === undefined || host === "git") return undefined;
  const base = webAddress(remote);
  if (base === undefined) return undefined;
  return host === "gitlab" ? `${base}/-/commit/${commit}` : `${base}/commit/${commit}`;
}

/** `https://host/owner/repo` from the ways a remote is written, without credentials or `.git`. */
function webAddress(remote: string) {
  const scp = /^[^@/\s]+@([^:/\s]+):(.+?)(?:\.git)?\/?$/.exec(remote);
  if (scp) return `https://${scp[1]}/${scp[2]}`;
  try {
    const url = new URL(remote);
    if (!["http:", "https:", "ssh:", "git:"].includes(url.protocol)) return undefined;
    const path = url.pathname.replace(/(?:\.git)?\/?$/, "");
    if (path === "" || path === "/") return undefined;
    return `https://${url.hostname}${path}`;
  } catch {
    return undefined;
  }
}
