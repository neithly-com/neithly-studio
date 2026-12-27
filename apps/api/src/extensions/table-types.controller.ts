import { Body, Controller, Inject, Param, Query } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  branchNameSchema,
  changedTableTypeSchema,
  type SetTableType,
  setTableTypeSchema,
  tableTypesSchema,
} from "@repo/schemas";
import { z } from "zod";

import { TableTypesService } from "#src/extensions/table-types.service";
import { Route } from "#src/routes/route";

const projectParams = z.object({ projectId: z.uuid() });
const branchQuery = z.object({ branch: branchNameSchema });
type ProjectParams = z.output<typeof projectParams>;
type BranchQuery = z.output<typeof branchQuery>;

@ApiTags("extensions")
@Controller()
export class TableTypesController {
  constructor(@Inject(TableTypesService) private readonly types: TableTypesService) {}

  /** What the tables of a branch are for (ADR 0100), and what the extensions ask of them, drafts included. */
  @Route.get("projects/:projectId/table-types", {
    returns: { schema: tableTypesSchema, id: "TableTypes" },
    errors: { 409: "table-types.ts is not written the way the tool does (table_types_unread)" },
  })
  readTableTypes(
    @Param({ schema: projectParams }) { projectId }: ProjectParams,
    @Query({ schema: branchQuery }) { branch }: BranchQuery,
  ) {
    return this.types.read(projectId, branch);
  }

  /** Gives a table its type, takes it off, or matches its columns again, as drafts of the branch. */
  @Route.put("projects/:projectId/table-types", {
    returns: { schema: changedTableTypeSchema, id: "ChangedTableType" },
    errors: {
      409: "A column that does not answer what is asked, a type another table has, or a protected branch (branch_protected)",
    },
  })
  setTableType(
    @Param({ schema: projectParams }) { projectId }: ProjectParams,
    @Body({ schema: setTableTypeSchema }) body: SetTableType,
  ) {
    return this.types.set(projectId, body);
  }
}
