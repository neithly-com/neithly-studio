import { lookup } from "node:dns";

import { Module } from "@nestjs/common";

import { ApplicationsController } from "#src/projects/applications.controller";
import { ApplicationsService } from "#src/projects/applications.service";
import { BranchCommits } from "#src/projects/branches/branch-commits.service";
import { BranchMergesController } from "#src/projects/branches/branch-merges.controller";
import { BranchMergesService } from "#src/projects/branches/branch-merges.service";
import { BranchProtectionService } from "#src/projects/branches/branch-protection.service";
import { BranchesService } from "#src/projects/branches/branches.service";
import { DraftCommitChecks } from "#src/projects/branches/draft-commit-checks.service";
import { DraftMigrationsController } from "#src/projects/branches/draft-migrations.controller";
import { DraftMigrationsService } from "#src/projects/branches/draft-migrations.service";
import { DraftMovesController } from "#src/projects/branches/draft-moves.controller";
import { DraftMovesService } from "#src/projects/branches/draft-moves.service";
import { DraftsController } from "#src/projects/branches/drafts.controller";
import { DraftsService } from "#src/projects/branches/drafts.service";
import { ExtensionDocumentsService } from "#src/projects/branches/extension-documents.service";
import {
  ExtensionRegistryFeed,
  REGISTRY_FETCH,
} from "#src/projects/branches/extension-registry.feed";
import { ExtensionRestoreService } from "#src/projects/branches/extension-restore.service";
import { ExtensionScreensController } from "#src/projects/branches/extension-screens.controller";
import { ExtensionScreensService } from "#src/projects/branches/extension-screens.service";
import { ExtensionSimulationService } from "#src/projects/branches/extension-simulation.service";
import { PiecesService } from "#src/projects/branches/pieces.service";
import { ViewsService } from "#src/projects/branches/views.service";
import { ConfirmationsController } from "#src/projects/confirmations/confirmations.controller";
import { Confirmations } from "#src/projects/confirmations/confirmations.service";
import { KeyWarnings } from "#src/projects/confirmations/key-warnings.service";
import { DevVariablesService } from "#src/projects/dev/dev-variables.service";
import { DevController } from "#src/projects/dev/dev.controller";
import { DevService } from "#src/projects/dev/dev.service";
import { LOOKUP } from "#src/projects/environments/addresses";
import { AdminClient } from "#src/projects/environments/admin-client";
import { ConnectionTestsController } from "#src/projects/environments/connection-tests.controller";
import { EnvironmentApplicationsController } from "#src/projects/environments/environment-applications.controller";
import { EnvironmentHealthService } from "#src/projects/environments/environment-health";
import { EnvironmentRowsController } from "#src/projects/environments/environment-rows.controller";
import { EnvironmentRunsController } from "#src/projects/environments/environment-runs.controller";
import { EnvironmentSettingsController } from "#src/projects/environments/environment-settings.controller";
import { EnvironmentStateController } from "#src/projects/environments/environment-state.controller";
import { EnvironmentStatsController } from "#src/projects/environments/environment-stats.controller";
import { EnvironmentTablesController } from "#src/projects/environments/environment-tables.controller";
import { EnvironmentVariablesService } from "#src/projects/environments/environment-variables.service";
import { HiddenStatsService } from "#src/projects/environments/hidden-stats.service";
import { PeopleAccessController } from "#src/projects/environments/people/people-access.controller";
import { PeopleAccessService } from "#src/projects/environments/people/people-access.service";
import { PeopleLog } from "#src/projects/environments/people/people-log";
import { PersonExtensionsController } from "#src/projects/environments/people/person-extensions.controller";
import { PersonExtensionsService } from "#src/projects/environments/people/person-extensions.service";
import { RunActionsController } from "#src/projects/environments/run-actions.controller";
import { SecretColumnsService } from "#src/projects/environments/secret-columns.service";
import { TestModeController } from "#src/projects/environments/test-mode.controller";
import { JobsController } from "#src/projects/jobs.controller";
import { PackagesController } from "#src/projects/packages/packages.controller";
import { PackagesService } from "#src/projects/packages/packages.service";
import { ProjectImagesController } from "#src/projects/project-images.controller";
import { ProjectsController } from "#src/projects/projects.controller";
import { ProjectsService } from "#src/projects/projects.service";
import { ExecutorClient } from "#src/projects/repository/executor-client";
import { Formatter } from "#src/projects/repository/formatter";
import { KeyVault } from "#src/projects/repository/key-vault";
import { LanguageServerRelay } from "#src/projects/repository/language-server.relay";
import { RemoteAddresses } from "#src/projects/repository/remote-addresses";
import { RepositoryBranchesController } from "#src/projects/repository/repository-branches.controller";
import { RepositoryFilesController } from "#src/projects/repository/repository-files.controller";
import { HostClient } from "#src/projects/repository/repository-hosts";
import { RepositoryController } from "#src/projects/repository/repository.controller";
import { RepositoryService } from "#src/projects/repository/repository.service";
import { ToolCodeController } from "#src/projects/repository/tool-code.controller";
import { ToolCodeService } from "#src/projects/repository/tool-code.service";
import { ViewsController } from "#src/projects/views.controller";

/**
 * The projects of the platform, their applications and environments, where each environment
 * deploys each application, and the runs those report; the repository of each, which the
 * executor holds.
 */
@Module({
  controllers: [
    ProjectsController,
    ProjectImagesController,
    EnvironmentSettingsController,
    ConnectionTestsController,
    RepositoryController,
    RepositoryBranchesController,
    RepositoryFilesController,
    ToolCodeController,
    ExtensionScreensController,
    DraftsController,
    DraftMovesController,
    DraftMigrationsController,
    JobsController,
    ViewsController,
    EnvironmentRunsController,
    EnvironmentStatsController,
    EnvironmentTablesController,
    EnvironmentRowsController,
    EnvironmentApplicationsController,
    EnvironmentStateController,
    ApplicationsController,
    DevController,
    ConfirmationsController,
    TestModeController,
    RunActionsController,
    PeopleAccessController,
    PersonExtensionsController,
    BranchMergesController,
    PackagesController,
  ],
  // The extensions read the applications of each project, to tell which they serve, and ask the
  // executor to remove the tools of those gone.
  exports: [ApplicationsService, BranchCommits, DraftsService, ExecutorClient, RepositoryService],
  providers: [
    ProjectsService,
    ApplicationsService,
    HiddenStatsService,
    ViewsService,
    KeyVault,
    AdminClient,
    EnvironmentHealthService,
    EnvironmentVariablesService,
    SecretColumnsService,
    PeopleAccessService,
    PeopleLog,
    PersonExtensionsService,
    ExecutorClient,
    Formatter,
    RepositoryService,
    HostClient,
    RemoteAddresses,
    BranchProtectionService,
    BranchCommits,
    BranchesService,
    BranchMergesService,
    ToolCodeService,
    KeyWarnings,
    Confirmations,
    DraftCommitChecks,
    DraftMovesService,
    DraftMigrationsService,
    DraftsService,
    ExtensionScreensService,
    ExtensionRegistryFeed,
    { provide: REGISTRY_FETCH, useValue: (url: string, init?: RequestInit) => fetch(url, init) },
    ExtensionDocumentsService,
    ExtensionRestoreService,
    ExtensionSimulationService,
    PiecesService,
    PackagesService,
    DevService,
    DevVariablesService,
    LanguageServerRelay,
    { provide: LOOKUP, useValue: lookup },
  ],
})
export class ProjectsModule {}
