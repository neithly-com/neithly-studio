import { readFile } from "@repo/element-index";

import type { Api } from "#src/api";
import { type FileRead, repository } from "#src/files";

const APP_MODULE = /^apps\/([^/]+)\/src\/.+\.module\.ts$/;
const ROOT = /\/src\/app\.module\.ts$/;

/**
 * The modules of the applications that no other module (nor `main.ts`) imports, each as a warning:
 * Nest never loads them, so their workflows and routes do not run, and nothing else says so.
 */
export async function unloadedModules(api: Api, project: string, branch: string) {
  const { paths, truncated } = (await api.get(`${repository(project)}/files`, { branch })) as {
    paths: string[];
    truncated?: boolean;
  };
  // A list cut short may miss the module that imports another.
  if (truncated) return [];
  const modules = paths.filter((path) => APP_MODULE.test(path));
  const importers = [
    ...modules,
    ...paths.filter((path) => /^apps\/[^/]+\/src\/main\.ts$/.test(path)),
  ];
  const imported = new Set<string>();
  await Promise.all(
    importers.map(async (path) => {
      const file = (await api.get(`${repository(project)}/file`, { branch, path })) as FileRead;
      const app = path.split("/")[1]!;
      for (const from of Object.values(readFile(path, file.content ?? "").imports)) {
        imported.add(`${app}:${from}`);
      }
    }),
  );
  return modules
    .filter((path) => !ROOT.test(path))
    .filter((path) => {
      const [, app] = APP_MODULE.exec(path)!;
      const inside = path.slice(`apps/${app}/src/`.length, -".ts".length);
      return !imported.has(`${app}:#src/${inside}`);
    })
    .map((path) => ({
      severity: "warning",
      code: "module-not-imported",
      path,
      message: `No module imports ${path}: Nest does not load it, so its workflows and routes do not run. Add its class to the imports of app.module.ts or of the module above it`,
    }));
}
