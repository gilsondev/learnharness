import type { PluginFrontendContext, PluginQuestionGradingOutcome, PluginQuestionMountContext } from "learnharness-plugin-api";
import { readMap, type ConceptMap, type ConceptMapPayload } from "./contract.ts";
import { readGrading, type Grading } from "./grading.ts";
import { bounds, layered, placeMissing } from "./layout.ts";
import { createSvg, drawScene, fitViewBox, LIVE_PALETTE, type Scene } from "./render.ts";

type AnsweredProps = PluginQuestionMountContext<ConceptMapPayload> & {
  readonly answer: unknown;
  readonly grading?: PluginQuestionGradingOutcome;
  readonly headerContainer?: HTMLElement;
};

/** The learner's map marked ✓/✗, with missing model items added in amber. */
export function gradedScene(map: ConceptMap, grading: Grading): Scene {
  const missing = placeMissing(map, grading);
  const learnerOf = new Map(grading.nodes.flatMap(node => node.matches ? [[node.matches, node.id] as const] : []));
  const pair = (a: string, b: string) => [a, b].sort().join("\n");
  const drawn = new Set(map.edges.map(edge => pair(edge.from, edge.to)));
  const end = (modelId: string) => learnerOf.get(modelId) ?? (missing.has(modelId) ? `missing:${modelId}` : undefined);
  return {
    nodes: [
      ...map.nodes.map(node => ({ ...node, status: grading.nodes.find(result => result.id === node.id)?.status })),
      ...[...missing.values()].map(node => ({ ...node, id: `missing:${node.id}`, status: "missing" as const })),
    ],
    edges: [
      ...map.edges.map((edge, i) => ({ ...edge, status: grading.edges[i]?.status })),
      // A wrong arrow already drawn between the same boxes, either way round, stays red; never stack a dashed one on it.
      ...grading.missingEdges.flatMap(edge => {
        const from = end(edge.from), to = end(edge.to);
        return from && to && !drawn.has(pair(from, to)) ? [{ from, to, label: edge.label, status: "missing" as const }] : [];
      }),
    ],
    annotations: map.annotations,
  };
}

function mapFrame(document: Document, scene: Scene, label: string): HTMLElement {
  const frame = document.createElement("div");
  frame.className = "lh-cmap-frame";
  const { svg, world } = createSvg(document, LIVE_PALETTE);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", label);
  drawScene(world, scene);
  fitViewBox(svg, bounds(scene), 860, 340);
  frame.append(svg);
  return frame;
}

function describe(scene: Scene): string {
  const mark = (status?: string) => status === "correct" ? " (correct)" : status === "wrong" ? " (wrong)" : status === "missing" ? " (missing)" : "";
  const labels = new Map(scene.nodes.map(node => [node.id, node.label]));
  return `Concept map. Boxes: ${scene.nodes.map(node => node.label + mark(node.status)).join(", ")}. Arrows: ${
    scene.edges.map(edge => `${labels.get(edge.from)} ${edge.label || "→"} ${labels.get(edge.to)}${mark(edge.status)}`).join(", ") || "none"}.`;
}

export function mountAnswered(ctx: PluginFrontendContext, container: HTMLElement, props: AnsweredProps): () => void {
  const document = container.ownerDocument;
  const map = readMap(props.answer);
  const grading = props.grading && "result" in props.grading ? readGrading(props.grading.result) : null;
  const scene: Scene = grading ? gradedScene(map, grading) : map;
  const prompt = document.createElement("div");
  prompt.className = "lh-cmap-prompt";
  const badgeSlot = document.createElement("span");
  badgeSlot.className = "lh-cmap-badge";
  const frame = mapFrame(document, scene, describe(scene));
  const disclosure = document.createElement("div");
  disclosure.className = "lh-cmap-disclosure";
  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.textContent = "Model map";
  toggle.setAttribute("aria-expanded", "false");
  disclosure.append(toggle);
  (props.headerContainer ?? prompt).append(badgeSlot);
  container.append(prompt, frame, disclosure);

  const widgets = [ctx.ui.mountMarkdown(prompt, { text: props.input.question }, { signal: props.signal })];
  if (props.grading) {
    const complete = grading && grading.concepts.matched === grading.concepts.total && grading.links.matched === grading.links.total &&
      ![...grading.nodes, ...grading.edges].some(item => item.status === "wrong");
    widgets.push(ctx.ui.mountBadge(badgeSlot, grading
      ? { text: `${grading.concepts.matched} of ${grading.concepts.total} concepts` + (grading.links.total ? ` · ${grading.links.matched} of ${grading.links.total} links` : ""),
          color: complete ? "var(--lh-success, #22c55e)" : "var(--lh-warning, #f59e0b)" }
      : { text: "Could not grade" }, { signal: props.signal }));
  }
  let model: HTMLElement | undefined;
  const onToggle = () => {
    if (model) { model.remove(); model = undefined; }
    else {
      const { nodes, edges } = props.input.payload;
      const modelScene: Scene = { ...layered(nodes, edges), annotations: [] };
      model = mapFrame(document, modelScene, describe(modelScene));
      model.classList.add("lh-cmap-model");
      model.id = `lh-cmap-model-${crypto.randomUUID()}`;
      toggle.setAttribute("aria-controls", model.id);
      disclosure.append(model);
    }
    toggle.textContent = model ? "Hide model map" : "Model map";
    toggle.setAttribute("aria-expanded", String(!!model));
  };
  toggle.addEventListener("click", onToggle);
  let disposed = false;
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    props.signal.removeEventListener("abort", dispose);
    toggle.removeEventListener("click", onToggle);
    for (const widget of widgets) widget.dispose();
    for (const element of [badgeSlot, prompt, frame, disclosure]) element.remove();
  };
  if (props.signal.aborted) dispose();
  else props.signal.addEventListener("abort", dispose, { once: true });
  return dispose;
}
