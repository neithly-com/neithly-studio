ALTER TABLE "wf"."event_occurrences" DROP CONSTRAINT "event_occurrences_event_id_events_id_fkey";--> statement-breakpoint
ALTER TABLE "wf"."event_occurrences" DROP CONSTRAINT "event_occurrences_source_run_id_runs_id_fkey";--> statement-breakpoint
ALTER TABLE "wf"."runs" DROP CONSTRAINT "runs_workflow_id_workflows_id_fkey";--> statement-breakpoint
ALTER TABLE "wf"."runs" DROP CONSTRAINT "runs_trigger_occurrence_id_event_occurrences_id_fkey";--> statement-breakpoint
ALTER TABLE "wf"."runs" DROP CONSTRAINT "runs_workflow_version_fkey";--> statement-breakpoint
ALTER TABLE "wf"."steps" DROP CONSTRAINT "steps_run_id_runs_id_fkey";--> statement-breakpoint
ALTER TABLE "wf"."steps" DROP CONSTRAINT "steps_event_id_events_id_fkey";--> statement-breakpoint
ALTER TABLE "wf"."steps" DROP CONSTRAINT "steps_matched_occurrence_id_event_occurrences_id_fkey";--> statement-breakpoint
ALTER TABLE "wf"."workflow_versions" DROP CONSTRAINT "workflow_versions_workflow_id_workflows_id_fkey";--> statement-breakpoint
ALTER TABLE "wf"."workflow_versions" DROP CONSTRAINT "workflow_versions_trigger_event_id_events_id_fkey";--> statement-breakpoint
DROP TABLE "wf"."event_occurrences";--> statement-breakpoint
DROP TABLE "wf"."events";--> statement-breakpoint
DROP TABLE "wf"."runs";--> statement-breakpoint
DROP TABLE "wf"."steps";--> statement-breakpoint
DROP TABLE "wf"."workflow_versions";--> statement-breakpoint
DROP TABLE "wf"."workflows";--> statement-breakpoint
DROP SCHEMA "wf";
