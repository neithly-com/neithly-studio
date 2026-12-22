import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

import { trace } from "@opentelemetry/api";
import type { Db } from "@repo/db";
import { defineWorkflow, type Engine, WorkflowError } from "@repo/workflow";
import { createAdmin } from "@repo/workflow/admin";
import { httpRequest } from "@repo/workflow/runtime";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { DB } from "#src/database";
import { TELEMETRY } from "#src/instance";
import { startApp } from "#src/testing";
import { ENGINE } from "#src/workflows/workflows.module";

describe("the traces of the API", () => {
  const received: IncomingHttpHeaders[] = [];
  const service = createServer((request, response) => {
    received.push(request.headers);
    response.writeHead(204).end();
  });
  let url: string;

  beforeAll(async () => {
    // The SDK as main.ts starts it, with its instrumentations.
    await import("#src/telemetry");
    await new Promise<void>((resolve) => service.listen(0, "127.0.0.1", resolve));
    url = `http://127.0.0.1:${(service.address() as AddressInfo).port}/labels`;
  });

  afterAll(async () => {
    await TELEMETRY.shutdown();
    await new Promise((resolve) => service.close(resolve));
  });

  it("passes the trace of a request on to the service an httpRequest step calls", async () => {
    const tracer = trace.getTracer("telemetry-test");
    const traceId = await tracer.startActiveSpan("POST /orders", async (span) => {
      await httpRequest(
        { method: "POST", url, body: { order: 1 } },
        { idempotencyKey: "order-1", attempt: 1 },
      );
      span.end();
      return span.spanContext().traceId;
    });

    expect(traceId).toMatch(/^[0-9a-f]{32}$/);
    // W3C Trace Context: version, the trace, the span of the call, its flags.
    expect(received.at(-1)?.traceparent).toMatch(new RegExp(`^00-${traceId}-[0-9a-f]{16}-0[01]$`));
  });

  it("keeps the trace of a request with why its workflow refused it", async () => {
    const app = await startApp();
    try {
      const refuse = defineWorkflow({
        slug: "telemetry-refusal",
        trigger: { type: "http" },
        input: z.unknown(),
        run: async () => {
          throw new WorkflowError(409, "Already ordered");
        },
      });
      const tracer = trace.getTracer("telemetry-test");
      const traceId = await tracer.startActiveSpan("POST /orders", async (span) => {
        await app
          .get<Engine>(ENGINE)
          .runSync(refuse, {})
          .catch(() => undefined);
        span.end();
        return span.spanContext().traceId;
      });

      const admin = createAdmin(app.get<Db>(DB), { app: { id: "api" } });
      const [last] = (await admin.callProblems("telemetry-refusal")).problems;
      expect(last).toMatchObject({ status: 409, traceId });
    } finally {
      await app.close();
    }
  });
});
