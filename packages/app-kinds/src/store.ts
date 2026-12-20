import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

import { type Extension, extensionSchema, kindOfExtension } from "./extension";
import { APP_KINDS, type AppKind } from "./index";

/**
 * Where an extension came from: shipped with the tool, or imported from a folder of a public
 * GitHub repository, at a commit.
 */
export type ExtensionSource =
  | { kind: "shipped" }
  | {
      kind: "github";
      /** `owner/name`. */
      repository: string;
      /** Its folder in the repository, `""` for the root. */
      folder: string;
      /** The tag or branch asked for, and the commit it was at. */
      ref: string;
      commit: string;
      installedAt: string;
    };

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

/**
 * The extensions of an instance (ADR 0032): those the tool ships with, then those imported into
 * `installed`, one folder each. Read again when a folder is added or removed there, as an import
 * does: the servers know an extension without a restart. One that does not parse, or takes an id
 * known already, is left out and told to `warn`.
 */
export class ExtensionStore {
  private cache: { key: string; installed: Installed } | undefined;

  constructor(
    readonly dirs: { shipped: string; installed: string },
    private readonly warn: (message: string) => void = () => {},
  ) {}

  read(): Installed {
    const key = `${modified(this.dirs.shipped)}:${modified(this.dirs.installed)}`;
    if (this.cache?.key === key) return this.cache.installed;
    const installed = this.load();
    this.cache = { key, installed };
    return installed;
  }

  /** Reads again at the next call: after a change this process made, whatever the clock says. */
  forget() {
    this.cache = undefined;
  }

  /** The extension of an id, if installed. */
  find(id: string) {
    return this.read().extensions.find((each) => each.extension.id === id);
  }

  private load(): Installed {
    const kinds: AppKind[] = [...APP_KINDS];
    const extensions: InstalledExtension[] = [];
    for (const [dir, shipped] of [
      [this.dirs.shipped, true],
      [this.dirs.installed, false],
    ] as const) {
      const names = existsSync(dir)
        ? readdirSync(dir, { withFileTypes: true })
            .filter((entry) => entry.isDirectory() && !entry.name.startsWith("."))
            .map((entry) => entry.name)
            .sort()
        : [];
      for (const name of names) {
        const folder = join(dir, name);
        if (!existsSync(join(folder, "extension.json"))) continue;
        const problem = (why: string) =>
          this.warn(`The extension in ${folder} is left out: ${why}`);
        let manifest: unknown;
        let source: ExtensionSource = { kind: "shipped" };
        try {
          manifest = JSON.parse(readFileSync(join(folder, "extension.json"), "utf8"));
          if (!shipped) source = JSON.parse(readFileSync(join(folder, SOURCE_FILE), "utf8"));
        } catch (error) {
          problem((error as Error).message);
          continue;
        }
        const parsed = extensionSchema.safeParse(manifest);
        if (!parsed.success) {
          problem(parsed.error.issues.map((issue) => issue.message).join("; "));
          continue;
        }
        if (kinds.some((kind) => kind.id === parsed.data.id)) {
          problem(`a kind ${parsed.data.id} is known already`);
          continue;
        }
        const kind = kindOfExtension(parsed.data);
        kinds.push(kind);
        const model = join(folder, "model");
        extensions.push({
          extension: parsed.data,
          kind,
          source,
          folder,
          model: existsSync(model) ? model : undefined,
        });
      }
    }
    return { kinds, extensions };
  }
}
