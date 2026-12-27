import { stat } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";

import type { Transport } from "@repo/environment-reader";

import { checkEnvironment } from "#src/check";
import { checkExtensionFully, isLevel, LEVELS } from "#src/check-extension";
import { readCode } from "#src/code";
import { CONFIG_FILE, ConfigError, keyOf, keyVariable, readConfig } from "#src/config";
import { runDev } from "#src/dev";
import { devAssets } from "#src/dev-assets";
import { spawnCommand } from "#src/dev-process";
import { buildExtension, ExtensionError } from "#src/extension";
import { initExtension, isModel, MODELS } from "#src/init";
import { assetsFromFolder, embeddedAssets, startPreview } from "#src/preview";
import { runPublish } from "#src/publish-command";
import { report, reportProject } from "#src/report";
import { addShared } from "#src/sharing/add";
import { type Get, getOverNetwork } from "#src/sharing/registry";
import { checkProject } from "#src/static";
import { fetchTransport } from "#src/transport";
import { USAGE } from "#src/usage";

export interface Io {
  out: (text: string) => void;
  err: (text: string) => void;
}

export interface Deps {
  transport?: Transport;
  /** What reaches the marketplace: the functions an extension shares are read from it. */
  get?: Get;
}

/** The command, with its output and its network given: what the tests run. */
export async function run(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  io: Io,
  { transport = fetchTransport, get = getOverNetwork }: Deps = {},
): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        env: { type: "string" },
        from: { type: "string" },
        id: { type: "string" },
        with: { type: "string", multiple: true },
        set: { type: "string", multiple: true },
        port: { type: "string" },
        level: { type: "string" },
        yes: { type: "boolean" },
        "dry-run": { type: "boolean" },
        model: { type: "string" },
        root: { type: "string" },
        json: { type: "boolean" },
        help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    io.err(`${(error as Error).message}\n\n${USAGE}`);
    return 2;
  }
  const { values, positionals } = parsed;
  if (values.help) {
    io.out(USAGE);
    return 0;
  }
  if (positionals[0] === "extension") {
    return runExtension(positionals.slice(1), values, io, env, get);
  }
  if (positionals[0] !== "check" || positionals.length > 1) {
    io.err(USAGE);
    return 2;
  }
  if (values.env === undefined) {
    try {
      const check = await checkProject(values.root ?? process.cwd());
      io.out(values.json ? `${JSON.stringify(check, null, 2)}\n` : reportProject(check));
      return check.exitCode;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        io.err(`Cannot read the folder: ${(error as Error).message}\n`);
        return 2;
      }
      throw error;
    }
  }
  try {
    const root = values.root ?? process.cwd();
    const config = await readConfig(root);
    const environment = config.environments[values.env];
    if (!environment) {
      io.err(
        `No environment ${values.env} in ${CONFIG_FILE}: ${Object.keys(config.environments).join(", ") || "none"}.\n`,
      );
      return 2;
    }
    const variable = keyVariable(values.env);
    const key = keyOf(env, values.env) ?? "";
    if (key === "") {
      io.err(`The admin key of ${values.env} is read from ${variable}, which is not set.\n`);
      return 2;
    }
    const check = await checkEnvironment({
      environment: values.env,
      applications: environment.applications,
      key,
      code: await readCode(root),
      transport,
    });
    io.out(values.json ? `${JSON.stringify(check, null, 2)}\n` : report(check));
    return check.exitCode;
  } catch (error) {
    if (error instanceof ConfigError) {
      io.err(`${error.message}\n`);
      return 2;
    }
    throw error;
  }
}

/**
 * The built page of the preview: the folder `NEITHLY_STUDIO_PREVIEW_DIR` names, else the one the
 * console's build writes in this repository (`apps/web/dist-preview`), from the source or from the
 * bundle of the command.
 */
async function previewAssets(env: Readonly<Record<string, string | undefined>>) {
  const embedded = embeddedAssets();
  if (embedded && !env.NEITHLY_STUDIO_PREVIEW_DIR) return embedded;
  const candidates = [
    env.NEITHLY_STUDIO_PREVIEW_DIR,
    join(import.meta.dirname, "../../apps/web/dist-preview"),
    join(import.meta.dirname, "../../../apps/web/dist-preview"),
  ].filter((folder): folder is string => folder !== undefined && folder !== "");
  for (const folder of candidates) {
    if (
      await stat(join(folder, "preview.html")).then(
        () => true,
        () => false,
      )
    ) {
      return assetsFromFolder(folder);
    }
  }
  return undefined;
}

/** `neithly-studio extension <command> [<folder>]`. */
async function runExtension(
  args: readonly string[],
  {
    id,
    model = "screens",
    with: withFolders = [],
    set = [],
    port = "3000",
    level,
    yes = false,
    "dry-run": dryRun = false,
    root,
    from,
  }: {
    id?: string | undefined;
    model?: string | undefined;
    with?: string[] | undefined;
    set?: string[] | undefined;
    port?: string | undefined;
    level?: string | undefined;
    yes?: boolean | undefined;
    "dry-run"?: boolean | undefined;
    root?: string | undefined;
    from?: string | undefined;
  },
  io: Io,
  env: Readonly<Record<string, string | undefined>>,
  get: Get,
) {
  const registry = env.MARKETPLACE_URL;
  const [command, folder = process.cwd(), ...more] = args;
  const commands = ["init", "build", "check", "add", "preview", "dev", "publish"];
  if (more.length > 0 || !commands.includes(command ?? "") || (from !== undefined && !args[1])) {
    io.err(USAGE);
    return 2;
  }
  try {
    if (command === "add") {
      const added = await addShared(root ?? process.cwd(), args[1], { get, registry, from });
      for (const each of added) {
        const isOther = each.before !== undefined && each.before !== each.version;
        const inPlace = isOther ? ` in place of ${each.before}` : "";
        io.out(`Brought ${each.id} ${each.version}${inPlace}: ${each.names.join(", ")}\n`);
      }
      io.out(
        `Import from "#extensions/${added[0]!.id}", then run neithly-studio extension build.\n`,
      );
      return 0;
    }
    if (command === "check") {
      if (level !== undefined && !isLevel(level)) {
        io.err(`--level ${level} is not a level: ${LEVELS.join(", ")}\n`);
        return 2;
      }
      return await checkExtensionFully({
        folder,
        with: withFolders,
        settings: set,
        assets: devAssets(),
        command: spawnCommand,
        out: io.out,
        err: io.err,
        level,
        network: { get, registry },
      });
    }
    if (command === "publish") {
      return await runPublish(folder, { yes, dryRun }, io, { get, registry });
    }
    if (command === "dev") {
      if (!/^\d+$/.test(port) || Number(port) > 65535) {
        io.err(`--port ${port} is not a port\n`);
        return 2;
      }
      return await runDev({
        folder,
        with: withFolders,
        settings: set,
        port: Number(port),
        assets: devAssets(),
        command: spawnCommand,
        out: io.out,
        err: io.err,
      });
    }
    if (command === "preview") {
      const assets = await previewAssets(env);
      if (!assets) {
        io.err(
          "The page of the preview is not built. Run `pnpm --filter @repo/web build:preview`, or give its folder in NEITHLY_STUDIO_PREVIEW_DIR.\n",
        );
        return 2;
      }
      const { url, close } = await startPreview({ folder, assets });
      io.out(
        `Preview of ${folder}: ${url}\nIt only reads the folder and writes nothing. Press Ctrl+C to stop.\n`,
      );
      await new Promise<void>((resolve) => {
        process.once("SIGINT", resolve);
        process.once("SIGTERM", resolve);
      });
      await close();
      return 0;
    }
    if (command === "init" && id === undefined) {
      io.err(`neithly-studio extension init needs --id <owner/name>\n\n${USAGE}`);
      return 2;
    }
    if (command === "init" && !isModel(model)) {
      io.err(`There is no model ${model}: ${Object.keys(MODELS).join(", ")}\n`);
      return 2;
    }
    const built =
      command === "init" && isModel(model)
        ? await initExtension(folder, id!, model)
        : await buildExtension(folder);
    io.out(built.plans.map((plan) => `Wrote ${plan}\n`).join(""));
    if (built.manifest === "settings") io.out("Wrote the settings of extension.json\n");
    if (built.manifest === "whole" && command === "build") io.out("Wrote extension.json\n");
    io.out(built.problems.map((problem) => `✗ ${problem}\n`).join(""));
    return built.problems.length === 0 ? 0 : 1;
  } catch (error) {
    if (error instanceof ExtensionError || (error as NodeJS.ErrnoException).code === "ENOENT") {
      io.err(`${(error as Error).message}\n`);
      return 2;
    }
    throw error;
  }
}
