// What a route answers to an input its schema refuses: the field, and why in English, as the
// refusals of the database are (gardening test of 2026-12-15, K20).
import { Body, Controller, Get, type INestApplication, Param, Post, Query } from "@nestjs/common";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { startApp } from "#src/testing";

const booking = z.object({
  quantite: z.number().min(1),
  note: z.string().max(3, "At most three letters"),
});

const open = z.looseObject({ note: z.string() });

const optional = z.object({ note: z.string().optional(), size: z.int().default(1) });

const search = z.object({
  page: z.int().min(1).default(1),
  price: z.number().nullable().optional(),
  open: z.boolean().optional(),
  ids: z.array(z.int()).optional(),
  label: z.string().optional(),
});

@Controller("validation-probe")
class ValidationProbeController {
  @Get()
  searchProbe(@Query({ schema: search }) query: z.output<typeof search>) {
    return query;
  }

  @Post("optional")
  probeOptional(@Body({ schema: optional }) body: z.output<typeof optional>) {
    return body;
  }

  @Post("open")
  probeOpen(@Body({ schema: open }) body: z.output<typeof open>) {
    return body;
  }

  @Post(":id")
  probeValidation(
    @Param({ schema: z.object({ id: z.uuid() }) }) { id }: { id: string },
    @Body({ schema: booking }) body: z.output<typeof booking>,
  ) {
    return { id, ...body };
  }
}

describe("an input its schema refuses", () => {
  let app: INestApplication;
  const post = (id: string, body: object) =>
    request(app.getHttpServer()).post(`/validation-probe/${id}`).send(body).expect(400);

  beforeAll(async () => {
    app = await startApp({ controllers: [ValidationProbeController] });
  });
  afterAll(() => app?.close());

  it("says the field and why in English, and a message of the schema as written (K20)", async () => {
    const ID = "01900000-0000-7000-8000-0000000000a1";
    const { body } = await post(ID, { quantite: 0, note: "Parc" });
    expect(body.message).toEqual([
      "quantite: Too small: expected number to be >=1",
      "note: At most three letters",
    ]);
    const wrongId = await post("12", { quantite: 1, note: "" });
    expect(wrongId.body.message).toEqual(["id: Invalid UUID"]);
  });

  it("refuses a field its body does not have, rather than drop it", async () => {
    const ID = "01900000-0000-7000-8000-0000000000a1";
    const { body } = await post(ID, { quantite: 1, note: "", telephone: "0600000000" });
    expect(body.message).toEqual([expect.stringContaining("telephone")]);
  });

  it("keeps the fields a `z.looseObject` does not name", async () => {
    const { body } = await request(app.getHttpServer())
      .post("/validation-probe/open")
      .send({ note: "a", more: 1 })
      .expect(201);
    expect(body).toEqual({ note: "a", more: 1 });
  });

  // A field left out said "Invalid input: expected number, received undefined" (#458).
  it("says a field left out is required, and still the type of one given wrong", async () => {
    const ID = "01900000-0000-7000-8000-0000000000a1";
    const { body } = await post(ID, { note: "Pré" });
    expect(body.message).toEqual(["quantite: Required"]);
    const wrongType = await post(ID, { quantite: "deux", note: "" });
    expect(wrongType.body.message).toEqual([
      "quantite: Invalid input: expected number, received string",
    ]);
  });

  // A POST with no body at all said a bare "Required", which named no field (H10).
  it("takes a request with no body when no field of the route is required", async () => {
    const { body } = await request(app.getHttpServer())
      .post("/validation-probe/optional")
      .expect(201);
    expect(body).toEqual({ size: 1 });
  });

  it("names the field a request with no body leaves out", async () => {
    const ID = "01900000-0000-7000-8000-0000000000a1";
    const { body } = await request(app.getHttpServer()).post(`/validation-probe/${ID}`).expect(400);
    expect(body.message).toEqual(["quantite: Required", "note: Required"]);
  });

  // A query is text: a GET route refused every number, boolean and list of its input.
  it("reads a number, a boolean and a list sent in the query", async () => {
    const { body } = await request(app.getHttpServer())
      .get("/validation-probe?page=2&price=1.5&open=false&ids=3&label=12")
      .expect(200);
    expect(body).toEqual({ page: 2, price: 1.5, open: false, ids: [3], label: "12" });
    const several = await request(app.getHttpServer())
      .get("/validation-probe?ids=3&ids=4")
      .expect(200);
    expect(several.body).toEqual({ page: 1, ids: [3, 4] });
  });

  it("refuses a text of the query that does not read as the type asked", async () => {
    const { body } = await request(app.getHttpServer())
      .get("/validation-probe?page=&open=yes&ids=a")
      .expect(400);
    expect(body.message).toHaveLength(3);
  });

  it("refuses a name the query does not know, so that a typo is not an answer to another question", async () => {
    const { body } = await request(app.getHttpServer()).get("/validation-probe?pgae=2").expect(400);
    expect(JSON.stringify(body.message)).toContain("pgae");
  });
});
