import { Body, Controller, Inject, Param, UseFilters } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import {
  type AdminRowValues,
  adminDeletedSchema,
  adminInsertedRowsSchema,
  adminRowSchema,
  type DeleteRows,
  deleteRowsSchema,
  type InsertRow,
  type InsertRows,
  insertRowSchema,
  insertRowsSchema,
  type TableParams,
  tableParamsSchema,
  type UpdateRow,
  updateRowSchema,
} from "@repo/schemas";
import type { z } from "zod";

import { AdminClient, EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { OnARowWrite } from "#src/projects/environments/on-an-environment";
import { SecretColumnsService } from "#src/projects/environments/secret-columns.service";
import { ProjectsService } from "#src/projects/projects.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { Route } from "#src/routes/route";

/** A row of a table, as the admin API of an environment writes it. */
type Row = AdminRowValues;

/** A row without the columns in `names`. */
function withoutColumns(row: Row, names: ReadonlySet<string>): Row {
  return Object.fromEntries(Object.entries(row).filter(([name]) => !names.has(name)));
}

/** The rows of a table written through the admin API of an environment (revision 6). */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class EnvironmentRowsController {
  constructor(
    @Inject(ProjectsService) private readonly projects: ProjectsService,
    @Inject(AdminClient) private readonly admin: AdminClient,
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
    @Inject(SecretColumnsService) private readonly secrets: SecretColumnsService,
  ) {}

  /**
   * Revision 6: a row added to a table, a column left out taking its default. Refused in a
   * protected environment (403) before the project is asked, and by a project whose API does not
   * write its data (ADMIN_DATA_WRITES). Sent once, as every write: EnvironmentReader.write.
   */
  @Route.post(":projectId/environments/:environmentId/tables/:table/rows", {
    returns: { relayed: adminRowSchema, id: "AdminRow" },
  })
  @OnARowWrite()
  insertEnvironmentRow(
    @Param({ schema: tableParamsSchema }) params: TableParams,
    @Body({ schema: insertRowSchema }) body: InsertRow,
  ) {
    return this.write(params, "POST", body, adminRowSchema, (sent, names) => ({
      ...sent,
      row: withoutColumns(sent.row, names),
    }));
  }

  /**
   * Revision 15: rows added to a table, all or none: the project's refusal says which row
   * (« Row 3: … »). Refused as a row is, and by a project before revision 15 (424 `outdated`).
   */
  @Route.post(":projectId/environments/:environmentId/tables/:table/rows/batch", {
    returns: { relayed: adminInsertedRowsSchema, id: "AdminInsertedRows" },
  })
  @OnARowWrite()
  insertEnvironmentRows(
    @Param({ schema: tableParamsSchema }) params: TableParams,
    @Body({ schema: insertRowsSchema }) body: InsertRows,
  ) {
    return this.write(
      params,
      "POST",
      body,
      adminInsertedRowsSchema,
      (sent, names) => ({ ...sent, rows: sent.rows.map((row) => withoutColumns(row, names)) }),
      "rows.batch",
    );
  }

  /** Revision 6: a row changed, named by its primary key: none such is a 404. */
  @Route.patch(":projectId/environments/:environmentId/tables/:table/rows", {
    returns: { relayed: adminRowSchema, id: "AdminRow" },
  })
  @OnARowWrite()
  updateEnvironmentRow(
    @Param({ schema: tableParamsSchema }) params: TableParams,
    @Body({ schema: updateRowSchema }) body: UpdateRow,
  ) {
    return this.write(params, "PATCH", body, adminRowSchema, (sent, names) => ({
      ...sent,
      row: withoutColumns(sent.row, names),
    }));
  }

  /** Revision 6: rows deleted, each named by its primary key, and how many were. */
  @Route.delete(":projectId/environments/:environmentId/tables/:table/rows", {
    returns: { relayed: adminDeletedSchema, id: "AdminDeleted" },
  })
  @OnARowWrite()
  deleteEnvironmentRows(
    @Param({ schema: tableParamsSchema }) params: TableParams,
    @Body({ schema: deleteRowsSchema }) body: DeleteRows,
  ) {
    return this.write(params, "DELETE", body, adminDeletedSchema, (sent) => sent);
  }

  /**
   * A write of the rows of a table: refused in a protected environment, then sent once. The row
   * a write answers with is a read of it, so `hide` takes the secret columns out of it.
   */
  private async write<Schema extends z.ZodType>(
    params: TableParams,
    method: "POST" | "PATCH" | "DELETE",
    body: unknown,
    schema: Schema,
    hide: (sent: z.output<Schema>, names: ReadonlySet<string>) => z.output<Schema>,
    /** Revision 15: rows added by the hundred, at their own address. */
    batch?: "rows.batch",
  ): Promise<z.output<Schema>> {
    await this.projects.refuseProtected(params);
    return this.health.write(params, async (target) => {
      await this.admin.require(target, "tables");
      if (batch) await this.admin.require(target, batch);
      const path = `tables/${params.table}/rows${batch ? "/batch" : ""}`;
      const sent = await this.admin.send(target, method, path, body, schema);
      const secret = (await this.secrets.of(params)).get(params.table);
      return secret === undefined ? sent : hide(sent, secret);
    });
  }
}
