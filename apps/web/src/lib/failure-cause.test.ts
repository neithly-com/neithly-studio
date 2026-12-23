import { describe, expect, it } from "vitest";

import { failureCause } from "#src/lib/failure-cause";

const esc = "\u001b";

describe("the line that says why a step failed", () => {
  it("is the error of the bundler, without its task, its marks and the folder of the tool", () => {
    const output = [
      "   • Running build in 1 package",
      "billing:build: $ nest build",
      `billing:build: ${esc}[31mERROR${esc}[0m in ${esc}[31m×${esc}[0m CopyRspackPlugin: No files matched '/tmp/run/ws/01a2/dev/b/packages/db/migrations'.`,
      "billing:build: Rspack 2.3.7 compiled with 1 error in 75 ms",
      "billing:build: Error: Rspack compilation failed",
      "billing:build: [ELIFECYCLE] Command failed with exit code 1.",
      " ERROR  run failed: command  exited (1)",
    ].join("\n");
    expect(failureCause(output)).toBe(
      "CopyRspackPlugin: No files matched '…/packages/db/migrations'.",
    );
  });

  it("is the reason Rspack writes under the line that only names the file", () => {
    const output = [
      "billing:build: $ nest build",
      `billing:build: ${esc}[31mERROR${esc}[39m in ${esc}[1m./src/main.ts${esc}[39m ${esc}[32m1:1-24${esc}[39m`,
      `billing:build: ${esc}[1m  × Module ${esc}[31mnot found${esc}[39m: Can't resolve './introuvable' in '/tmp/run/ws/01a2/dev/b/apps/billing/src'`,
      "billing:build:    ╭─[1:0]",
      "billing:build: Rspack 2.3.0 compiled with 1 error in 572 ms",
    ].join("\n");
    expect(failureCause(output)).toBe(
      "./src/main.ts: Module not found: Can't resolve './introuvable' in '…/apps/billing/src'",
    );
  });

  it("goes past the loader that only says it failed, to what it found", () => {
    const output = [
      "billing:build: ERROR in ./src/main.ts",
      "billing:build:   × Module build failed (from builtin:swc-loader):",
      "billing:build:   ╰─▶   × Syntax Error: Unexpected token `=`.",
      "billing:build:          ╭─[1:6]",
    ].join("\n");
    expect(failureCause(output)).toBe("./src/main.ts: Syntax Error: Unexpected token `=`.");
  });

  it("is the first rule of the linter that fails, with where it is, warnings aside", () => {
    for (const [mark, corner, dash] of [
      ["x", ",", "-"],
      ["×", "╭", "─"],
    ]) {
      const output = [
        "api:lint:   ! eslint(no-unused-vars): Variable 'unused' is declared but never used.",
        `api:lint:    ${corner}${dash}[src/a.ts:1:7]`,
        `api:lint:   ${mark} eslint(no-debugger): \`debugger\` statement is not allowed`,
        `api:lint:    ${corner}${dash}[src/b.ts:3:1]`,
        "api:lint: Found 1 warning and 1 error.",
      ].join("\n");
      expect(failureCause(output)).toBe(
        "src/b.ts:3:1: eslint(no-debugger): `debugger` statement is not allowed",
      );
    }
  });

  it("is never a warning of the linter, nor the code it quotes", () => {
    const warning = [
      "api:lint:   ! eslint(no-unused-vars): Cannot find a use of 'error'.",
      "api:lint:    ,-[src/a.ts:3:7]",
      'api:lint:  3 |   console.error("boom");',
      "api:lint:    :   ^^^ error",
      "api:lint:   help: Remove the error.",
    ];
    expect(
      failureCause(
        [...warning, "api:lint:   x eslint(no-debugger): `debugger` statement is not allowed"].join(
          "\n",
        ),
      ),
    ).toBe("eslint(no-debugger): `debugger` statement is not allowed");
    expect(
      failureCause(
        [...warning, "api:typecheck: src/b.ts(1,1): error TS2304: Cannot find name 'x'."].join(
          "\n",
        ),
      ),
    ).toBe("src/b.ts(1,1): error TS2304: Cannot find name 'x'.");
  });

  it("is the first error of the compiler, or of the install", () => {
    expect(
      failureCause(
        "api:build: src/a.ts(1,1): error TS2304: Cannot find name 'orders'.\nFound 2 errors.",
      ),
    ).toBe("src/a.ts(1,1): error TS2304: Cannot find name 'orders'.");
    expect(failureCause("Progress: done\n[ERR_PNPM_OUTDATED_LOCKFILE] Cannot install")).toBe(
      "[ERR_PNPM_OUTDATED_LOCKFILE] Cannot install",
    );
  });

  it("is a code of an error, not a word that starts like one", () => {
    expect(failureCause("+ eslint 9.39.1\nEverything up to date")).toBeNull();
    expect(failureCause("+ eslint 9.39.1\nEADDRINUSE: port 3000")).toBe("EADDRINUSE: port 3000");
  });

  it("is nothing when no line reads as an error", () => {
    expect(failureCause("")).toBeNull();
    expect(failureCause("api:build: [ELIFECYCLE] Command failed with exit code 1.")).toBeNull();
  });
});
