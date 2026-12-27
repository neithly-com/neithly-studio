import { Controller, Inject, Param, Query, Req, UseFilters } from "@nestjs/common";
import { ApiParam, ApiQuery, ApiTags } from "@nestjs/swagger";
import type { AdminTarget } from "@repo/environment-reader";
import { asQuery } from "@repo/environment-reader";
import {
  adminRowsSchema,
  adminTablesSchema,
  type EnvironmentParams,
  environmentParamsSchema,
  filteredColumns,
  filtersUseDuplicate,
  filtersUseGroups,
  filtersUseIn,
  MAX_ROWS,
  type RowsQuery,
  rowsQuerySchema,
  type TableParams,
  tableParamsSchema,
} from "@repo/schemas";

import type { SignedInRequest } from "#src/accounts/signed-in.guard";
import { AdminClient, EnvironmentErrorFilter } from "#src/projects/environments/admin-client";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { OnAnEnvironment } from "#src/projects/environments/on-an-environment";
import { SecretColumnsService } from "#src/projects/environments/secret-columns.service";
import { ExecutorErrorFilter } from "#src/projects/repository/executor-client";
import { refuse } from "#src/refusals";
import { Route } from "#src/routes/route";

/** The tables of the code of a project and their rows, as an environment's admin API gives them. */
@ApiTags("projects")
@UseFilters(EnvironmentErrorFilter, ExecutorErrorFilter)
@Controller("projects")
export class EnvironmentTablesController {
  constructor(
    @Inject(AdminClient) private readonly admin: AdminClient,
    @Inject(EnvironmentHealthService) private readonly health: EnvironmentHealthService,
    @Inject(SecretColumnsService) private readonly secrets: SecretColumnsService,
  ) {}

  /** Revision 6: the tables of the code of the project, which its APIs share, and their keys. */
  @Route.get(":projectId/environments/:environmentId/tables", {
    returns: { relayed: adminTablesSchema, id: "AdminTables" },
  })
  @OnAnEnvironment()
  async readEnvironmentTables(
    @Param({ schema: environmentParamsSchema }) params: EnvironmentParams,
  ) {
    return this.health.read(params, async (target) => {
      await this.admin.require(target, "tables");
      const [described, secret] = await Promise.all([
        this.admin.get(target, "tables", adminTablesSchema),
        this.secrets.of(params),
      ]);
      // A secret column is private whatever its code says: the console starts it hidden.
      return {
        ...described,
        tables: described.tables.map((table) => {
          const names = secret.get(table.name);
          if (names === undefined) return table;
          return {
            ...table,
            columns: table.columns.map((column) =>
              names.has(column.name) ? { ...column, private: true } : column,
            ),
          };
        }),
      };
    });
  }

  /**
   * Revision 6: a page of the rows of a table. A table the code does not declare is a 404; a
   * column or a value the project refuses, a 400.
   */
  @Route.get(":projectId/environments/:environmentId/tables/:table/rows", {
    returns: { relayed: adminRowsSchema, id: "AdminRows" },
  })
  @OnAnEnvironment()
  @ApiParam({ name: "table", required: true, schema: { type: "string" } })
  @ApiQuery({
    name: "limit",
    required: false,
    schema: { type: "integer", minimum: 1, maximum: MAX_ROWS },
  })
  @ApiQuery({ name: "offset", required: false, schema: { type: "integer", minimum: 0 } })
  @ApiQuery({ name: "sort", required: false, schema: { type: "string" } })
  @ApiQuery({ name: "order", required: false, schema: { type: "string", enum: ["asc", "desc"] } })
  @ApiQuery({
    name: "columns",
    required: false,
    description: "The only columns to give, by name and comma (at most ten): `id,name`",
    schema: { type: "string" },
  })
  @ApiQuery({
    name: "filter",
    required: false,
    description: 'The filters, all kept, in JSON: [{"column":"status","op":"eq","value":"paid"}]',
    schema: { type: "string" },
  })
  async listEnvironmentRows(
    @Param({ schema: tableParamsSchema }) params: TableParams,
    @Query({ schema: rowsQuerySchema }) query: RowsQuery,
    @Req() request: SignedInRequest,
  ) {
    return this.health.read(params, async (target) => {
      await this.admin.require(target, "tables");
      if (filtersUseIn(query.filter)) await this.admin.require(target, "rows.in");
      if (filtersUseGroups(query.filter)) await this.admin.require(target, "rows.groups");
      if (filtersUseDuplicate(query.filter)) await this.admin.require(target, "rows.duplicates");
      // The secret columns go to nobody; a reader is kept from the private ones too.
      const hidden = new Set([
        ...((await this.secrets.of(params)).get(params.table) ?? []),
        ...(request.account?.role === "reader"
          ? await this.privateColumns(target, params.table)
          : []),
      ]);
      // A sort or a filter on a column says what it holds, row after row; a column asked for by
      // name is refused the same way rather than left out, so that a label is never silently empty.
      const wanted = query.columns?.split(",");
      if (
        [query.sort, ...filteredColumns(query.filter), ...(wanted ?? [])].some(
          (name) => name && hidden.has(name),
        )
      ) {
        throw refuse.forbidden(
          "private_column",
          "This column is not given: it is private or secret",
        );
      }
      // `columns` is asked of the tool only: the application is not given it.
      const forTheApp = { ...query, columns: undefined };
      const page = await this.admin.get(target, `tables/${params.table}/rows`, adminRowsSchema, {
        query: asQuery(forTheApp),
        on404: "resource",
        on400: "relay",
      });
      if (hidden.size === 0 && wanted === undefined) return page;
      const shown = page.rows.map((row) =>
        Object.fromEntries(
          Object.entries(row).filter(
            ([name]) => !hidden.has(name) && (wanted === undefined || wanted.includes(name)),
          ),
        ),
      );
      return { ...page, rows: shown };
    });
  }

  /** The columns the code of an application marks private (revision 23) in one of its tables. */
  private async privateColumns(target: AdminTarget, table: string) {
    const { tables } = await this.admin.get(target, "tables", adminTablesSchema);
    const columns = tables.find((each) => each.name === table)?.columns ?? [];
    return new Set(columns.flatMap((column) => (column.private ? [column.name] : [])));
  }
}
