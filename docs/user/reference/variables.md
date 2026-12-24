# Variables

The variables an API reads, from its `.env`. `pnpm bootstrap` writes the ones you need on your machine.

| Variable                      | Holds                                                      | Without it                          |
| ----------------------------- | ---------------------------------------------------------- | ----------------------------------- |
| `PORT`                        | The port the API listens on                                | 3000                                |
| `LOG_LEVEL`                   | How much is logged                                         | `info`                              |
| `DATABASE_URL`                | The PostgreSQL database                                    | the API does not start              |
| `VALKEY_URL`                  | The Valkey of the queues                                   | the API does not start              |
| `VALKEY_PREFIX`               | The start of the keys, when projects share a Valkey        | `bull`                              |
| `API_KEY`                     | The key of the protected routes                            | they refuse every call              |
| `APPS_SECRET`                 | The secret the applications share                          | `@ForApps` routes refuse every call |
| `APP_URL_<ID>`                | The address of another application                         | calling it fails                    |
| `ADMIN_API_KEY`               | The key of the admin API the tool reads                    | the admin API is closed             |
| `ADMIN_DATA_WRITES`           | `on` or `off`: the admin API writes rows                   | on in development only              |
| `ADMIN_TEST_MODE`             | `on` or `off`: the test mode, which can reset the database | on in development only              |
| `API_DOCS`                    | `on` or `off`: `/swagger` answers anyone                   | on in development only              |
| `RUN_RETENTION_DAYS`          | How many days finished runs are kept; `0` keeps everything | 90                                  |
| `APP_COMMIT`                  | The commit that runs                                       | read with git in development        |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | Where traces and logs are sent                             | nowhere                             |

A key or a secret has 32 to 512 visible characters, with no space. Never commit a `.env` file.
