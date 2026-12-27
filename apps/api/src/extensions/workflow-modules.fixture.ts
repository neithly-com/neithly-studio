import { writeFileSync } from "node:fs";
import { join } from "node:path";

import { relatedModule } from "#src/extensions/modules.fixture";

// The modules of the tests that send events and run workflows (ADR 0097).

export const eventFile = (name: string) =>
  `import { event } from "@neithly-com/sdk";\nimport { z } from "zod";\n\nexport default event("${name}", { at: z.string() });\n`;

/** A module that sends an event, `rung` (ADR 0097). */
export function bellModule(folder: string) {
  relatedModule(folder, "bell", {
    permissions: { events: ["rung"] },
    engines: { "neithly-studio": ">=2026.12.27" },
  });
  writeFileSync(join(folder, "src/rung.event.ts"), eventFile("Rung"));
  writeFileSync(
    join(folder, "plans/default.json"),
    JSON.stringify({
      plan: 1,
      settings: {},
      operations: [
        { op: "files", paths: ["src/rung.event.ts"] },
        { op: "event", file: "src/rung.event.ts", label: "Rung" },
      ],
    }),
  );
}

const workflowFile = (name: string, start: string, handler = "() => 1") =>
  `import { workflow } from "@neithly-com/sdk";\nimport struck from "./struck.event";\n\nexport default workflow("${name}", { ${start} }, ${handler});\n`;

/** The workflow `echo` of the module `chime`, which gives this number. */
export const echoFile = (gives: number, start = "on: struck") =>
  workflowFile("Echo", start, `() => ${gives}`);

/** A module with an event, a workflow it starts, and one that starts at a time (ADR 0097). */
export function chimeModule(folder: string, id = "chime", echoes = "on: struck") {
  relatedModule(folder, id, {
    permissions: { events: ["struck"], workflows: ["echo", "wind"] },
    engines: { "neithly-studio": ">=2026.12.27" },
  });
  const files = {
    "src/struck.event.ts": eventFile("Struck"),
    "src/echo.workflow.ts": echoFile(1, echoes),
    "src/wind.workflow.ts": workflowFile("Wind up", 'every: "day at 8:00"'),
  };
  for (const [path, content] of Object.entries(files)) writeFileSync(join(folder, path), content);
  writeFileSync(
    join(folder, "plans/default.json"),
    JSON.stringify({
      plan: 1,
      settings: {},
      operations: [
        { op: "files", paths: Object.keys(files) },
        { op: "event", file: "src/struck.event.ts", label: "Struck" },
        { op: "workflow", file: "src/echo.workflow.ts", label: "Echo", on: "struck" },
        { op: "workflow", file: "src/wind.workflow.ts", label: "Wind up", every: "day at 8:00" },
      ],
    }),
  );
}
