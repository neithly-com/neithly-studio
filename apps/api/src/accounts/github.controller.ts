import type { IncomingMessage, ServerResponse } from "node:http";

import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Query,
  Req,
  Res,
  SerializeOptions,
} from "@nestjs/common";
import {
  ApiConflictResponse,
  ApiFoundResponse,
  ApiNoContentResponse,
  ApiOkResponse,
} from "@nestjs/swagger";
import {
  type Account,
  githubAccountSchema,
  githubCallbackQuery,
  githubStartQuery,
  githubStatusSchema,
} from "@repo/schemas";
import type { z } from "zod";

import { GithubService } from "#src/accounts/github.service";
import { agentOf, sessionCookie } from "#src/accounts/session-cookie";
import { ForReaders, NoKeys, Open, type SignedInRequest } from "#src/accounts/signed-in.guard";
import { refuse } from "#src/refusals";

/** The cookie that holds the state of the trip to GitHub, in the browser that started it. */
const STATE_COOKIE = "neithly_studio_github";

function stateOf(request: Pick<IncomingMessage, "headers">) {
  for (const part of (request.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === STATE_COOKIE) return part.slice(at + 1).trim();
  }
  return undefined;
}

const stateCookie = (request: Pick<IncomingMessage, "headers">, value: string, seconds: number) =>
  [
    `${STATE_COOKIE}=${value}`,
    // Lax, so that it comes back with the redirect of GitHub, a navigation from another site.
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${seconds}`,
    ...(request.headers["x-forwarded-proto"] === "https" ? ["Secure"] : []),
  ].join("; ");

function accountOf(request: SignedInRequest): Account {
  if (!request.account) throw refuse.unauthorized("sign_in_first", "Sign in first");
  return request.account;
}

/**
 * Sign in with GitHub (ADR 0039). The two routes of the trip are navigations of the browser, so
 * they answer with redirects to the console, which says the result (`?github=`).
 */
@Controller()
export class GithubController {
  constructor(@Inject(GithubService) private readonly github: GithubService) {}

  @Get("session/github")
  @Open()
  @SerializeOptions({ schema: githubStatusSchema })
  @ApiOkResponse({ standardSchema: githubStatusSchema.meta({ id: "GithubStatus" }) })
  readGithubSignIn() {
    return { enabled: this.github.enabled() };
  }

  /** Sends the browser to GitHub, to sign in, to link its account, or to accept an invitation. */
  @Get("session/github/start")
  @Open()
  @ApiFoundResponse({ description: "To GitHub, or back to the console if it is not offered" })
  async startGithub(
    @Query({ schema: githubStartQuery }) query: z.output<typeof githubStartQuery>,
    @Req() request: IncomingMessage,
    @Res() response: ServerResponse,
  ) {
    const trip = this.github.enabled()
      ? await this.github.start(request, query.intent, query.token)
      : undefined;
    if (!trip) {
      response.writeHead(302, { location: "/?github=refused" }).end();
      return;
    }
    response
      .writeHead(302, { location: trip.url, "set-cookie": stateCookie(request, trip.state, 600) })
      .end();
  }

  /** Where GitHub sends the browser back, with its code: the end of the trip. */
  @Get("session/github/callback")
  @Open()
  @ApiFoundResponse({ description: "Back to the console, with the result in `?github=`" })
  async finishGithub(
    @Query({ schema: githubCallbackQuery }) query: z.output<typeof githubCallbackQuery>,
    @Req() request: IncomingMessage,
    @Res() response: ServerResponse,
  ) {
    const end = await this.github.finish(request, query, stateOf(request));
    response
      .writeHead(302, {
        location: end.to,
        "set-cookie": [
          stateCookie(request, "", 0),
          ...(end.session ? [sessionCookie(request, end.session)] : []),
        ],
      })
      .end();
  }

  @Get("account/github")
  @ForReaders()
  @SerializeOptions({ schema: githubAccountSchema })
  @ApiOkResponse({ standardSchema: githubAccountSchema.meta({ id: "GithubAccount" }) })
  async readGithubAccount(@Req() request: SignedInRequest) {
    return this.github.linked(accountOf(request).id);
  }

  @Delete("account/github")
  @ForReaders()
  @NoKeys()
  @HttpCode(204)
  @ApiNoContentResponse({ description: "GitHub is unlinked" })
  @ApiConflictResponse({ description: "The account has no password and no passkey" })
  async unlinkGithub(@Req() request: SignedInRequest) {
    await this.github.unlink(accountOf(request).id, agentOf(request));
  }
}
