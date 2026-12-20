import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

import { type Extension, extensionSchema, issuesOf, kindOfExtension } from "./extension";
import { APP_KINDS, type AppKind } from "./index";

/** Beside the `extension.json` of an imported extension: where it came from. */
export const SOURCE_FILE = ".source.json";

export type InstalledExtension = {
  extension: Extension;
  kind: AppKind;
  source: ExtensionSource;
  /** Its folder on this machine. */
  folder: string;
  /** The folder a new application of its kind is made from, if it has one. */
  model: string | undefined;
};

export type Installed = {
  /** The built-in kinds, then those of the extensions. */
  kinds: readonly AppKind[];
  extensions: readonly InstalledExtension[];
};

const modified = (dir: string) => (existsSync(dir) ? statSync(dir).mtimeMs : 0);

/** Where an extension came from, kept beside it: a folder of a public GitHub repository, at a commit. */
const sourceSchema = z.object({
  /** `owner/name`. */
  repository: z.string().min(1),
  /** Its folder in the repository, `""` for the root. */
  folder: z.string(),
  /** The tag or branch asked for, and the commit it was at. */
  ref: z.string().min(1),
  commit: z.string().min(1),
  installedAt: z.string().min(1),
});
export type ExtensionSource = z.infer<typeof sourceSchema>;

/**
 * The extensions of an instance (ADR 0036): those imported into `dir`, one folder each, beside the
 * file that says where it came from. The tool itself ships none: an extension, the official ones
 * included, is imported from GitHub. Read again when a folder is added or removed there, as an
 * import does: the servers know an extension without a restart. One that does not parse, or takes
 * an id known already, is left out and told to `warn`.
 */
export class ExtensionStore {
  private cache: { key: number; installed: Installed } | undefined;

  constructor(
    readonly dir: string,
    private readonly warn: (message: string) => void = () => {},
  ) {}

  read(): Installed {
    const key = modified(this.dir);
    if (this.cache?.key === key) return this.cache.installed;
    const installed = this.load();
    this.cache = { key, installed };
    return installed;
  }

  /** Reads again at the next call: after a change this process made, whatever the clock says. */
  forget() {
    this.cache = undefined;
  }

  /** The extension of a slug (the last segment of its id), if installed. */
  find(slug: string) {
    return this.read().extensions.find((each) => each.extension.slug === slug);
  }

  private load(): Installed {
    const kinds: AppKind[] = [...APP_KINDS];
    const extensions: InstalledExtension[] = [];
    const names = existsSync(this.dir)
      ? readdirSync(this.dir, { withFileTypes: true })
          .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
          .map((entry) => entry.name)
          .sort()
      : [];
    for (const name of names) {
      const folder = join(this.dir, name);
      if (!existsSync(join(folder, "extension.json"))) continue;
      const problem = (why: string) => this.warn(`The extension in ${folder} is left out: ${why}`);
      let manifest: unknown;
      let source: unknown;
      try {
        manifest = JSON.parse(readFileSync(join(folder, "extension.json"), "utf8"));
        source = JSON.parse(readFileSync(join(folder, SOURCE_FILE), "utf8"));
      } catch (error) {
        problem((error as Error).message);
        continue;
      }
      const parsed = extensionSchema.safeParse(manifest);
      if (!parsed.success) {
        problem(issuesOf(parsed.error));
        continue;
      }
      const from = sourceSchema.safeParse(source);
      if (!from.success) {
        problem(`${SOURCE_FILE}: ${issuesOf(from.error)}`);
        continue;
      }
      if (kinds.some((kind) => kind.id === parsed.data.slug)) {
        problem(`a kind ${parsed.data.slug} is known already`);
        continue;
      }
      const kind = kindOfExtension(parsed.data);
      kinds.push(kind);
      const model = join(folder, "model");
      extensions.push({
        extension: parsed.data,
        kind,
        source: from.data,
        folder,
        model: existsSync(model) ? model : undefined,
      });
    }
    return { kinds, extensions };
  }
}
