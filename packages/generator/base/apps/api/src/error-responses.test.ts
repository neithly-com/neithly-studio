import type { OpenAPIObject } from "@nestjs/swagger";
import { describe, expect, it } from "vitest";

import { addErrorResponses } from "./error-responses";

const operation = (over: object = {}) => ({ responses: { "200": { description: "" } }, ...over });

const documented = (paths: OpenAPIObject["paths"]) =>
  addErrorResponses({ openapi: "3.0.0", info: { title: "API", version: "1" }, paths });

const statuses = (document: OpenAPIObject, path: string, method: "get" | "post") =>
  Object.keys(document.paths[path]![method]!.responses).toSorted();

describe("addErrorResponses", () => {
  it("says what a write with an input behind the key can answer", () => {
    const document = documented({
      "/orders": {
        post: operation({ requestBody: { content: {} }, security: [{ "api-key": [] }] }),
      },
    });

    expect(statuses(document, "/orders", "post")).toEqual([
      "200",
      "400",
      "401",
      "409",
      "422",
      "503",
      "default",
    ]);
    expect(document.components?.schemas).toHaveProperty("ApiError");
  });

  it("says no refusal of a write, of a key or of an input on a public read with none", () => {
    const document = documented({ "/orders": { get: operation() } });

    expect(statuses(document, "/orders", "get")).toEqual(["200", "503", "default"]);
  });

  it("keeps the words of what a route declares, and gives it the shape of the body", () => {
    const document = documented({
      "/orders": {
        post: operation({ responses: { "409": { description: "Out of stock" } } }),
      },
    });

    expect(document.paths["/orders"]!.post!.responses["409"]).toMatchObject({
      description: "Out of stock",
      content: { "application/json": { schema: { $ref: "#/components/schemas/ApiError" } } },
    });
  });

  it("leaves the routes of the tool as they are", () => {
    const document = documented({
      "/health": { get: operation() },
      "/admin/v1/meta": { get: operation() },
    });

    expect(statuses(document, "/health", "get")).toEqual(["200"]);
    expect(statuses(document, "/admin/v1/meta", "get")).toEqual(["200"]);
  });
});
