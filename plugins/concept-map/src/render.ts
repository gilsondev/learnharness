import type { Annotation, MapNode, Point } from "./contract.ts";
import { arrowHead, center, EDGE_FONT, edgeLabel, edgeRoutes, NODE_FONT, textWidth, type Box } from "./layout.ts";

export type Status = "correct" | "wrong" | "missing";
export interface Scene {
  nodes: (MapNode & { status?: Status })[];
  edges: { from: string; to: string; label: string; status?: Status; via?: Point[] }[];
  annotations: Annotation[];
}
export interface Palette { ink: string; text: string; correct: string; wrong: string; missing: string; font: string }

export const LIVE_PALETTE: Palette = {
  ink: "var(--lh-line-strong, #e6e6e6)", text: "var(--foreground, #e6e6e6)",
  correct: "var(--lh-success, #22c55e)", wrong: "var(--lh-error, #ef4444)", missing: "var(--lh-warning, #f59e0b)",
  font: "var(--font-prose, 'Source Sans 3', system-ui, sans-serif)",
};
const MARKS: Record<Status, string> = { correct: " ✓", wrong: " ✗", missing: "" };
const NS = "http://www.w3.org/2000/svg";

/** One stylesheet per SVG so an exported copy can carry resolved colors instead of CSS variables. */
function styleSheet(p: Palette): string {
  return `.lh-cmap-ink{fill:none;stroke:${p.ink};stroke-width:3;stroke-linecap:round;stroke-linejoin:round}` +
    `.lh-cmap-text{fill:${p.text};font-family:${p.font};font-size:${NODE_FONT}px;dominant-baseline:central}` +
    `.lh-cmap-small{font-size:${EDGE_FONT}px}` +
    (["correct", "wrong", "missing"] as const).map(status =>
      `.lh-cmap-ink[data-status=${status}]{stroke:${p[status]}}.lh-cmap-text[data-status=${status}]{fill:${p[status]}}`).join("") +
    ".lh-cmap-ink[data-status=missing]{stroke-dasharray:7 7}.lh-cmap-ink.lh-cmap-head{stroke-dasharray:none}" +
    ".lh-cmap-ink.lh-cmap-hot{stroke:var(--lh-accent, #8d8d8d);stroke-width:5}";
}

export function createSvg(document: Document, palette: Palette): { svg: SVGSVGElement; world: SVGGElement } {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("xmlns", NS);
  const style = document.createElementNS(NS, "style");
  style.textContent = styleSheet(palette);
  const world = document.createElementNS(NS, "g");
  svg.append(style, world);
  return { svg, world };
}

function add<K extends keyof SVGElementTagNameMap>(parent: SVGElement, name: K, attributes: Record<string, string | number | undefined>): SVGElementTagNameMap[K] {
  const element = parent.ownerDocument.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attributes)) if (value !== undefined) element.setAttribute(key, String(value));
  parent.append(element);
  return element;
}

const path = (points: Point[]) => points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

function text(parent: SVGElement, x: number, y: number, value: string, attributes: Record<string, string | undefined> = {}) {
  add(parent, "text", { x: x.toFixed(1), y: y.toFixed(1), class: "lh-cmap-text", ...attributes }).textContent = value;
}

const head = (points: Point[]) => {
  const tip = points.at(-1)!, [left, right] = arrowHead([points.at(-2)!, tip]);
  return path([left, tip, right]);
};
export const arrowPath = (points: Point[]): string => path(points) + head(points);

/** Hidden labels belong to an item whose text is being typed over it; the `hot` arrow is highlighted. */
export function drawScene(world: SVGGElement, scene: Scene, hidden: { node?: string; edge?: number; note?: number } = {}, hot?: number): void {
  world.replaceChildren();
  for (const node of scene.nodes) {
    const status = node.status;
    const [cx, cy] = center(node);
    if (node.shape === "ellipse") add(world, "ellipse", { cx, cy, rx: node.w / 2, ry: node.h / 2, class: "lh-cmap-ink", "data-status": status });
    else add(world, "rect", { x: node.x, y: node.y, width: node.w, height: node.h, class: "lh-cmap-ink", "data-status": status });
    if (hidden.node !== node.id) {
      text(world, cx, cy, node.label, { class: "lh-cmap-text", "text-anchor": "middle", "data-status": status === "missing" ? status : undefined });
      if (status && MARKS[status]) text(world, cx + textWidth(node.label) / 2 + 12, cy, MARKS[status].trim(), { class: "lh-cmap-text", "text-anchor": "middle", "data-status": status });
    }
    if (status === "missing") text(world, cx, node.y + node.h + 14, "missing", { class: "lh-cmap-text lh-cmap-small", "text-anchor": "middle", "data-status": status });
  }
  const routes = edgeRoutes(scene.nodes, scene.edges);
  scene.edges.forEach((edge, index) => {
    const route = routes[index];
    if (!route) return;
    const line = route.points;
    if (edge.status === "missing") {
      // A dashed head breaks up into dots, so only the shaft is dashed.
      add(world, "path", { d: path(line), class: "lh-cmap-ink", "data-status": edge.status });
      add(world, "path", { d: head(line), class: "lh-cmap-ink lh-cmap-head", "data-status": edge.status });
    } else add(world, "path", { d: arrowPath(line), class: index === hot ? "lh-cmap-ink lh-cmap-hot" : "lh-cmap-ink", "data-status": edge.status });
    const label = (edge.label + (edge.status ? MARKS[edge.status] : "")).trim();
    if (!label || hidden.edge === index) return;
    const at = edgeLabel(route.label);
    text(world, at.x, at.y, label, { class: "lh-cmap-text lh-cmap-small", "text-anchor": at.anchor, "data-status": edge.status });
  });
  scene.annotations.forEach((note, index) => {
    if (note.type === "stroke") add(world, "path", { d: note.points.length === 1 ? `${path(note.points)}l0 0` : path(note.points), class: "lh-cmap-ink" });
    else if (note.type === "line") add(world, "path", { d: note.arrow ? arrowPath([note.from, note.to]) : path([note.from, note.to]), class: "lh-cmap-ink" });
    else if (hidden.note !== index) text(world, note.x, note.y, note.text);
  });
}

/** Never upscale a small map past 1:1; shrink a large one to fit. */
export function fitViewBox(svg: SVGSVGElement, box: Box | null, minWidth: number, minHeight: number): void {
  const pad = 28, content = box ?? { x: 0, y: 0, w: 0, h: 0 };
  const w = Math.max(minWidth, content.w + pad * 2), h = Math.max(minHeight, content.h + pad * 2);
  const [cx, cy] = [content.x + content.w / 2, content.y + content.h / 2];
  svg.setAttribute("viewBox", `${(cx - w / 2).toFixed(1)} ${(cy - h / 2).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`);
  svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
}

/** A standalone PNG of the learner's drawing for the teacher, in the current app colors. */
export async function exportPng(scene: Scene, box: Box | null, signal: AbortSignal): Promise<{ type: "image"; mimeType: "image/png"; data: string }> {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  const { svg, world } = createSvg(document, {
    ink: token("--lh-line-strong", "#e6e6e6"), text: token("--foreground", "#e6e6e6"),
    correct: token("--lh-success", "#22c55e"), wrong: token("--lh-error", "#ef4444"), missing: token("--lh-warning", "#f59e0b"),
    font: token("--font-prose", "system-ui, sans-serif"),
  });
  drawScene(world, scene);
  const pad = 24, content = box ?? { x: 0, y: 0, w: 1, h: 1 };
  const width = Math.ceil(content.w + pad * 2), height = Math.ceil(content.h + pad * 2);
  svg.setAttribute("viewBox", `${content.x - pad} ${content.y - pad} ${width} ${height}`);
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  await image.decode();
  signal.throwIfAborted();
  const scale = Math.min(2, 2000 / width, 2000 / height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not export the concept map.");
  context.fillStyle = token("--background", "#141414");
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const data = canvas.toDataURL("image/png").split(",")[1];
  if (!data) throw new Error("Could not encode the concept map.");
  return { type: "image", mimeType: "image/png", data };
}
