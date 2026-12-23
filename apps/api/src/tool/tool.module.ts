import { Module } from "@nestjs/common";

import { readStatfs, TOOL_STATFS, ToolDiskService } from "#src/tool/tool-disk.service";
import { ToolUpdateService } from "#src/tool/tool-update.service";
import { TOOL_FETCH, TOOL_NOW, ToolVersionService } from "#src/tool/tool-version.service";
import { ToolController } from "#src/tool/tool.controller";

/** The tool itself: its version, and the newer one of the branch it follows (ADR 0040). */
@Module({
  controllers: [ToolController],
  providers: [
    ToolVersionService,
    ToolUpdateService,
    ToolDiskService,
    { provide: TOOL_STATFS, useValue: readStatfs },
    { provide: TOOL_FETCH, useValue: (url: string, init?: RequestInit) => fetch(url, init) },
    { provide: TOOL_NOW, useValue: () => Date.now() },
  ],
})
export class ToolModule {}
