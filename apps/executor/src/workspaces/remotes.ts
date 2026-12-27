import type { Locks } from "#src/locks";
import { Conflict, type CommitInput, type Repository } from "#src/repository";
import type { RemoteAuth } from "#src/repository";
import type { RemoteInput } from "#src/workspaces/inputs";

/** What the remote of a project needs of the workspaces, handed over by the service. */
export type RemoteDeps = {
  locks: Locks;
  repository: (projectId: string) => Promise<{ repository: Repository }>;
  summary: (repository: Repository) => Promise<unknown>;
  auth: (token: string | undefined) => RemoteAuth;
  remoteUrl: (url: string) => string;
};

/**
 * The link of a project with its remote repository: fetch, check, what the remote is ahead by, link
 * and unlink. Cut from `WorkspacesService`, which keeps a method of each name and calls these.
 */
export class WorkspaceRemotes {
  constructor(private readonly deps: RemoteDeps) {}

  fetch(projectId: string, token: string | undefined) {
    return this.deps.locks.run(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      if ((await repository.remoteUrl()) === null) {
        throw new Conflict("This project has no remote repository", "no_remote");
      }
      await repository.fetch(this.deps.auth(token));
      return this.deps.summary(repository);
    });
  }

  /** Whether the remote answers with this token, without the lock: it changes nothing. */
  async checkRemote(projectId: string, token: string | undefined) {
    const { repository } = await this.deps.repository(projectId);
    if ((await repository.remoteUrl()) === null) {
      throw new Conflict("This project has no remote repository", "no_remote");
    }
    await repository.checkRemote(this.deps.auth(token));
  }

  /**
   * The commits the remote has that the project does not, by branch, without the lock: it moves no
   * branch, it only reads the remote into refs of its own.
   */
  async remoteAhead(projectId: string, token: string | undefined) {
    const { repository } = await this.deps.repository(projectId);
    if ((await repository.remoteUrl()) === null) {
      throw new Conflict("This project has no remote repository", "no_remote");
    }
    const branches = await repository.remoteAhead(this.deps.auth(token));
    return { branches, kept: await repository.rewritten() };
  }

  /**
   * Links a remote to a project that had none: the remote must be empty, and gets every branch. It
   * is the project's once it has them, as a page may read the project meanwhile.
   */
  async linkRemote(
    projectId: string,
    remote: RemoteInput & {
      commit?: Pick<CommitInput, "message" | "author" | "changes"> | undefined;
    },
  ) {
    const url = this.deps.remoteUrl(remote.url);
    return this.deps.locks.run(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      if ((await repository.remoteUrl()) !== null) {
        throw new Conflict("This project already has a remote repository", "has_remote");
      }
      const auth = this.deps.auth(remote.token);
      if (!(await repository.remoteIsEmpty(url, auth))) {
        throw new Conflict("The remote repository is not empty", "remote_not_empty");
      }
      let added: { branch: string; commit: string; parent: string | null } | undefined;
      if (remote.commit) {
        const branch = await repository.defaultBranch();
        const parent = await repository.head(branch);
        added = await repository.commit({ ...remote.commit, branch, parent });
      }
      try {
        await repository.pushAll(url, auth);
      } catch (error) {
        // Refused: the commit would stay, and be refused again with the box unticked.
        if (added) await repository.takeBack(added);
        throw error;
      }
      await repository.setRemote(url);
      return this.deps.summary(repository);
    });
  }

  /** Unlinks the remote: the branches stay as they are here, and nothing changes there. */
  async unlinkRemote(projectId: string) {
    return this.deps.locks.run(projectId, async () => {
      const { repository } = await this.deps.repository(projectId);
      // Gone already is done: the API may ask again after an answer it did not get.
      if ((await repository.remoteUrl()) !== null) await repository.removeRemote();
      return this.deps.summary(repository);
    });
  }
}
