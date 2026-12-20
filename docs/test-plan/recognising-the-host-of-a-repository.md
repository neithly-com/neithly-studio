## Recognising the host of a repository

| Cond. | Expected                                                                                                                            | Status and test                                                                   |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| N     | GitHub, GitLab, Gitea, Forgejo or a plain git server is recognised from the address, or chosen by hand, and the settings say which. | covered: `api/projects/projects.test.ts`, `web/project-settings.test.tsx`         |
| B     | An answer of more than 64 KB is not read.                                                                                           | covered: `api/projects/repository-hosts.test.ts`                                  |
| I     | An unknown host: 400; no remote: 409.                                                                                               | covered: `api/projects/projects.test.ts`                                          |
| P     | An unreachable server does not prevent the link, and is not taken for a plain git server.                                           | covered: `api/projects/projects.test.ts`, `web/project-settings.test.tsx`         |
| S     | The token only goes to the server of its address, and no redirection is followed.                                                   | covered: `api/projects/projects.test.ts`, `api/projects/repository-hosts.test.ts` |
