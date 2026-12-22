// An extension as its author writes one, which check-project adds to the API of a small project: its
// module at the hook point nestjs.imports@1, and stop.hook.ts at api.request@1 (ADR 0076).
import { defineHook } from "@repo/extension-sdk";

import { WitnessModule } from "./witness.module";

export default defineHook({ at: "nestjs.imports@1", module: WitnessModule });
