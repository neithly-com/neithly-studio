import { Inject, Injectable, Logger } from "@nestjs/common";
import type { ToolVersion } from "@repo/schemas";

import { type ApiEnv, ENV } from "#src/env";
import { byVersion, type Fetch } from "#src/extensions/github";
import { unfolded } from "#src/tool/release-notes";

/** The repository the tool is released from, and the image it publishes (ADR 0040). */
export const TOOL_REPOSITORY = "neithly-com/neithly-studio";
export const TOOL_IMAGE = "ghcr.io/neithly-com/neithly-studio";

/** What reaches GitHub, and the clock: the tests give their own. */
export const TOOL_FETCH = Symbol("TOOL_FETCH");
export const TOOL_NOW = Symbol("TOOL_NOW");

/** How long an answer of GitHub stands: a check a day is enough to tell a release. */
export const CHECKED_FOR = 24 * 60 * 60 * 1000;
/** How long a failure stands: offline, the console is not kept waiting at each visit. */
export const FAILED_FOR = 60 * 60 * 1000;
/** The most commits listed for a branch; `ahead` gives their number. */
const MAX_COMMITS = 20;

type Newer = Pick<ToolVersion, "check" | "latest">;

/** Why GitHub gave nothing to use. */
class Unreachable extends Error {}

/**
 * Tells whether a newer version of the tool is out on the branch the instance follows. GitHub is
 * asked when the console asks, at most once a day, without a token and without anything about
 * the instance; whatever goes wrong reads as offline (`unreachable`), never as an error.
 */
@Injectable()
export class ToolVersionService {
  private readonly logger = new Logger(ToolVersionService.name);
  private last?: { newer: Newer; at: number; until: number };
  private pending?: Promise<Newer>;

  constructor(
    @Inject(ENV) private readonly env: ApiEnv,
    @Inject(TOOL_FETCH) private readonly get: Fetch,
    @Inject(TOOL_NOW) private readonly now: () => number,
  ) {}

  /** The channel: `UPDATE_CHANNEL`, else the image's, else the releases. */
  private get channel() {
    return this.env.UPDATE_CHANNEL ?? this.env.TOOL_CHANNEL ?? "main";
  }

  async read(): Promise<ToolVersion> {
    const { TOOL_VERSION: version = null, TOOL_COMMIT: commit = null, UPDATE_CHECK } = this.env;
    const channel = this.channel;
    const known = commit !== null;
    const base = {
      version,
      commit,
      channel,
      // Built by hand, it is updated from its source, not pulled.
      image: known ? `${TOOL_IMAGE}:${channel === "main" ? "latest" : channel}` : null,
    };
    if (UPDATE_CHECK === "off") return { ...base, check: "off", checkedAt: null, latest: null };
    if (!known) return { ...base, check: "source", checkedAt: null, latest: null };
    const newer = await this.newer(channel, version, commit);
    return { ...base, ...newer, checkedAt: new Date(this.last!.at).toISOString() };
  }

  /** The last answer while it stands; one request at a time, whoever asks. */
  private async newer(channel: string, version: string | null, commit: string) {
    const now = this.now();
    if (this.last && now < this.last.until) return this.last.newer;
    this.pending ??= this.ask(channel, version, commit)
      .then((newer) => {
        this.last = { newer, at: now, until: now + CHECKED_FOR };
        return newer;
      })
      .catch((error: unknown) => {
        this.logger.warn(`The newer version of the tool is not known: ${(error as Error).message}`);
        const newer: Newer = { check: "unreachable", latest: null };
        this.last = { newer, at: now, until: now + FAILED_FOR };
        return newer;
      })
      .finally(() => {
        this.pending = undefined;
      });
    return this.pending;
  }

  private ask(channel: string, version: string | null, commit: string) {
    return channel === "main" ? this.release(version) : this.branch(channel, commit);
  }

  /** `main`: the latest release, newer when its tag comes after the running one. */
  private async release(version: string | null): Promise<Newer> {
    const response = await this.api(`releases/latest`);
    // No release yet: nothing newer than what runs.
    if (response.status === 404) return { check: "current", latest: null };
    const release = (await response.json()) as {
      tag_name: string;
      html_url: string;
      published_at: string | null;
      body: string | null;
    };
    const tag = release.tag_name;
    const newer = tag !== version && (version === null || byVersion([tag, version])[0] === tag);
    if (!newer) return { check: "current", latest: null };
    // The release exists before its image does (the CI builds it after): announced now, the
    // update button would pull a tag that is not there yet. Said again once the image is out.
    if (!(await this.imagePublished(tag))) return { check: "current", latest: null };
    return {
      check: "available",
      latest: {
        version: tag,
        url: release.html_url,
        publishedAt: release.published_at,
        notes: unfolded(release.body ?? "").trim() || null,
        commits: [],
        ahead: null,
      },
    };
  }

  /** Whether the registry has the image of a release: anonymous, as `docker pull` is. */
  private async imagePublished(tag: string) {
    const name = TOOL_IMAGE.replace("ghcr.io/", "");
    const options = (headers: Record<string, string>) => ({
      headers: { "User-Agent": "neithly-studio", ...headers },
      signal: AbortSignal.timeout(10_000),
    });
    try {
      const auth = await this.get(
        `https://ghcr.io/token?service=ghcr.io&scope=repository:${name}:pull`,
        options({}),
      );
      if (!auth.ok) throw new Unreachable(`ghcr.io answered ${auth.status} for a token`);
      const { token } = (await auth.json()) as { token: string };
      const response = await this.get(
        `https://ghcr.io/v2/${name}/manifests/${encodeURIComponent(tag)}`,
        options({
          Authorization: `Bearer ${token}`,
          Accept:
            "application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json",
        }),
      );
      if (response.status === 404) return false;
      if (!response.ok) throw new Unreachable(`ghcr.io answered ${response.status} for ${tag}`);
      return true;
    } catch (error) {
      if (error instanceof Unreachable) throw error;
      throw new Unreachable(`ghcr.io does not answer: ${(error as Error).message}`);
    }
  }

  /** Another branch: its head, newer when it has commits the running one has not. */
  private async branch(channel: string, commit: string): Promise<Newer> {
    const response = await this.api(
      `compare/${commit}...${channel.split("/").map(encodeURIComponent).join("/")}`,
    );
    if (response.status === 404) {
      throw new Unreachable(`GitHub knows no branch ${channel} or no commit ${commit}`);
    }
    const compare = (await response.json()) as {
      ahead_by: number;
      html_url: string;
      commits: { sha: string; commit: { message: string; committer?: { date?: string } } }[];
    };
    if (compare.ahead_by === 0 || compare.commits.length === 0) {
      return { check: "current", latest: null };
    }
    const head = compare.commits.at(-1)!;
    return {
      check: "available",
      latest: {
        version: head.sha.slice(0, 7),
        url: compare.html_url,
        publishedAt: head.commit.committer?.date ?? null,
        notes: null,
        // GitHub lists them oldest first.
        commits: compare.commits
          .toReversed()
          .slice(0, MAX_COMMITS)
          .map((each) => ({
            commit: each.sha.slice(0, 7),
            subject: each.commit.message.split(/\r?\n/, 1)[0]!,
          })),
        ahead: compare.ahead_by,
      },
    };
  }

  private async api(path: string) {
    let response: Response;
    try {
      response = await this.get(`https://api.github.com/repos/${TOOL_REPOSITORY}/${path}`, {
        headers: { Accept: "application/vnd.github+json", "User-Agent": "neithly-studio" },
        signal: AbortSignal.timeout(10_000),
      });
    } catch (error) {
      throw new Unreachable(`GitHub does not answer: ${(error as Error).message}`);
    }
    if (!response.ok && response.status !== 404) {
      throw new Unreachable(`GitHub answered ${response.status} for ${path}`);
    }
    return response;
  }
}
