import {
  Ban,
  Hourglass,
  LogIn,
  Maximize,
  Minus,
  Plus,
  RotateCcw,
  Workflow,
  Zap,
} from "lucide-react";
import {
  type PointerEvent,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";

import { ListHead, SearchField } from "#src/components/list-head";
import { STATUS_TEXT } from "#src/components/status";
import { Button } from "#src/components/ui/button";
import { Combobox } from "#src/components/ui/combobox";
import { IconButton } from "#src/components/ui/icon-button";
import { formatCount } from "#src/lib/format";
import { cn } from "#src/lib/utils";

import { type FluxChains, matchOf, startText } from "./chains";
import { EVENT_ICON, StartLabel } from "./chains-view";
import type { FluxGraph } from "./graph";
import { type GraphEdge, graphLayout, type PlacedNode } from "./graph-layout";

/** Around the graph, inside its frame. */
const MARGIN = 24;
/** How far the graph zooms out and in, and by how much a click goes. */
const ZOOM_MIN = 0.4;
const ZOOM_MAX = 2;
const ZOOM_STEP = 0.2;

/**
 * The line of an edge, from the right of a box to the left of the next; one that goes back (a loop,
 * a wait unblocked by an event drawn after it) leaves on the right and comes in on the left too,
 * around both boxes.
 */
function pathOf(from: PlacedNode, to: PlacedNode) {
  const x1 = from.x + from.width;
  const y1 = from.y + from.height / 2;
  const x2 = to.x;
  const y2 = to.y + to.height / 2;
  const reach = Math.max(36, Math.abs(x2 - x1) / 2);
  return {
    d: `M ${x1} ${y1} C ${x1 + reach} ${y1}, ${x2 - reach} ${y2}, ${x2} ${y2}`,
    middle: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 },
  };
}

/**
 * The Flux as a graph (mockup A, chosen on 2026-12-21): what starts each workflow, the workflows,
 * the events between them, on a canvas that zooms and that the pointer drags. A workflow or an
 * event chooses itself, whose detail the page opens beside; a start chooses its workflow. The
 * filter outlines what it finds and greys out the rest; an application chosen greys out the
 * others.
 */
export function FluxGraphView({
  graph,
  model,
  words,
  application,
  selected,
  onWords,
  onApplication,
  onSelect,
  title,
  summary,
  views,
}: {
  graph: FluxGraph;
  model: FluxChains;
  words: string;
  application: string | undefined;
  selected: string | undefined;
  onWords: (words: string) => void;
  onApplication: (slug: string | undefined) => void;
  onSelect: (key: string) => void;
  title: string;
  summary: string;
  /** The switch between the views of the Flux. */
  views: ReactNode;
}) {
  const { t } = useTranslation(["flow", "common"]);
  // The size of the text and the pointer, read once: the boxes are as large as their text.
  const [screen] = useState(() => ({
    scale: Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1,
    coarse: matchMedia("(pointer: coarse)").matches,
  }));
  const layout = useMemo(() => graphLayout(graph, model, screen), [graph, model, screen]);
  const byKey = useMemo(
    () => new Map(layout.nodes.map((placed) => [placed.node.key, placed])),
    [layout],
  );
  const [zoom, setZoom] = useState(1);
  const [hovered, setHovered] = useState<string>();
  const scroller = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number }>(null);
  const zoomTo = (next: number) =>
    setZoom(Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next)) * 100) / 100);
  const fit = () => {
    const box = scroller.current;
    if (box) zoomTo(Math.min(1, box.clientWidth / (layout.width + MARGIN * 2)));
  };

  // A graph a little wider than its frame is shown whole at first; a much wider one stays legible
  // and scrolls. Not on a touch screen, where its boxes would fall under the size of a finger.
  useLayoutEffect(() => {
    const box = scroller.current;
    const whole = layout.width + MARGIN * 2;
    if (!screen.coarse && box && box.clientWidth > 0 && whole > box.clientWidth) {
      setZoom(Math.max(0.8, Math.floor((box.clientWidth / whole) * 100) / 100));
    }
  }, [layout.width, screen.coarse]);

  const found = useMemo(() => {
    const keys = new Set<string>();
    for (const chain of model.chains) {
      const match = matchOf(chain, words);
      for (const key of match?.rows ?? []) keys.add(key);
      for (const name of match?.events ?? []) keys.add(`event:${name}`);
    }
    return keys;
  }, [model.chains, words]);
  const searching = words.trim() !== "";

  // What an application chosen keeps: its workflows, their starts, and the events they touch.
  const kept = useMemo(() => {
    if (application === undefined) return undefined;
    const keys = new Set<string>();
    for (const placed of layout.nodes) {
      const { node } = placed;
      if (node.kind !== "event" && node.row.application.slug === application) keys.add(node.key);
    }
    for (const edge of layout.edges) {
      if (keys.has(edge.from) && edge.to.startsWith("event:")) keys.add(edge.to);
      if (keys.has(edge.to) && edge.from.startsWith("event:")) keys.add(edge.from);
    }
    return keys;
  }, [application, layout]);
  // A start goes with its workflow: found, or greyed, with it.
  const dim = (key: string) =>
    (kept !== undefined && !kept.has(key)) ||
    (searching && !found.has(key.startsWith("start:") ? key.slice("start:".length) : key));

  // What the pointer or the choice is on: its lines, and the boxes at their other end.
  const focus = hovered ?? selected;
  const touches = (edge: GraphEdge) =>
    focus !== undefined &&
    (edge.from === focus ||
      edge.to === focus ||
      edge.from === `start:${focus}` ||
      edge.to === focus.replace(/^start:/, ""));

  const grab = (event: PointerEvent<HTMLDivElement>) => {
    const box = scroller.current;
    if (!box || event.pointerType !== "mouse" || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button")) return;
    drag.current = { x: event.clientX, y: event.clientY, left: box.scrollLeft, top: box.scrollTop };
    box.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const box = scroller.current;
    const from = drag.current;
    if (!box || !from) return;
    box.scrollLeft = from.left - (event.clientX - from.x);
    box.scrollTop = from.top - (event.clientY - from.y);
  };

  const width = layout.width + MARGIN * 2;
  const height = layout.height + MARGIN * 2;
  return (
    <div className="flex flex-col gap-3">
      <ListHead
        title={title}
        search={
          <SearchField
            label={t("graph.filter")}
            placeholder={t("filter.hint")}
            value={words}
            onChange={onWords}
          />
        }
        aside={views}
        filters={
          <label className="flex items-center gap-2 text-sm">
            <span className="text-muted-foreground">{t("common:words.application")}</span>
            <Combobox
              value={application ?? ""}
              onValueChange={(next) => onApplication(next || undefined)}
              options={[
                { value: "", label: t("filter.allApplications") },
                ...model.groups.map((group) => ({
                  value: group.application.slug,
                  label: group.application.name,
                })),
              ]}
            />
          </label>
        }
        note={summary}
      />
      {(searching || application !== undefined) && (
        <p role="status" className="text-sm text-muted-foreground">
          {searching && (
            <span>
              {found.size === 0 ? t("filter.none") : t("graph.found", { count: found.size })}
            </span>
          )}{" "}
          <button
            type="button"
            className="hit-area font-medium text-primary underline-offset-4 hover:underline"
            onClick={() => {
              onWords("");
              onApplication(undefined);
            }}
          >
            {t("filter.clear")}
          </button>
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="w-5 border-t border-muted-foreground" />
            {t("graph.legendStarts")}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="w-5 border-t border-dashed border-muted-foreground" />
            {t("graph.legendUnblocks")}
          </span>
          <span className="inline-flex items-center gap-1">
            <Zap aria-hidden className={EVENT_ICON} /> {t("legend.event")}
          </span>
        </p>
        <div className="flex items-center gap-1">
          <IconButton
            size="icon-sm"
            label={t("graph.zoomOut")}
            disabled={zoom <= ZOOM_MIN}
            onClick={() => zoomTo(zoom - ZOOM_STEP)}
          >
            <Minus aria-hidden />
          </IconButton>
          <span className="w-12 text-center font-mono text-xs">
            {t("common:units.percent", { value: Math.round(zoom * 100) })}
          </span>
          <IconButton
            size="icon-sm"
            label={t("graph.zoomIn")}
            disabled={zoom >= ZOOM_MAX}
            onClick={() => zoomTo(zoom + ZOOM_STEP)}
          >
            <Plus aria-hidden />
          </IconButton>
          <IconButton
            size="icon-sm"
            label={t("graph.zoomReset")}
            disabled={zoom === 1}
            onClick={() => zoomTo(1)}
          >
            <RotateCcw aria-hidden />
          </IconButton>
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={t("graph.fitLabel")}
            onClick={fit}
          >
            <Maximize aria-hidden /> {t("graph.fit")}
          </Button>
        </div>
      </div>
      {/* Its own scroller, reached by the keyboard too: the arrows move it, + and - zoom. */}
      <div
        ref={scroller}
        role="group"
        aria-label={t("graph.label")}
        tabIndex={0}
        data-scroll=""
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === "+" || event.key === "=") zoomTo(zoom + ZOOM_STEP);
          else if (event.key === "-") zoomTo(zoom - ZOOM_STEP);
          else if (event.key === "0") zoomTo(1);
        }}
        onPointerDown={grab}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        // Dots on the background, as a canvas: what is drawn on it is the graph, not a list.
        className="max-h-[70dvh] min-h-48 cursor-grab overflow-auto rounded-xl border bg-background bg-[radial-gradient(var(--color-border)_1px,transparent_1px)] bg-size-[16px_16px] outline-none focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
      >
        <div style={{ width: width * zoom, height: height * zoom }}>
          <div
            className="relative origin-top-left"
            style={{ width, height, transform: `scale(${zoom})` }}
          >
            <svg
              aria-hidden
              width={width}
              height={height}
              className="absolute inset-0 text-muted-foreground"
            >
              <defs>
                <marker
                  id="flux-arrow"
                  viewBox="0 0 8 8"
                  refX="7"
                  refY="4"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 8 4 L 0 8 z" fill="context-stroke" />
                </marker>
              </defs>
              <g transform={`translate(${MARGIN} ${MARGIN})`}>
                {layout.edges.map((edge) => {
                  const from = byKey.get(edge.from);
                  const to = byKey.get(edge.to);
                  if (!from || !to) return null;
                  const path = pathOf(from, to);
                  const on = touches(edge);
                  const waits = edge.kind === "unblocks";
                  return (
                    <g
                      key={edge.key}
                      data-edge={edge.kind}
                      className={cn(
                        "transition-opacity duration-base",
                        (dim(edge.from) || dim(edge.to) || (focus !== undefined && !on)) &&
                          "opacity-30",
                        on && "text-primary",
                      )}
                    >
                      <path
                        d={path.d}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={on ? 2 : 1.25}
                        strokeDasharray={waits ? "5 4" : undefined}
                        markerEnd="url(#flux-arrow)"
                      />
                      {/* Said on the line it is about, when it is pointed at or chosen: drawn on
                          every wait, it falls on the lines it crosses. */}
                      {waits && on && (
                        <text
                          x={path.middle.x}
                          y={path.middle.y - 6}
                          textAnchor="middle"
                          // Edged with the background, to be read over a line it crosses.
                          stroke="var(--color-background)"
                          strokeWidth={4}
                          paintOrder="stroke"
                          className="fill-current text-[0.625rem]"
                        >
                          {t("graph.unblocks")}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
            {layout.nodes.map((placed) => (
              <NodeBox
                key={placed.node.key}
                placed={placed}
                selected={selected}
                lit={found.has(placed.node.key) || hovered === placed.node.key}
                dim={dim(placed.node.key)}
                onHover={setHovered}
                onSelect={onSelect}
              />
            ))}
          </div>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{t("graph.hint")}</p>
    </div>
  );
}

/** A box of the graph, at its place: a start, a workflow, an event. */
function NodeBox({
  placed,
  selected,
  lit,
  dim,
  onHover,
  onSelect,
}: {
  placed: PlacedNode;
  selected: string | undefined;
  lit: boolean;
  dim: boolean;
  onHover: (key: string | undefined) => void;
  onSelect: (key: string) => void;
}) {
  const { t } = useTranslation("flow");
  const { node } = placed;
  const chosen = node.kind !== "start" && selected === node.key;
  const style = {
    left: placed.x + MARGIN,
    top: placed.y + MARGIN,
    width: placed.width,
    minHeight: placed.height,
  };
  const hover = {
    onMouseEnter: () => onHover(node.key),
    onMouseLeave: () => onHover(undefined),
    onFocus: () => onHover(node.key),
    onBlur: () => onHover(undefined),
  };
  const shared = cn(
    "absolute flex cursor-pointer items-center rounded-lg border bg-card text-left shadow-xs transition-[opacity,border-color] duration-base outline-none hover:border-muted-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
    lit && "ring-2 ring-primary/60",
    // A ring, not a tint: the grey of the slug would fall under 4.5:1 on a tinted box.
    chosen && "border-primary ring-1 ring-primary",
    // The whole node fades, so that a greyed one is not read for contrast (axe skips it); it is
    // deliberately see-through, the dots show: only a node at rest is opaque.
    dim && "opacity-40",
  );

  if (node.kind === "start") {
    const { row } = node;
    return (
      <button
        type="button"
        aria-label={t("graph.start", {
          start: startText({ kind: "trigger", row }),
          name: row.name,
        })}
        onClick={() => onSelect(row.key)}
        {...hover}
        className={cn(
          shared,
          "gap-1.5 bg-[color-mix(in_oklab,var(--color-muted)_40%,var(--color-card))] px-2 text-xs whitespace-nowrap",
        )}
        style={style}
      >
        <StartLabel start={{ kind: "trigger", row }} />
      </button>
    );
  }
  if (node.kind === "event") {
    const { event } = node;
    const unheard = event.listeners.length === 0 && event.waiters.length === 0;
    return (
      <button
        type="button"
        data-flux-card={node.key}
        aria-pressed={chosen}
        onClick={() => onSelect(node.key)}
        {...hover}
        className={cn(
          shared,
          "gap-1.5 rounded-full px-3 text-xs",
          unheard && "border-dashed border-muted-foreground/60",
        )}
        style={style}
      >
        {event.emitters.length === 0 && (
          <LogIn aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        )}
        <Zap aria-hidden className={EVENT_ICON} />
        <span className="min-w-0 font-mono wrap-break-word">{event.name}</span>
        {event.emitters.length === 0 && <span className="sr-only">{t("start.outside")}</span>}
        {unheard && <span className="sr-only">{t("link.unheard")}</span>}
      </button>
    );
  }
  const { row } = node;
  const named = row.name !== row.slug;
  return (
    <button
      type="button"
      data-flux-card={row.key}
      aria-pressed={chosen}
      onClick={() => onSelect(row.key)}
      {...hover}
      className={cn(shared, "flex-col items-stretch justify-center gap-0.5 px-2.5 py-1.5")}
      style={style}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <Workflow aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="min-w-0 text-[0.8rem] font-semibold wrap-break-word">{row.name}</span>
        {row.failed > 0 && (
          <span
            className={cn(
              "ml-auto shrink-0 rounded bg-status-failed/15 px-1 font-mono text-[0.7rem]",
              STATUS_TEXT.failed,
            )}
          >
            {formatCount(row.failed)}
            <span className="sr-only"> {t("card.failures", { count: row.failed })}</span>
          </span>
        )}
        {row.late && (
          <span className="ml-auto inline-flex shrink-0 items-center text-status-waiting">
            <Hourglass aria-hidden className="size-3" />
            <span className="sr-only">{t("card.late")}</span>
          </span>
        )}
      </span>
      {(named || row.disabled) && (
        <span className="flex min-w-0 items-center gap-1.5 pl-5 text-xs text-muted-foreground">
          {row.disabled && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded border px-1 text-[0.7rem]">
              <Ban aria-hidden className="size-3" /> {t("card.disabled")}
            </span>
          )}
          {named && <span className="min-w-0 font-mono wrap-break-word">{row.slug}</span>}
        </span>
      )}
    </button>
  );
}
