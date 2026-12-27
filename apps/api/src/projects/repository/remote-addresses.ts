import { isIP, type LookupFunction } from "node:net";

import { Inject, Injectable } from "@nestjs/common";
import { FAILED_DEPENDENCY } from "@repo/schemas";

import { type ApiEnv, ENV } from "#src/env";
import {
  guardedLookup,
  LOOKUP,
  RefusedAddress,
  refusalOf,
} from "#src/projects/environments/addresses";
import { ExecutorError } from "#src/projects/repository/executor-client";

/**
 * Where the platform lets the git of a project connect: the addresses ENVIRONMENT_ADDRESSES allows,
 * as for the calls to environments and to the host of a remote. The executor runs git itself and
 * does not know that setting, so the address is checked here, before it is given to the executor:
 * a remote on a private network stays possible under `any` (an internal git server), and not under
 * `public`; what leads back to this server or to the metadata of a cloud is never allowed.
 *
 * It is checked when the remote is chosen, not at each fetch: a name that leads elsewhere later
 * (DNS rebinding) is not caught here, which only the connection of git itself could do.
 */
@Injectable()
export class RemoteAddresses {
  private readonly lookup: LookupFunction;

  constructor(
    @Inject(ENV) private readonly env: ApiEnv,
    @Inject(LOOKUP) lookup: LookupFunction,
  ) {
    this.lookup = guardedLookup(env.ENVIRONMENT_ADDRESSES, lookup);
  }

  /** Resolves when git may connect to the remote; 424 `remote_unreachable` when it may not. */
  async allow(remoteUrl: string) {
    const host = new URL(remoteUrl).hostname.replace(/^\[(.*)\]$/, "$1");
    if (isIP(host) !== 0) {
      const reason = refusalOf(host, this.env.ENVIRONMENT_ADDRESSES);
      if (reason !== undefined) throw refused(new RefusedAddress(host, reason));
      return;
    }
    await new Promise<void>((resolve, reject) => {
      this.lookup(host, {}, (error) => {
        // A name that does not resolve is the executor's to report, as it does for any remote.
        if (error instanceof RefusedAddress) reject(refused(error));
        else resolve();
      });
    });
  }
}

function refused(error: RefusedAddress) {
  return new ExecutorError(FAILED_DEPENDENCY, "remote_unreachable", error.message);
}
