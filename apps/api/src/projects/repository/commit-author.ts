import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { PLATFORM_AUTHOR } from "#src/projects/repository/repository.service";

/** Who signs a commit: a name and an address. */
export type CommitAuthor = { name: string; email: string };

/**
 * Who signs a commit or a merge made from the console: the account of the request, never a name
 * the page sends. A request with no account (a tool that has none yet, or the tests' guard) is
 * signed by the tool itself.
 */
export const commitAuthorOf = (request: Pick<SignedInRequest, "account">) =>
  request.account === undefined
    ? PLATFORM_AUTHOR
    : { name: request.account.name, email: request.account.email };
