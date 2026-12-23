// piece:database|engine
import { setTimeout as sleep } from "node:timers/promises";

// end piece:database|engine
import {
  Controller,
  Get,
  // piece:database|engine
  Inject,
  Logger,
  // end piece:database|engine
} from "@nestjs/common";
import {
  HealthCheck,
  HealthCheckService,
  // piece:database|engine
  HealthIndicatorService,
  // end piece:database|engine
} from "@nestjs/terminus";
// piece:database
import { type Db, pingDb } from "@repo/db";
// end piece:database
// piece:engine
import { pingConnection } from "@repo/queue";
import type { Redis } from "ioredis";
// end piece:engine

// piece:database
import { DB } from "#src/database";
// end piece:database
// piece:engine
import { VALKEY } from "#src/valkey";
// end piece:engine

// piece:database|engine
const PROBE_TIMEOUT_MS = 3000;
// end piece:database|engine

@Controller("health")
export class HealthController {
  // piece:database|engine
  private readonly logger = new Logger(HealthController.name);
  // end piece:database|engine

  constructor(
    private readonly health: HealthCheckService,
    // piece:database|engine
    private readonly indicators: HealthIndicatorService,
    // end piece:database|engine
    // piece:database
    @Inject(DB) private readonly db: Db,
    // end piece:database
    // piece:engine
    @Inject(VALKEY) private readonly valkey: Redis,
    // end piece:engine
  ) {}

  @Get()
  @HealthCheck()
  checkHealth() {
    return this.health.check([
      // piece:database
      () => this.probe("postgres", () => pingDb(this.db)),
      // end piece:database
      // piece:engine
      () => this.probe("valkey", () => pingConnection(this.valkey)),
      // end piece:engine
    ]);
  }

  // piece:database|engine
  private async probe(key: string, ping: () => Promise<unknown>) {
    const indicator = this.indicators.check(key);
    try {
      // A dependency that stops answering is down too: /health answers whatever hangs.
      await Promise.race([
        ping(),
        sleep(PROBE_TIMEOUT_MS, undefined, { ref: false }).then(() => {
          throw new Error(`No answer within ${PROBE_TIMEOUT_MS} ms`);
        }),
      ]);
      return indicator.up();
    } catch (error) {
      // In the logs only: the answer of /health names no host.
      this.logger.error({ err: error }, `${key} is down`);
      return indicator.down();
    }
  }
  // end piece:database|engine
}
