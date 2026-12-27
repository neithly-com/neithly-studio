/**
 * The messages of adding and removing that the console says in its own words (#1730, #1776). The
 * API sends each as an English sentence, which the MCP and the command line print as it is, with
 * its code and values beside it (`said`), which the console translates. The templates here read a
 * sentence back into its code; the producers still write their own strings (#1794). The details of
 * a broken plan have no code: they are for the author of the extension.
 */

/** Tried in this order: a longer form comes before the one it contains. */
export const TEMPLATES = {
  brokenPlan: "The plan of {{extension}} is not valid",
  missingPackage:
    "The catalog of pnpm-workspace.yaml has no {{package}}, which {{extension}} needs",
  noDatabase: "The project has no packages/db/src/schema.ts: add the database to it first",
  spellingDropped:
    "The roles of the project spell one name twice: {{kept}} is kept and {{dropped}} is not, so people who have {{dropped}} get no role",
  setNotJson:
    "{{path}} is not a JSON object: the values the plan starts it with cannot be written into it",
  setCrossed:
    "{{path}} has {{key}} in {{at}}, which is not an object: the values the plan starts it with cannot be written",
  noApplication: "Choose at least one application",
  notModule: "{{id}} is not a module",
  nameTaken:
    "{{other}} is in the project already: {{id}} has its name, so its tables and variables would be the same",
  folderTaken: "{{folder}} is already in the project, and is not {{id}}",
  wrongKind: "apps/{{folder}} is a {{kind}} application: {{name}} is for {{kinds}}",
  wrongKindSet: "{{name}} is for {{kinds}}: apps/{{folder}} is a {{kind}} application",
  hookTakes: "{{point}} takes a {{operation}}, not a hook",
  noHookPointHook: "{{where}} has no hook point for the hook {{point}}",
  noHookPointProvider: "{{where}} has no hook point for a provider of the kind {{kind}}",
  noHookPoint: "{{where}} has no hook point for the {{operation}} {{file}}",
  lacksFile: "The extension lacks {{path}}, which its plan copies",
  replaced: "{{path}} is replaced: the version installed could not be read to keep your changes",
  scopeNoRules:
    "Permissions is not installed: Scope has no rules to mark, and narrows nothing until it is",
  scopeUnmarked: "{{path}} cannot be read: Scope is installed without its mark (scoped)",
  removedWithChanges: "{{path}} is removed with your changes: the new version no longer has it",
  catalogKept: "{{package}}: the project's {{kept}} is kept, the extension asks {{asked}}",
  otherMajor:
    "{{package}}: the project uses {{kept}} and {{extension}} needs {{asked}}, another major version: change the project's version first",
  settingElsewhere:
    "The setting {{setting}} goes from {{before}} to {{after}} in {{apps}} too: an extension has the same settings in the whole project",
  noManifest: "apps/{{folder}} has no package.json",
  tableTaken: "The table {{table}} is the table of {{other}} already",
  tableInProject:
    "The project has a table {{table}} already, in {{path}}: rename that of the extension",
  tableTwice: "Two tables of the module are named {{table}}",
  notRenamable: "{{table}}: The table is not declared the way modules do, so it cannot be renamed",
  badTableName: "{{table}}: {{name}} is not a table name: lower-case letters, digits and _",
  noColumn: "{{table}}: The table has no column {{column}}",
  badColumnName: "{{table}}: {{name}} is not a column name: lower-case letters, digits and _",
  columnNotRenamable:
    "{{table}}: The column {{column}} is not written the way modules do, so it cannot be renamed",
  columnTwice: "{{table}}: Two columns are named {{name}}",
  plugs: "It now plugs into {{point}}",
  unplugs: "It no longer plugs into {{point}}",
  overrideGone:
    "{{route}} is gone from this version: what the project changed on it is kept, in case it comes back",
  overrideBack: "{{route}} is back, with what the project had changed on it",
  overrideMoved: "{{route}} is now {{to}}: what the project changed on it is kept",
  noExtension: "The branch has no extension {{key}}",
  sameObject: "The nodes of {{key}} and of {{other}} would both be called {{object}}",
  sameFunction: "{{file}} and {{other}} would both be called {{name}}",
  routeTaken:
    "{{key}} and {{other}} would both answer {{route}}: give that route of {{other}} another path first",
  sameRoute: "{{key}} and {{other}} would both answer {{route}}",
  reservedPath:
    "{{key}} would answer {{route}}, a reserved path of the project: give that route another path, or the extension a base address",
  noRoute: "{{key}} has no route {{route}}",
  noAppModule: "apps/{{folder}} has no src/app.module.ts, which lists its extensions",
  noEngine:
    "apps/{{folder}} has no workflow engine, which {{id}} needs for its events or its workflows: add the workflows to it, or update the code of the tool, first",
  noSchedules:
    "The workflow engine of the project does not start a workflow at a time, which {{id}} asks: update the code of the tool first",
  eventField:
    "{{name}} {{version}} changes {{field}} in the event {{event}}, which a workflow under way may still read as it was: it cannot replace the version of the project",
  eventContent:
    "{{name}} {{version}} changes what the event {{event}} carries, which a workflow under way may still read as it was: it cannot replace the version of the project",
  eventKept:
    "{{name}} {{version}} no longer sends the event {{event}}, still used in {{files}}: it stays declared, and starts nothing any more",
  eventMaybeKept:
    "{{name}} {{version}} no longer sends the event {{event}}, which the project may still use: it stays declared, and starts nothing any more",
  workflowKept:
    "{{name}} {{version}} changes the workflow {{workflow}}: its runs under way end with the code they started with, kept in the project",
  workflowDropped:
    "{{name}} {{version}} no longer has the workflow {{workflow}}: its runs under way end with the code kept in the project, and nothing starts it any more",
  serviceMissing:
    "{{id}} asks for the service {{service}}, and no one answers it in apps/{{folder}}: each call fails until you choose who does in Project settings, Services",
  serviceNotAllowed:
    "{{id}} asks for the service {{service}}: each call fails until you allow it in Project settings, Services",
  notAsked: "{{id}} does not ask for the service {{service}}",
  serviceTaken: "{{name}} now answers the service {{service}}, which no one did",
  cannotAnswer: "{{who}} does not answer the service {{service}}",
  serviceField:
    "{{name}} {{version}} changes {{field}} in the service {{service}}, which others ask for and answer as it was: it cannot replace the version of the project",
  serviceContent:
    "{{name}} {{version}} changes what the service {{service}} takes or gives, which others ask for and answer as it was: it cannot replace the version of the project",
  serviceGone:
    "{{id}} uses the service {{service}}, which its extension would no longer bring: update or remove {{id}} first",
  serviceInUse:
    "{{path}} answers the service {{service}}, which goes with its extension: delete that file first",
  serviceNotRead:
    "{{id}} takes the service {{service}} in {{file}} in a way the tool cannot read, so the project could not agree to it: its author has to write import { … } from the extension in each file that uses it",
  noModuleImports:
    "{{path}} has no @Module({ imports: [...] }): add ExtensionsModule.forRoot(EXTENSIONS) to it by hand",
  tableNotThere: "{{path}} is not there: the table {{table}} cannot be kept",
  typeUnmatched: "{{name}} works on a table of the project: choose the one of the type {{type}}",
  signInLeftOut:
    "{{table}} holds the people who sign in, and {{name}} keeps accounts of its own: whoever signs in through it is refused",
  typeUnknown: "{{type}} is not a type that {{name}} asks for",
  needUnknown: "{{key}} asks for no column {{asked}} in the type {{type}}",
  typesUnread: "{{path}} is not written the way the tool does: match the tables in it by hand",
  typeTaken: "The type {{type}} is for one table, and {{table}} has it already",
  tableGone: "The project has no table {{table}}",
  tableIdentifier: "{{table}} has no column with one value per row to know its rows by",
  columnGone: "The table {{table}} has no column {{column}}",
  columnKind:
    "The column {{column}} holds {{type}}, and {{asked}} needs {{kind}}: choose another one, or a new column",
  columnUnmatched: "Choose the column of {{table}} for {{asked}}, or a new one",
  columnNotAdded: "The column {{column}} cannot be added to {{table}}: {{reason}}",
  tableNotCreated: "The table {{table}} cannot be created: {{reason}}",
  linkUnknown:
    "The table {{table}} cannot be kept: packages/db/src/table-types.ts no longer says which table it points at",
  keptImports: "{{file}} imports other files of the module: check {{folder}} builds",
  rulesMissing: "{{path}} is not there to read: removing Scope would open the rights it limited",
  rulesUnreadable:
    "{{path}} cannot be read: it cannot be marked as narrowed, so removing Scope would open the rights it limited",
  stillImports:
    "apps/{{app}} still imports {{package}}: it stays in its package.json, remove it there when the code no longer needs it",
  noProvider: "{{name}} needs {{capability}}, and no extension of the registry gives it",
  stuck:
    "{{name}} {{version}} is in the project, and {{wanted}} is asked: no release this tool takes goes that way, and it never goes back to an older one",
  noneListed: "No release of {{id}} that this version of the tool takes is listed",
  noRelease: "No release of {{id}} that this version of the tool takes is {{wanted}}",
  tooMany: "{{name}} would bring more than {{max}} extensions",
  goingAway:
    "{{name}} {{version}} is in the project and needs {{broken}} in a version that is going away: no release of {{name}} accepts the new one yet, so nothing is written",
  cycle: "These extensions need each other: {{loop}}",
  tooDeep: "{{name}} needs a chain of {{length}} extensions: at most {{max}} are allowed",
  unverified:
    "{{name}} is verified and needs {{id}}, which is not: a verified extension needs verified ones only",
  saysCannot: "{{name}} says it cannot live with {{other}}: {{reason}}",
  cannot: "{{name}} cannot live with {{other}}: {{reason}}",
  exclusive: "{{names}} give {{capability}}, which one extension at most may give",
  missingExtension: "{{name}} needs {{needed}}, which is not in the project",
  wrongRange: "{{name}} needs {{needed}} {{range}}, and the project has {{version}}",
  notShared: "{{name}} uses {{function}} of {{needed}}, which version {{version}} does not share",
  sharesNothing: "{{name}} imports {{needed}}, which shares nothing: it has no public.ts",
  noGiver: "{{name}} needs {{capability}}, which no extension of the project gives",
  chooseGiver: "Choose what gives {{capability}}",
  importFirst: "Import {{id}} {{version}} first",
  nothingToChange: "The branch has this version with these settings already",
  pendingImports: "{{ids}} must be imported first: its files are shown once it is",
  githubUnread:
    "GitHub did not give {{name}}, the version installed: without it your changes would be replaced. Try again.",
  typedCallsCut:
    "some calls of runExtensionNode may keep that form: the search of the project was cut short",
  stepStillCalls: "{{path}}, step {{step}}, still calls {{call}}: it fails without the extension",
  stillCalls: "{{path}} still calls {{call}}: it fails without the extension",
  stillUses: "{{path}} still uses the event {{event}}: it fails without the extension",
  callsCut: "some calls may not be listed: the search of the project was cut short",
  baseInvalid:
    "The base address {{base}} is not valid: start with a slash and use letters, digits, - and _ only, like /billing",
  newPersonField:
    "{{table}} has no column for {{field}}, which every way to sign in sends: choose one, or add it",
  newPersonSent:
    "{{file}} sends {{field}} to the workflow New person, which does not take it: add it to the input of the workflow, or stop sending it",
  newPersonNotWritten: "The workflow New person cannot be written: {{reason}}",
};

export type Message =
  | { code: "neededBy"; needers: string[]; needed: string }
  | { code: keyof typeof TEMPLATES; [value: string]: string };

const PLACEHOLDER = /\{\{(\w+)\}\}/g;

export function messageText(message: Message): string {
  if (message.code === "neededBy") {
    const { needers, needed } = message as { needers: string[]; needed: string };
    const one = needers.length === 1;
    return `${needers.join(", ")} ${one ? "needs" : "need"} ${needed}: remove ${one ? "it" : "them"} first, or together`;
  }
  const values = message as Record<string, string>;
  return TEMPLATES[message.code].replace(PLACEHOLDER, (_, name: string) => values[name] ?? "");
}

const NEEDED_BY = /^(.+) (?:needs|need) (\S+): remove (?:it|them) first, or together$/;

/** The values that never hold a space: they end the free value before them. */
const SINGLE_WORDS = new Set(["version", "operation", "id", "needed"]);

/** The pattern a template writes: each value by its name, a value said twice the same both times. */
function patternOf(template: string) {
  const seen = new Set<string>();
  const source = template
    .split(PLACEHOLDER)
    .map((part, index) => {
      if (index % 2 === 0) return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (seen.has(part)) return `\\k<${part}>`;
      seen.add(part);
      return `(?<${part}>${SINGLE_WORDS.has(part) ? "\\S+" : ".+?"})`;
    })
    .join("");
  return new RegExp(`^${source}$`, "s");
}

const PATTERNS = Object.entries(TEMPLATES).map(
  ([code, template]) => [code as keyof typeof TEMPLATES, patternOf(template)] as const,
);

/** What a sentence of the server says, when it is one of these. */
export function readMessage(text: string): Message | undefined {
  const needed = NEEDED_BY.exec(text);
  if (needed) return { code: "neededBy", needers: needed[1]!.split(", "), needed: needed[2]! };
  for (const [code, pattern] of PATTERNS) {
    const found = pattern.exec(text);
    if (found) return { ...found.groups, code };
  }
  return undefined;
}

/** The sentences among `texts` that carry a code, each with it. */
export function saidOf(texts: readonly string[]): { text: string; message: Message }[] {
  return texts.flatMap((text) => {
    const message = readMessage(text);
    return message ? [{ text, message }] : [];
  });
}
