import { Inject, Injectable } from "@nestjs/common";
import type { BranchProtection, RepositoryHost } from "@repo/schemas";

import { type HostAnswer, HostClient, reasonOf } from "#src/projects/repository/repository-hosts";
import { RepositoryService } from "#src/projects/repository/repository.service";

type Protection = Pick<BranchProtection, "state" | "reason">;

/** The owner and name of a repository as its address spells them: `group/subgroup/name`. */
function repositoryPath(remoteUrl: string) {
  return new URL(remoteUrl).pathname.replace(/^\/+|\/+$/g, "").replace(/\.git$/, "");
}

const unknown = (reason: string): Protection => ({ state: "unknown", reason });

/** What a refused or missing answer says, in a few words. */
function refusal(answer: HostAnswer): Protection {
  if (answer.status === 401 || answer.status === 403) {
    return unknown("the token cannot read the protection of branches");
  }
  if (answer.status === 404) return unknown("the repository is not visible with this token");
  return unknown(`the host answered ${answer.status}`);
}

/**
 * Whether a branch is protected at the host of the remote, read through its API (#570, ADR 0057):
 * the platform reads, and never changes a rule of the host. The token is the one of the remote,
 * sent to the host it was given for.
 */
@Injectable()
export class BranchProtectionService {
  constructor(
    @Inject(RepositoryService) private readonly repositories: RepositoryService,
    @Inject(HostClient) private readonly hosts: HostClient,
  ) {}

  async read(projectId: string, branch: string): Promise<BranchProtection> {
    const { remoteUrl, token } = await this.repositories.remoteAccess(projectId);
    if (remoteUrl === null) return { branch, state: "no_remote" };
    const host: RepositoryHost | null = await this.repositories.hostOf(projectId);
    try {
      const url = new URL(remoteUrl);
      if (host === "github") return { branch, ...(await this.github(url, branch, token)) };
      if (host === "gitlab") return { branch, ...(await this.gitlab(url, branch, token)) };
      return { branch, state: "unsupported" };
    } catch (error) {
      return { branch, ...unknown(reasonOf(error)) };
    }
  }

  /** `GET /repos/{owner}/{repo}/branches/{branch}` says `protected`; GitHub Enterprise has `/api/v3`. */
  private async github(url: URL, branch: string, token: string | undefined): Promise<Protection> {
    const api = url.hostname === "github.com" ? "https://api.github.com" : `${url.origin}/api/v3`;
    const answer = await this.hosts.get(
      new URL(`${api}/repos/${repositoryPath(url.href)}/branches/${encodeURIComponent(branch)}`),
      token === undefined ? {} : { authorization: `Bearer ${token}` },
    );
    if (answer.status !== 200 || answer.text === null) return refusal(answer);
    const body = JSON.parse(answer.text) as { protected?: unknown };
    return typeof body.protected === "boolean"
      ? { state: body.protected ? "protected" : "unprotected" }
      : unknown("the host did not say");
  }

  /**
   * `GET /projects/{id}/protected_branches/{branch}` is 200 for a protected branch and 404 for any
   * other: the project is read first, so that a project not visible is not taken for a branch open.
   */
  private async gitlab(url: URL, branch: string, token: string | undefined): Promise<Protection> {
    const headers: Record<string, string> = token === undefined ? {} : { "private-token": token };
    const project = `${url.origin}/api/v4/projects/${encodeURIComponent(repositoryPath(url.href))}`;
    const found = await this.hosts.get(new URL(project), headers);
    if (found.status !== 200) return refusal(found);
    const answer = await this.hosts.get(
      new URL(`${project}/protected_branches/${encodeURIComponent(branch)}`),
      headers,
    );
    if (answer.status === 200) return { state: "protected" };
    return answer.status === 404 ? { state: "unprotected" } : refusal(answer);
  }
}
