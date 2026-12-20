import { parseArgs } from "node:util";

import type { Transport } from "@repo/environment-reader";

import { checkEnvironment } from "#src/check";
import { readCode } from "#src/code";
import { CONFIG_FILE, ConfigError, keyVariable, readConfig } from "#src/config";
import { report } from "#src/report";
import { fetchTransport } from "#src/transport";

const USAGE = `Usage: nocode check --env <environment> [--root <folder>] [--json]

Compares the code in the working tree with a running environment: the variables each application
expects and has no value for, and the unfinished runs of versions the code no longer has.

  The environments and the address of each application are in ${CONFIG_FILE} at the root.
  The admin key of an environment is read from NOCODE_KEY_<ENVIRONMENT> (NOCODE_KEY_STAGING).

Exit code: 0 nothing breaks, 1 a deployment would break something, 2 something could not be checked
or the command was misused.
`;

export interface Io {
  out: (text: string) => void;
  err: (text: string) => void;
}

export interface Deps {
  transport?: Transport;
}

/** The command, with its output and its network given: what the tests run. */
export async function run(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  io: Io,
  { transport = fetchTransport }: Deps = {},
): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      options: {
        env: { type: "string" },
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
  if (positionals[0] !== "check" || positionals.length > 1) {
    io.err(USAGE);
    return 2;
  }
  // `nocode check` alone is the validation of the code (ADR 0019), which is not built yet.
  if (values.env === undefined) {
    io.err("Only `nocode check --env <environment>` exists so far.\n");
    return 2;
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
    const key = env[variable] ?? "";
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
