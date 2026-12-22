import { assertConnected, defineJob } from "@repo/queue";
import type { Redis } from "ioredis";
import { z } from "zod";

import { BackgroundLoop } from "./background-loop";
import type { WorkflowDefinition } from "./registry";
import { WorkflowUnavailable } from "./store";
import { answersInTime } from "./wake";

const occurrenceSchema = z.object({ slug: z.string() });

/**
 * A start that fails (Postgres away) is tried again for about a quarter of an hour, where the
 * other jobs have fifteen seconds: nothing else would start this occurrence.
 */
const OCCURRENCE_RETRIES = { attempts: 11, backoff: { type: "exponential", delay: 1000 } };

/** The job of the occurrences of the schedules. Each app has its queue, as for its wake-ups. */
export function scheduleJobOf(app?: string) {
  return defineJob(app === undefined ? "wf-schedule" : `wf-schedule-${app}`, occurrenceSchema);
}

/** A workflow whose current version starts on a schedule. */
export interface Scheduled {
  slug: string;
  schedule: string;
  timezone: string;
}

/** The schedules of the code: those of the latest version of each workflow. */
export function scheduledOf(workflows: readonly WorkflowDefinition[]): Scheduled[] {
  const latest = new Map<string, WorkflowDefinition>();
  for (const workflow of workflows) {
    if (workflow.version > (latest.get(workflow.slug)?.version ?? 0)) {
      latest.set(workflow.slug, workflow);
    }
  }
  return [...latest.values()].flatMap(({ slug, trigger }) =>
    trigger.type === "cron" && trigger.schedule !== undefined
      ? [{ slug, schedule: trigger.schedule, timezone: trigger.timezone ?? "UTC" }]
      : [],
  );
}

/** The workflows that say they start on a schedule and give none: nothing starts them. */
export function unscheduledOf(workflows: readonly WorkflowDefinition[]): string[] {
  const scheduled = new Set(scheduledOf(workflows).map(({ slug }) => slug));
  const cron = workflows.filter(({ trigger }) => trigger.type === "cron");
  return [...new Set(cron.map(({ slug }) => slug))].filter((slug) => !scheduled.has(slug));
}

export interface SchedulesOptions {
  connection: Redis;
  app?: string | undefined;
  scheduled: readonly Scheduled[];
  /** Starts a run; the key makes one occurrence give one run. */
  trigger: (slug: string, idempotencyKey: string) => Promise<unknown>;
  logger: { warn(context: object, message: string): void };
  onQueueError: (error: Error) => void;
  intervalMs: number;
}

/**
 * The starts on a schedule, kept by BullMQ as job schedulers in Valkey, one per workflow. What the
 * code says is written there at the start of the worker, then checked again now and then: a
 * Valkey emptied, or not there at the start, gets them back.
 */
export function createSchedules(options: SchedulesOptions) {
  const { connection, scheduled, logger } = options;
  const job = scheduleJobOf(options.app);
  const { queue } = job.createQueue(connection);
  queue.on("error", options.onQueueError);
  const slugs = new Set(scheduled.map(({ slug }) => slug));
  let worker: ReturnType<typeof job.createWorker> | undefined;

  /** One scheduler that BullMQ refuses (an expression it cannot read) leaves the others. */
  async function register({ slug, schedule, timezone }: Scheduled) {
    const current = await answersInTime(queue.getJobScheduler(slug));
    // Written again only when it changed: writing it drops the occurrence that waits, the one
    // missed while no process ran included.
    if (current?.pattern === schedule && current.tz === timezone) {
      return;
    }
    try {
      await answersInTime(
        queue.upsertJobScheduler(
          slug,
          { pattern: schedule, tz: timezone },
          { name: queue.name, data: { slug }, opts: OCCURRENCE_RETRIES },
        ),
      );
    } catch (error) {
      logger.warn({ err: error, slug, schedule, timezone }, "A schedule could not be registered");
      // Not left at its former time, which the code and the admin API no longer say.
      await answersInTime(queue.removeJobScheduler(slug));
    }
  }

  async function sync() {
    assertConnected(connection);
    for (const one of scheduled) {
      await register(one);
    }
    for (const { key } of await answersInTime(queue.getJobSchedulers())) {
      if (!slugs.has(key)) {
        await answersInTime(queue.removeJobScheduler(key));
      }
    }
  }

  const loop = new BackgroundLoop(
    options.intervalMs,
    sync,
    (error) => logger.warn({ err: error }, "The schedules cannot be registered, and are retried"),
    () => logger.warn({}, "The schedules are registered again"),
  );

  return {
    /** One check of Valkey against the code, as the loop makes. */
    sync,

    start() {
      worker = job.createWorker(connection, async ({ slug }, { id }) => {
        // Left by a version of the app that scheduled it: the next pass removes its scheduler.
        if (!slugs.has(slug)) {
          return;
        }
        try {
          await options.trigger(slug, id);
        } catch (error) {
          // Disabled in the console: its occurrences pass without a run.
          if (!(error instanceof WorkflowUnavailable)) {
            throw error;
          }
        }
      });
      worker.on("error", options.onQueueError);
      worker.on("failed", (failed, error) => {
        logger.warn({ err: error, slug: failed?.data.slug }, "A scheduled start failed");
      });
      loop.start();
    },

    async stop() {
      await loop.stop();
      // Without Valkey, the loop of the worker is waiting for it, and would never end.
      await worker?.close(connection.status !== "ready");
      await queue.close();
    },
  };
}
