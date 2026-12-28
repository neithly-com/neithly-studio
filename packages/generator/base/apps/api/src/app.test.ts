// piece:engine
import { once } from "node:events";

// end piece:engine
import {
  Controller,
  Get,
  Global,
  type INestApplication,
  Module,
  Req,
  SerializeOptions,
  type Type,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { ApiOkResponse } from "@nestjs/swagger";
// piece:engine
import type { Redis } from "ioredis";
// end piece:engine
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { z } from "zod";

import { AppModule } from "#src/app.module";
import { APP_OPTIONS, configureApp, createOpenApiDocument } from "#src/app.setup";
import { startApp } from "#src/testing";
// piece:engine
import { VALKEY } from "#src/valkey";
// end piece:engine

const declared = z.object({ id: z.string() }).meta({ id: "ProbeDeclared" });

/** A route with a parameter written before a literal one, as workflows sorted by id can be. */
@Controller("probe")
class RouteProbeController {
  @Get("caller/address")
  probeCaller(@Req() caller: { ip?: string }) {
    return { ip: caller.ip };
  }

  @Get(":id")
  probeById() {
    return { route: "by id" };
  }

  @Get("declared/one")
  @SerializeOptions({ schema: declared })
  @ApiOkResponse({ standardSchema: declared })
  probeDeclared() {
    return { id: "a", secret: "not declared" };
  }

  @Get("latest")
  probeLatest() {
    return { route: "latest" };
  }
}

/**
 * What `ExtensionsModule` of the SDK provides under that name, as far as the app uses it. Its route
 * is one no extension mounts: those the project adds are in the document too.
 */
const EXTENSION_USERS = Symbol.for("nocode.extension-users");

@Global()
@Module({
  providers: [
    {
      provide: EXTENSION_USERS,
      useValue: {
        checkPeople: () => {},
        openApiPaths: () => ({
          "/probe-extension/sign-in": {
            post: { summary: "Sign in", responses: { 200: { description: "ok" } } },
          },
          "/health": { post: { summary: "not the one of the controller" } },
        }),
      },
    },
  ],
  exports: [EXTENSION_USERS],
})
class ExtensionsProbeModule {}

/** The app as `server.ts` makes it, with what `imports` adds. */
async function bootstrapped(imports: Type<unknown>[]) {
  @Module({ imports: [AppModule, ...imports] })
  class Root {}
  const created = await NestFactory.create(Root, { ...APP_OPTIONS, logger: false });
  const configured = configureApp(created);
  await configured.init();
  return configured;
}

let app: INestApplication;

beforeAll(async () => {
  app = await startApp({ controllers: [RouteProbeController] });
  // piece:engine
  // As a deployment waits for /health, which counts a connection still being made as down.
  const valkey = app.get<Redis>(VALKEY);
  if (valkey.status !== "ready") {
    await once(valkey, "ready");
  }
  // end piece:engine
});

afterAll(async () => {
  await app?.close();
});

describe("API", () => {
  it("reports its dependencies as up", async () => {
    await request(app.getHttpServer()).get("/health").expect(200);
  });

  it("answers a literal route before a route with a parameter, whatever their order", async () => {
    const { body } = await request(app.getHttpServer()).get("/probe/latest").expect(200);

    expect(body).toEqual({ route: "latest" });
  });

  it("takes the caller a proxy of the private network names, for its rate limits", async () => {
    const { body } = await request(app.getHttpServer())
      .get("/probe/caller/address")
      .set("X-Forwarded-For", "192.0.2.7")
      .expect(200);

    expect(body).toEqual({ ip: "192.0.2.7" });
  });

  // What the guide asks of a route written by hand (« Who can call a route »).
  it("describes the answer a route written by hand declares, and answers only that", async () => {
    const { paths, components } = createOpenApiDocument(app);

    expect(paths["/probe/declared/one"]?.get?.responses["200"]).toMatchObject({
      content: {
        "application/json": { schema: { $ref: "#/components/schemas/ProbeDeclared" } },
      },
    });
    expect(components?.schemas?.["ProbeDeclared"]).toMatchObject({ required: ["id"] });
    const { body } = await request(app.getHttpServer()).get("/probe/declared/one").expect(200);
    expect(body).toEqual({ id: "a" });
  });

  it("lists in its document the routes the extensions mount, and keeps those of the controllers", async () => {
    const withExtensions = await bootstrapped([ExtensionsProbeModule]);
    try {
      const { paths } = createOpenApiDocument(withExtensions);

      expect(paths["/probe-extension/sign-in"]?.post?.summary).toBe("Sign in");
      // The controller of /health answers first, so its method is the one the document keeps.
      expect(paths["/health"]?.get).toBeDefined();
    } finally {
      await withExtensions.close();
    }
  });

  // As the server makes it: an app of `NestFactory.create` exits the process on a token it does not
  // know, which the app of a test module only throws. A project with no extension has none.
  it("makes its document in a project with no extension, as the server starts it", async () => {
    // The exit is what a server would do: the test runner turns it into an error that a `catch`
    // would hide, so it is watched itself.
    const exit = vi.spyOn(process, "exit");
    onTestFinished(() => exit.mockRestore());
    const plain = await bootstrapped([]);
    try {
      expect(createOpenApiDocument(plain).paths["/probe-extension/sign-in"]).toBeUndefined();
      expect(exit).not.toHaveBeenCalled();
    } finally {
      await plain.close();
    }
  });

  it("rejects cross-site writes", async () => {
    await request(app.getHttpServer())
      .post("/health")
      .set("Sec-Fetch-Site", "cross-site")
      .expect(403);
  });
});
