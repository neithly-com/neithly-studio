import { statfs } from "node:fs/promises";

import { Inject, Injectable } from "@nestjs/common";
import type { ToolDisk } from "@repo/schemas";

import { type ApiEnv, ENV } from "#src/env";

export const TOOL_STATFS = Symbol("TOOL_STATFS");

type Statfs = (path: string) => Promise<{ bavail: number; blocks: number; bsize: number }>;

export const readStatfs: Statfs = (path) => statfs(path);

const LOW_BYTES = 2e9;
const FULL_BYTES = 5e8;

/** The room left on the disk of the data of the tool: the console warns before it runs out. */
@Injectable()
export class ToolDiskService {
  constructor(
    @Inject(ENV) private readonly env: ApiEnv,
    @Inject(TOOL_STATFS) private readonly statfs: Statfs,
  ) {}

  async read(): Promise<ToolDisk> {
    try {
      // A folder of the data volume in the image (`/data/extensions`).
      const { bavail, blocks, bsize } = await this.statfs(this.env.EXTENSIONS_DIR);
      const free = bavail * bsize;
      const level = free < FULL_BYTES ? "full" : free < LOW_BYTES ? "low" : "ok";
      return { level, free, total: blocks * bsize };
    } catch {
      // No such folder yet (a clone with no extension imported): nothing to warn about.
      return { level: "ok", free: null, total: null };
    }
  }
}
