import type { NodeCall, OutlineNode, SchemaField } from "@repo/element-index";
import { KeyRound, Lock, type LucideIcon, Puzzle, ShieldCheck, UserRound } from "lucide-react";
import { createContext, type ReactNode, useContext, useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { ElementIndex } from "#src/api/generated/api.schemas";
import { describe } from "#src/components/organigram/outline-words";

// The nodes the extensions of a project bring (ADR 0051), as the views of a workflow name them: a
// step that runs one has its name and its icon, and its drawer a form of its fields (ADR 0068).

/**
 * A node of a module of the project: `hash-password` of `neithly-com--basic-auth`, its name and
 * what it does in the language shown, its category, and the fields of its input.
 */
export interface KnownNode {
  extension: string;
  slug: string;
  label: string;
  does: string;
  category: string;
  icon: LucideIcon;
  /** The function the application calls it by, when it has it (ADR 0068). */
  call?: { object: string; function: string };
  /** Those of its input itself, not of an object in it. */
  fields: readonly SchemaField[];
  /** What the extension calls them, by name: those it labels. */
  fieldLabels: ReadonlyMap<string, string>;
}

/** The icons a node may name, as Lucide names them: another shows a piece of puzzle. */
const NODE_ICONS: Record<string, LucideIcon> = {
  "key-round": KeyRound,
  lock: Lock,
  "shield-check": ShieldCheck,
  "user-round": UserRound,
};

const NO_NODES: readonly KnownNode[] = [];

/** The nodes among the elements of a branch, as the application of the file at `path` calls them. */
export function useNodesOf(
  elements: ElementIndex["elements"] | undefined,
  path: string | undefined,
): readonly KnownNode[] {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const language = i18n.language.startsWith("fr") ? "fr" : "en";
    const app = /^apps\/([^/]+)\//.exec(path ?? "")?.[1];
    const nodes = (elements ?? []).flatMap((element): KnownNode[] => {
      if (element.kind !== "node" || element.extension === undefined) return [];
      const label = element.label?.[language] ?? element.slug;
      const call = element.calledAs?.find((each) => each.app === app);
      return [
        {
          extension: element.extension,
          slug: element.slug,
          label,
          does: element.description?.[language] ?? label,
          category: element.category ?? element.extension,
          icon: (element.icon && NODE_ICONS[element.icon]) || Puzzle,
          fields: (element.schema?.fields ?? []).filter((field) => field.parent === undefined),
          fieldLabels: new Map(
            Object.entries(element.fieldLabels ?? {}).map(([name, texts]) => [
              name,
              texts[language],
            ]),
          ),
          ...(call ? { call: { object: call.object, function: call.function } } : {}),
        },
      ];
    });
    return nodes.length === 0 ? NO_NODES : nodes.toSorted((a, b) => a.label.localeCompare(b.label));
  }, [elements, path, i18n.language]);
}

/**
 * The node a call runs, among those known: by the function, which a file just edited has before
 * the index names its node, else by the two names of the older form.
 */
function nodeOf(call: NodeCall | undefined, nodes: readonly KnownNode[]) {
  if (!call) return undefined;
  const { calls, extension, node: slug } = call;
  return nodes.find((node) =>
    calls
      ? node.call?.object === calls.object && node.call.function === calls.function
      : node.extension === extension && node.slug === slug,
  );
}

/** The node a step runs, when it runs that and nothing else. */
export const nodeOfStep = (node: OutlineNode, nodes: readonly KnownNode[]) =>
  node.kind === "step" && !node.database && !node.request && !node.actions?.length
    ? nodeOf(node.node, nodes)
    : undefined;

const NodesContext = createContext(NO_NODES);

/** Gives the views of a workflow under it the nodes its steps may run. */
export const KnownNodes = ({
  nodes,
  children,
}: {
  nodes: readonly KnownNode[];
  children: ReactNode;
}) => <NodesContext value={nodes}>{children}</NodesContext>;

/** The node of an extension a step runs, as the views name it; none for any other part. */
export const useNodeOfStep = (node: OutlineNode) => nodeOfStep(node, useContext(NodesContext));

/** What a part is, in the words of the editor: a step that runs a node has those of the node. */
export function useDescribed(node: OutlineNode): ReturnType<typeof describe> {
  const known = useNodeOfStep(node);
  const said = describe(node);
  return known ? { icon: known.icon, type: known.label, title: said.title } : said;
}
