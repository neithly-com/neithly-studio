import type { EnvironmentCheck } from "#src/check";
import type { StaticCheck } from "#src/static";

const plural = (count: number, one: string, other = `${one}s`) =>
  `${count} ${count === 1 ? one : other}`;

/**
 * The check as lines for a person: names and counts, never a value. What could not be read is said
 * as such, never as "nothing missing".
 */
export function report(check: EnvironmentCheck): string {
  const lines = [`Environment ${check.environment}`];
  for (const application of check.applications) {
    const { variables } = application;
    if (variables.state !== "checked") {
      lines.push(
        `  ${application.slug}: variables not read (${variables.state}): ${variables.message}`,
      );
    } else if (variables.missing.length > 0) {
      lines.push(
        `  ${application.slug}: no value for ${plural(variables.missing.length, "variable")}: ${variables.missing.join(", ")}`,
      );
    } else {
      lines.push(`  ${application.slug}: all ${plural(variables.declared, "variable")} set`);
    }
  }
  const { versions } = check;
  if (versions.state !== "checked") {
    lines.push(`  versions not read (${versions.state}): ${versions.message}`);
  } else {
    for (const risk of versions.atRisk) {
      lines.push(
        `  ${risk.workflow} v${risk.version}: ${plural(risk.unfinished, "unfinished run")}, and no code for this version: blocked, version missing`,
      );
    }
    if (versions.atRisk.length === 0) {
      lines.push("  versions: every unfinished run has its code");
    }
    if (versions.blocked > 0) {
      lines.push(`  already blocked, version missing: ${plural(versions.blocked, "run")}`);
    }
  }
  lines.push(
    check.exitCode === 0
      ? "Nothing in the way of a deployment."
      : check.exitCode === 1
        ? "A deployment would break something: see above."
        : "Some of it could not be checked: see above.",
  );
  return `${lines.join("\n")}\n`;
}

/** The problems of the code, one line each (`path:line  error  code  message`), then the count. */
export function reportProject(check: StaticCheck): string {
  const lines = check.problems.map((problem) => {
    const where = problem.at ? `${problem.path}:${problem.at.line}` : problem.path;
    return `  ${where}  ${problem.severity}  ${problem.code}  ${problem.message}`;
  });
  const errors = check.problems.filter((problem) => problem.severity === "error").length;
  const warnings = check.problems.length - errors;
  lines.push(
    check.problems.length === 0
      ? `${plural(check.files, "file")} read: no problem.`
      : `${plural(check.files, "file")} read: ${plural(errors, "error")}, ${plural(warnings, "warning")}.`,
  );
  return `${lines.join("\n")}\n`;
}
