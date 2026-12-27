# The tool in one image (ADR 0021): Caddy, the API, the executor, Postgres and Valkey, which a
# small supervisor starts. Published at ghcr.io/neithly-com/neithly-studio (ADR 0040); from the
# root of the repository:
#   docker build -t neithly-studio .
#   docker run -d --name neithly-studio --restart unless-stopped -p 80:80 -p 443:443 -v neithly-studio-data:/data neithly-studio
# The versions are those of the stack: Node, Valkey and Caddy come from their official images.
FROM node:26.13.0-slim AS node
FROM valkey/valkey:9.1.3 AS valkey
FROM caddy:2.11.7-alpine AS caddy

FROM node AS base
# Corepack no longer ships with Node 25+, so pnpm is installed explicitly.
RUN npm install --global pnpm@12.16.1 turbo@2.11.10
ENV TURBO_TELEMETRY_DISABLED=1

FROM base AS prune
WORKDIR /repo
COPY . .
RUN turbo prune @repo/api @repo/web @repo/executor --docker

FROM base AS build
WORKDIR /repo
COPY --from=prune /repo/out/json/ .
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --ignore-scripts --store-dir /pnpm/store
# The packages of the image need only the lockfile: a change of code builds them no more.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm deploy --filter=@repo/api --prod --ignore-scripts --store-dir /pnpm/store /prod/api \
    && pnpm deploy --filter=@repo/executor --prod --ignore-scripts --store-dir /pnpm/store /prod/executor
COPY --from=prune /repo/out/full/ .
# The user guide, which the console shows (#567): it belongs to no workspace, so prune leaves it.
COPY docs/user docs/user
RUN pnpm turbo run build --filter=@repo/api --filter=@repo/web --filter=@repo/executor

FROM postgres:18.6
# git runs every action on the repositories, its certificates let it reach https remotes; tini
# is process 1 and reaps the orphans; setcap lets Caddy bind ports 80 and 443 without root;
# Node needs libatomic. The languages of the extensions are not here: the executor installs
# them in /data/toolchains when a project first needs them (ADR 0032).
RUN apt-get update \
    && apt-get install --yes --no-install-recommends \
      git ca-certificates tini libcap2-bin libatomic1 \
    && rm -rf /var/lib/apt/lists/*

# Node and npm, then pnpm, which installs and checks the projects at the version they ask for.
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=node /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/npm
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm \
    && ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx \
    && npm install --global pnpm@12.16.1 \
    && npm cache clean --force
COPY --from=valkey /usr/local/bin/valkey-server /usr/local/bin/valkey-cli /usr/local/bin/
COPY --from=caddy /usr/bin/caddy /usr/bin/caddy
RUN setcap cap_net_bind_service=+ep /usr/bin/caddy \
    && node --version && pnpm --version && valkey-server --version && caddy version

# The users of the services. Their numbers are fixed, out of the range of the projects' users
# (system users, below 1000): the files of the volume keep their owner from one image to the next.
RUN for entry in neithly-studio:1100 caddy:1101 valkey:1102; do \
      name="${entry%%:*}"; id="${entry##*:}"; \
      groupadd --gid "$id" "$name" \
      && useradd --uid "$id" --gid "$id" --no-create-home --home-dir /nonexistent \
        --shell /usr/sbin/nologin "$name"; \
    done

# Owned by root: the services read their code, never write it.
COPY --from=build /prod/api/package.json /app/api/
COPY --from=build /prod/api/node_modules /app/api/node_modules
COPY --from=build /repo/apps/api/dist /app/api/dist
COPY --from=build /prod/executor/package.json /app/executor/
COPY --from=build /prod/executor/node_modules /app/executor/node_modules
COPY --from=build /repo/apps/executor/dist /app/executor/dist
COPY --from=build /repo/apps/web/dist /srv
COPY LICENSE LICENSING.md /app/
# The licences of the programs copied above ask to go with them; those of the npm packages are in
# their folders, and the Debian ones under /usr/share/doc.
COPY --from=node /usr/local/LICENSE /app/licenses/node.txt
COPY docker/licenses /app/licenses
COPY apps/web/Caddyfile /etc/caddy/Caddyfile
# Node runs the supervisor as it is: it has no dependency.
COPY apps/supervisor/package.json /app/supervisor/
COPY apps/supervisor/src /app/supervisor/src
# The updater runs from this image too, in a container of its own (ADR 0046); it has no dependency.
COPY apps/updater/package.json /app/updater/
COPY apps/updater/src /app/updater/src

# What the image is, which the API compares with GitHub to tell a newer version (ADR 0040). The
# published images get them from .github/workflows/image.yml; one built by hand has none, and the
# console tells it to update from its source. Last, so a new version rebuilds no layer above.
ARG TOOL_VERSION=""
ARG TOOL_COMMIT=""
ARG TOOL_CHANNEL=""
ENV TOOL_VERSION=$TOOL_VERSION TOOL_COMMIT=$TOOL_COMMIT TOOL_CHANNEL=$TOOL_CHANNEL
LABEL org.opencontainers.image.source="https://github.com/neithly-com/neithly-studio" \
      org.opencontainers.image.version=$TOOL_VERSION \
      org.opencontainers.image.revision=$TOOL_COMMIT

ENV NODE_ENV=production
# All the data: the database, Valkey, the repositories of the projects, the certificates and the
# secrets. The only thing to back up.
VOLUME /data
EXPOSE 80 443
# The API answers once it reached its database and Valkey; it migrates first, which may be long. The
# executor is asked too: without it the console opens, but no project does.
# The updater runs this image too and inherits the check: its port answers when the tool's does not.
HEALTHCHECK --interval=10s --timeout=5s --start-period=5m --retries=5 \
    CMD ["node", "-e", "const ok = (port) => fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok); ok(3000).then((up) => up && ok(3200).catch(() => false), () => ok(process.env.PORT ?? 3300)).then((up) => process.exit(up ? 0 : 1), () => process.exit(1))"]
STOPSIGNAL SIGTERM
ENTRYPOINT ["tini", "--"]
CMD ["node", "/app/supervisor/src/main.ts"]
