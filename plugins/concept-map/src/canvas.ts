import type { PluginButtonProps, PluginFrontendContext } from "learnharness-plugin-api";
import type { Annotation, ConceptMap, MapNode, Point, Shape } from "./contract.ts";
import { bounds, center, contains, edgeLabel, edgeLine, segmentDistance, sideShift, snapNode, textWidth } from "./layout.ts";
import { arrowPath, createSvg, drawScene, LIVE_PALETTE } from "./render.ts";
import { ARROW, ELLIPSE, ERASER, HAND, LINE, PEN, RECTANGLE, TEXT, UNDO } from "./icons.ts";

type Tool = "pen" | "eraser" | "hand" | "line" | "rectangle" | "ellipse" | "arrow" | "text";
type Gesture =
  | { kind: "draw"; tool: "pen" | "line" | "arrow" | "rectangle" | "ellipse"; points: Point[] }
  | { kind: "erase"; before: ConceptMap; last: Point }
  | { kind: "pan"; x: number; y: number; pan: Point }
  | { kind: "move"; id: string; before: ConceptMap; from: Point; origin: Point };
type Target = { node: string } | { edge: number } | { note: number } | { at: Point };

const TOOLS: [string, Tool, string][] = [["Pen", "pen", PEN], ["Eraser", "eraser", ERASER], ["Hand", "hand", HAND],
  ["Line", "line", LINE], ["Rectangle", "rectangle", RECTANGLE], ["Ellipse", "ellipse", ELLIPSE], ["Arrow", "arrow", ARROW], ["Text", "text", TEXT]];
const ERASE_RADIUS = 10;

export interface CanvasOptions {
  map: ConceptMap;
  question: string;
  signal: AbortSignal;
  onChange(map: ConceptMap): void;
  onClosed(): void;
}

/** Cover the session body with the map editor and return its close function. Every
 * committed edit is published at once, so Done and the host X both keep the work. */
export function openCanvas(ctx: PluginFrontendContext, options: CanvasOptions): () => void {
  let closed = false, mounted: object | undefined;
  const close = () => {
    if (closed) return;
    closed = true;
    handle.dispose();
    options.onClosed();
  };
  const handle = ctx.ui.openSurface({
    title: "Concept map canvas", background: "opaque",
    content(container, signal) {
      const mount = {};
      mounted = mount;
      const cleanup = mountBoard(container, signal, ctx, options, close);
      return () => {
        cleanup();
        // The host may replay a content mount; only a departed latest mount means closed.
        queueMicrotask(() => { if (mounted === mount) close(); });
      };
    },
    onClose: close,
  }, { signal: options.signal });
  return close;
}

function mountBoard(container: HTMLElement, signal: AbortSignal, ctx: PluginFrontendContext, options: CanvasOptions, close: () => void): () => void {
  const document = container.ownerDocument;
  let map = options.map, history: ConceptMap[] = [], tool: Tool = "rectangle", pan: Point = [0, 0];
  let gesture: Gesture | undefined, pointerId: number | undefined, editing: { target: Target; input: HTMLInputElement } | undefined;

  const root = document.createElement("div");
  root.className = "lh-cmap-board";
  const toolbar = document.createElement("div");
  toolbar.className = "lh-cmap-tools";
  toolbar.setAttribute("role", "toolbar");
  const actions = document.createElement("div");
  actions.className = "lh-cmap-actions";
  const viewport = document.createElement("div");
  viewport.className = "lh-cmap-viewport";
  viewport.tabIndex = -1;
  viewport.dataset.pluginInitialFocus = "";
  const { svg, world } = createSvg(document, LIVE_PALETTE);
  svg.setAttribute("role", "img");
  const preview = document.createElementNS("http://www.w3.org/2000/svg", "path");
  preview.setAttribute("class", "lh-cmap-ink lh-cmap-preview");
  svg.append(preview);
  viewport.append(svg);
  const reference = document.createElement("div");
  reference.className = "lh-cmap-reference";
  const referenceLabel = document.createElement("div");
  referenceLabel.className = "lh-cmap-label";
  referenceLabel.textContent = "Check · Concept map";
  const referenceQuestion = document.createElement("div");
  referenceQuestion.className = "lh-cmap-reference-question";
  reference.append(referenceLabel, referenceQuestion);
  root.append(viewport, reference, toolbar, actions);
  container.append(root);

  const widgets: { dispose(): void }[] = [ctx.ui.mountMarkdown(referenceQuestion, { text: options.question }, { signal })];
  const button = (parent: HTMLElement, props: PluginButtonProps) => {
    const slot = document.createElement("span");
    parent.append(slot);
    const widget = ctx.ui.mountButton(slot, props, { signal });
    widgets.push(widget);
    return { slot, widget };
  };
  const separator = () => { const line = document.createElement("span"); line.className = "lh-cmap-sep"; toolbar.append(line); };
  const toolButtons = TOOLS.map(([label, id, icon]) => {
    if (id === "line") separator();
    return { id, label, ...button(toolbar, { label, title: label, icon, iconOnly: true, size: "icon-sm", variant: "outline", onClick: () => { tool = id; renderChrome(); } }) };
  });
  separator();
  const undo = button(toolbar, { label: "Undo", title: "Undo", icon: UNDO, iconOnly: true, size: "icon-sm", variant: "outline", onClick: () => {
    const previous = history.pop();
    if (previous) { map = previous; changed(); }
  } }).widget;
  const clear = button(toolbar, { label: "Clear", size: "sm", variant: "outline", onClick: () => commit({ nodes: [], edges: [], annotations: [] }) }).widget;
  button(actions, { label: "Done", size: "sm", variant: "default", onClick: () => { finishEditing(true); close(); } });

  const changed = () => { render(); renderChrome(); options.onChange(map); };
  function commit(next: ConceptMap, before = map): void {
    if (next === before) return;
    history.push(before);
    map = next;
    changed();
  }
  function renderChrome(): void {
    for (const entry of toolButtons) {
      entry.widget.update({ variant: entry.id === tool ? "secondary" : "outline" });
      entry.slot.toggleAttribute("data-selected", entry.id === tool);
    }
    toolbar.setAttribute("aria-label", `Concept map tools. ${toolButtons.find(entry => entry.id === tool)!.label} selected.`);
    const empty = !history.length;
    undo.update({ disabled: empty });
    clear.update({ disabled: !map.nodes.length && !map.annotations.length });
    viewport.dataset.tool = tool;
    viewport.toggleAttribute("data-panning", gesture?.kind === "pan");
  }
  function render(): void {
    world.setAttribute("transform", `translate(${pan[0]} ${pan[1]})`);
    drawScene(world, map, editing && !("at" in editing.target) ? editing.target : {});
    const live = gesture?.kind === "draw" ? draft(gesture) : undefined;
    preview.setAttribute("d", live ?? "");
    preview.setAttribute("transform", `translate(${pan[0]} ${pan[1]})`);
    const labels = map.nodes.map(node => node.label || "unlabelled box");
    svg.setAttribute("aria-label", map.nodes.length || map.annotations.length
      ? `Concept map with ${map.nodes.length} boxes (${labels.join(", ")}) and ${map.edges.length} arrows.`
      : "Empty concept map canvas. Draw boxes with Rectangle or Ellipse, connect them with Arrow and label them with Text.");
  }

  const point = (event: PointerEvent): Point => {
    const rect = svg.getBoundingClientRect();
    return [event.clientX - rect.left - pan[0], event.clientY - rect.top - pan[1]];
  };
  const nodeAt = (p: Point) => map.nodes.findLast(node => contains(node, p));
  const box = (shape: Shape, [a, b]: [Point, Point]): MapNode => {
    const small = Math.abs(b[0] - a[0]) < 8 && Math.abs(b[1] - a[1]) < 8;
    const [w, h] = small ? [180, shape === "ellipse" ? 56 : 48] : [Math.max(24, Math.abs(b[0] - a[0])), Math.max(24, Math.abs(b[1] - a[1]))];
    const [x, y] = small ? [a[0] - w / 2, a[1] - h / 2] : [Math.min(a[0], b[0]), Math.min(a[1], b[1])];
    let id = map.nodes.length + 1;
    while (map.nodes.some(node => node.id === `n${id}`)) id++;
    return { id: `n${id}`, shape, x, y, w, h, label: "" };
  };
  function draft(g: Extract<Gesture, { kind: "draw" }>): string {
    const [a, b] = [g.points[0]!, g.points.at(-1)!];
    if (g.tool === "pen") return g.points.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join("");
    if (g.tool === "line") return `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`;
    if (g.tool === "arrow") return Math.hypot(b[0] - a[0], b[1] - a[1]) < 6 ? "" : arrowPath([a, b]);
    const node = box(g.tool, [a, b]);
    if (g.tool === "rectangle") return `M${node.x} ${node.y}h${node.w}v${node.h}h${-node.w}Z`;
    return `M${node.x} ${node.y + node.h / 2}a${node.w / 2} ${node.h / 2} 0 1 0 ${node.w} 0a${node.w / 2} ${node.h / 2} 0 1 0 ${-node.w} 0`;
  }
  function finishDraw(g: Extract<Gesture, { kind: "draw" }>): void {
    const [a, b] = [g.points[0]!, g.points.at(-1)!];
    const note = (annotation: Annotation) => commit({ ...map, annotations: [...map.annotations, annotation] });
    if (g.tool === "pen") note({ type: "stroke", points: g.points });
    else if (g.tool === "rectangle" || g.tool === "ellipse") commit({ ...map, nodes: [...map.nodes, box(g.tool, [a, b])] });
    else if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 6) return;
    else if (g.tool === "line") note({ type: "line", from: a, to: b, arrow: false });
    else {
      const from = snapNode(map.nodes, a), to = snapNode(map.nodes, b);
      if (from && to && from !== to) commit({ ...map, edges: [...map.edges, { from: from.id, to: to.id, label: "" }] });
      else note({ type: "line", from: a, to: b, arrow: true });
    }
  }

  /** Whole items under the eraser path go; a box takes its arrows with it. */
  function erase(from: Point, to: Point): void {
    const steps = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 4));
    const samples = Array.from({ length: steps + 1 }, (_, i): Point => [from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps]);
    const near = (a: Point, b: Point) => samples.some(p => segmentDistance(p, a, b) <= ERASE_RADIUS);
    const nodes = map.nodes.filter(node => !samples.some(p => contains(node, p)));
    const ids = new Set(nodes.map(node => node.id)), byId = new Map(map.nodes.map(node => [node.id, node]));
    const edges = map.edges.filter(edge => {
      if (!ids.has(edge.from) || !ids.has(edge.to)) return false;
      const line = edgeLine(byId.get(edge.from)!, byId.get(edge.to)!, sideShift(map.edges, edge));
      return !line || !near(...line);
    });
    const annotations = map.annotations.filter(note => {
      if (note.type === "line") return !near(note.from, note.to);
      if (note.type === "stroke") return !note.points.some((p, i) => near(note.points[Math.max(0, i - 1)]!, p));
      return !samples.some(([x, y]) => x >= note.x - 4 && x <= note.x + textWidth(note.text) + 4 && Math.abs(y - note.y) <= 12);
    });
    if (nodes.length !== map.nodes.length || edges.length !== map.edges.length || annotations.length !== map.annotations.length) {
      map = { nodes, edges, annotations };
      render();
    }
  }

  function targetAt(p: Point): Target {
    const node = nodeAt(p);
    if (node) return { node: node.id };
    const byId = new Map(map.nodes.map(item => [item.id, item]));
    const edge = map.edges.findIndex(item => {
      const a = byId.get(item.from), b = byId.get(item.to), line = a && b ? edgeLine(a, b, sideShift(map.edges, item)) : null;
      if (!line) return false;
      const label = edgeLabel(line), middle: Point = [(line[0][0] + line[1][0]) / 2, (line[0][1] + line[1][1]) / 2];
      return Math.hypot(p[0] - middle[0], p[1] - middle[1]) <= 40 || Math.hypot(p[0] - label.x, p[1] - label.y) <= 40;
    });
    if (edge >= 0) return { edge };
    const note = map.annotations.findLastIndex(item => item.type === "text" && p[0] >= item.x - 4 && p[0] <= item.x + textWidth(item.text) + 4 && Math.abs(p[1] - item.y) <= 12);
    return note >= 0 ? { note } : { at: p };
  }
  function startEditing(target: Target): void {
    const byId = new Map(map.nodes.map(node => [node.id, node]));
    let value = "", x: number, y: number, align: "center" | "start" = "start";
    if ("node" in target) {
      const node = byId.get(target.node)!;
      value = node.label; [x, y] = center(node); align = "center";
    } else if ("edge" in target) {
      const edge = map.edges[target.edge]!, line = edgeLine(byId.get(edge.from)!, byId.get(edge.to)!, sideShift(map.edges, edge))!, at = edgeLabel(line);
      value = edge.label; x = at.x; y = at.y; align = at.anchor === "middle" ? "center" : "start";
      if (at.anchor === "end") x -= 96;
    } else if ("note" in target) {
      const note = map.annotations[target.note] as Extract<Annotation, { type: "text" }>;
      value = note.text; x = note.x; y = note.y;
    } else [x, y] = target.at;
    const input = document.createElement("input");
    input.className = "lh-cmap-input";
    input.spellcheck = false;
    for (const name of ["autocomplete", "autocorrect", "autocapitalize"]) input.setAttribute(name, "off");
    input.value = value;
    input.setAttribute("aria-label", "node" in target ? "Box label" : "edge" in target ? "Arrow label" : "Note text");
    input.dataset.align = align;
    const size = () => { input.style.width = `${Math.max(96, textWidth(input.value) + 28)}px`; };
    const place = () => { input.style.left = `${x + pan[0]}px`; input.style.top = `${y + pan[1]}px`; };
    size(); place();
    input.addEventListener("input", size);
    input.addEventListener("keydown", event => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key !== "Enter" && event.key !== "Escape") return;
      event.preventDefault(); event.stopPropagation();
      finishEditing(event.key === "Enter");
    });
    input.addEventListener("blur", () => finishEditing(true));
    editing = { target, input };
    viewport.append(input);
    render();
    input.focus();
  }
  function finishEditing(keep: boolean): void {
    if (!editing) return;
    const { target, input } = editing;
    editing = undefined;
    input.remove();
    const value = input.value;
    if (keep) {
      if ("node" in target) {
        if (map.nodes.find(node => node.id === target.node)?.label !== value) commit({ ...map, nodes: map.nodes.map(node => node.id === target.node ? { ...node, label: value } : node) });
      }
      else if ("edge" in target) { if (map.edges[target.edge]!.label !== value) commit({ ...map, edges: map.edges.map((edge, i) => i === target.edge ? { ...edge, label: value } : edge) }); }
      else if ("note" in target) {
        const note = map.annotations[target.note] as Extract<Annotation, { type: "text" }>;
        if (note.text !== value) commit({ ...map, annotations: /\S/.test(value) ? map.annotations.map((item, i) => i === target.note ? { ...note, text: value } : item) : map.annotations.filter((_, i) => i !== target.note) });
      } else if (/\S/.test(value)) commit({ ...map, annotations: [...map.annotations, { type: "text", x: target.at[0], y: target.at[1], text: value }] });
    }
    render();
    viewport.focus({ preventScroll: true });
  }

  const down = (event: PointerEvent) => {
    if (pointerId !== undefined || event.button !== 0 || event.pointerType === "touch") return;
    event.preventDefault();
    if (editing) { finishEditing(true); return; }
    viewport.focus({ preventScroll: true });
    const p = point(event);
    if (tool === "text") { startEditing(targetAt(p)); return; }
    pointerId = event.pointerId;
    svg.setPointerCapture(event.pointerId);
    if (tool === "hand") {
      const node = nodeAt(p);
      gesture = node ? { kind: "move", id: node.id, before: map, from: p, origin: [node.x, node.y] } : { kind: "pan", x: event.clientX, y: event.clientY, pan };
    } else if (tool === "eraser") { gesture = { kind: "erase", before: map, last: p }; erase(p, p); }
    else gesture = { kind: "draw", tool, points: [p] };
    renderChrome();
    render();
  };
  const move = (event: PointerEvent) => {
    if (event.pointerId !== pointerId || !gesture) return;
    if (gesture.kind === "pan") pan = [gesture.pan[0] + event.clientX - gesture.x, gesture.pan[1] + event.clientY - gesture.y];
    else {
      const p = point(event);
      if (gesture.kind === "erase") { erase(gesture.last, p); gesture.last = p; return; }
      if (gesture.kind === "move") {
        const { id, from, origin } = gesture;
        map = { ...map, nodes: map.nodes.map(node => node.id === id ? { ...node, x: origin[0] + p[0] - from[0], y: origin[1] + p[1] - from[1] } : node) };
      } else if (gesture.tool === "pen") gesture.points.push(p);
      else gesture.points = [gesture.points[0]!, p];
    }
    render();
  };
  const up = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    const done = gesture;
    gesture = undefined; pointerId = undefined;
    if (svg.hasPointerCapture(event.pointerId)) svg.releasePointerCapture(event.pointerId);
    if (done?.kind === "draw" && event.type === "pointerup") finishDraw(done);
    else if (done?.kind === "erase" || done?.kind === "move") {
      const after = map;
      map = done.before;
      commit(after, done.before);
    }
    render();
    renderChrome();
  };
  svg.addEventListener("pointerdown", down, { signal });
  svg.addEventListener("pointermove", move, { signal });
  for (const name of ["pointerup", "pointercancel"] as const) svg.addEventListener(name, up, { signal });

  const content = bounds(map);
  if (content) {
    const width = viewport.clientWidth || 1200, height = (viewport.clientHeight || 800) - 120;
    pan = [width / 2 - (content.x + content.w / 2), height / 2 - (content.y + content.h / 2)];
  }
  render();
  renderChrome();
  return () => {
    editing?.input.remove();
    editing = undefined;
    for (const widget of widgets) widget.dispose();
    root.remove();
  };
}
