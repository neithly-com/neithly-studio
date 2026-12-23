import { randomBytes } from "node:crypto";

import type { OpenApiDocument } from "@repo/environment-reader";

/**
 * Where the API of the tool serves the files of its own Swagger UI (`/docs`, main.ts), from
 * `/projects/:id/environments/:id/applications/:id/documentation`. Relative: the browser reaches
 * the API under a prefix (`/api`) that the API does not know.
 */
const SWAGGER_UI = "../../../../../../docs";

/** Data written in a `<script>` of a page: no `<` is left to close it or to open a comment. */
const inScript = (data: unknown) => JSON.stringify(data).replaceAll("<", String.raw`\u003c`);

/**
 * The documentation of an API as a page of the tool, from the OpenAPI document that API serves:
 * for Dev, whose address only the server of the tool reaches. The page and its scripts are the
 * tool's, never those the application serves: it runs on the origin of the console, where the code
 * of a project would act with the session of whoever opens it. For the same reason its policy
 * leaves it no request to send, and nothing on it tries a route: the test mode does.
 */
export function documentationPage(document: OpenApiDocument) {
  const nonce = randomBytes(16).toString("base64");
  const policy = [
    "default-src 'none'",
    `script-src 'self' 'nonce-${nonce}'`,
    // Swagger UI writes styles in its elements, and its style sheet holds its icons as data.
    "style-src 'self' 'unsafe-inline'",
    "img-src data:",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join("; ");
  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>API documentation</title>
    <link rel="stylesheet" href="${SWAGGER_UI}/swagger-ui.css" />
    <style>
      body { margin: 0; }
      /* The bar of the button Authorize, empty without it. */
      .swagger-ui .scheme-container { display: none; }
    </style>
  </head>
  <body>
    <div id="documentation"></div>
    <script src="${SWAGGER_UI}/swagger-ui-bundle.js"></script>
    <script nonce="${nonce}">
      SwaggerUIBundle({
        spec: ${inScript(document)},
        dom_id: "#documentation",
        supportedSubmitMethods: [],
        plugins: [{ wrapComponents: { authorizeBtn: () => () => null, authorizeOperationBtn: () => () => null } }],
      });
    </script>
  </body>
</html>
`;
  return { html, policy };
}
