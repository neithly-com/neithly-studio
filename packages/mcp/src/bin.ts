#!/usr/bin/env node
import { run } from "#src/main";

// The server stays up while the client holds the pipes: only a refusal ends the process here.
const code = await run(process.argv.slice(2), process.env, (text) => process.stderr.write(text));
if (code !== undefined) process.exitCode = code;
