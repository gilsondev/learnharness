import type { ConceptMap, MapNode, ModelEdge, ModelNode, Point } from "./contract.ts";
import type { Grading } from "./grading.ts";

export interface Box { x: number; y: number; w: number; h: number }
export const NODE_FONT = 15;
export const EDGE_FONT = 13;
const GAP = 32;

export const center = (box: Box): Point => [box.x + box.w / 2, box.y + box.h / 2];
/** Rough Source Sans 3 advance; layout only needs to avoid overlaps, not to be exact. */
export const textWidth = (text: string, size = NODE_FONT) => text.length * size * 0.5;
export const labelWidth = (label: string) => Math.max(110, Math.round(textWidth(label) + 48));

export function contains(node: MapNode, [px, py]: Point): boolean {
  const [cx, cy] = center(node);
  if (node.shape === "ellipse") return ((px - cx) / (node.w / 2)) ** 2 + ((py - cy) / (node.h / 2)) ** 2 <= 1;
  return px >= node.x && px <= node.x + node.w && py >= node.y && py <= node.y + node.h;
}

/** Distance from an outside point to the outline; the ellipse uses the radial approximation. */
export function outlineDistance(node: MapNode, p: Point): number {
  if (contains(node, p)) return 0;
  if (node.shape === "ellipse") {
    const [bx, by] = border(node, p);
    return Math.hypot(p[0] - bx, p[1] - by);
  }
  return Math.hypot(Math.max(node.x - p[0], 0, p[0] - node.x - node.w), Math.max(node.y - p[1], 0, p[1] - node.y - node.h));
}

/** The node an arrow end connects to: the topmost one containing it, else the nearest outline within `radius`. */
export function snapNode(nodes: MapNode[], p: Point, radius = 16): MapNode | undefined {
  const inside = nodes.findLast(node => contains(node, p));
  if (inside) return inside;
  let best: MapNode | undefined, bestDistance = radius;
  for (const node of nodes) {
    const distance = outlineDistance(node, p);
    if (distance <= bestDistance) [best, bestDistance] = [node, distance];
  }
  return best;
}

/** Where the line from the node's center toward `toward` leaves its outline. */
export function border(node: MapNode, toward: Point): Point {
  const [cx, cy] = center(node), dx = toward[0] - cx, dy = toward[1] - cy;
  const t = node.shape === "ellipse"
    ? 1 / Math.sqrt(dx * dx / (node.w / 2) ** 2 + dy * dy / (node.h / 2) ** 2)
    : Math.min(node.w / 2 / Math.abs(dx || 1e-9), node.h / 2 / Math.abs(dy || 1e-9));
  return [cx + dx * t, cy + dy * t];
}

/** 7px when an arrow runs the other way between the same boxes, so the pair reads as two arrows. */
export const sideShift = (edges: { from: string; to: string }[], edge: { from: string; to: string }) =>
  edges.some(other => other.from === edge.to && other.to === edge.from) ? 7 : 0;

/** Moves points `shift` px to the left of travel from a to b, the side `edgeLabel` uses; opposite arrows land on opposite sides. */
function shifted(points: Point[], a: MapNode, b: MapNode, shift: number): Point[] {
  if (!shift) return points;
  const [ax, ay] = center(a), [bx, by] = center(b), length = Math.hypot(bx - ax, by - ay) || 1;
  const nx = (by - ay) / length * shift, ny = -(bx - ax) / length * shift;
  return points.map(([x, y]): Point => [x + nx, y + ny]);
}

/** Arrow between two outlines with a 10px gap at each end; null when they overlap. */
export function edgeLine(a: MapNode, b: MapNode, shift = 0): [Point, Point] | null {
  const start = border(a, center(b)), end = border(b, center(a));
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const [ax, ay] = center(a), [bx, by] = center(b);
  if (length < 24 || Math.hypot(bx - ax, by - ay) <= Math.hypot(start[0] - ax, start[1] - ay)) return null;
  const ux = (end[0] - start[0]) / length, uy = (end[1] - start[1]) / length;
  return shifted([[start[0] + ux * 10, start[1] + uy * 10], [end[0] - ux * 10, end[1] - uy * 10]], a, b, shift) as [Point, Point];
}

/** Arrow points from outline to outline, bending through `via`, with a 10px gap at each end. */
export function edgeRoute(a: MapNode, b: MapNode, via: Point[] = [], shift = 0): Point[] | null {
  if (!via.length) return edgeLine(a, b, shift);
  const step = (from: Point, to: Point): Point => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    return [from[0] + (to[0] - from[0]) / length * 10, from[1] + (to[1] - from[1]) / length * 10];
  };
  const first = via[0]!, last = via.at(-1)!;
  return shifted([step(border(a, first), first), ...via, step(border(b, last), last)], a, b, shift);
}

/** The segment that carries the arrow's label: the middle one of a bent arrow. */
export function labelSegment(points: Point[]): [Point, Point] {
  const i = Math.floor((points.length - 1) / 2);
  return [points[i]!, points[i + 1]!];
}

/** Label sits beside the arrow's midpoint, on its left-hand side. */
export function edgeLabel([s, t]: [Point, Point]): { x: number; y: number; anchor: "start" | "middle" | "end" } {
  const length = Math.hypot(t[0] - s[0], t[1] - s[1]) || 1, ux = (t[0] - s[0]) / length, uy = (t[1] - s[1]) / length;
  const nx = uy, ny = -ux;
  return { x: (s[0] + t[0]) / 2 + nx * 12, y: (s[1] + t[1]) / 2 + ny * 16, anchor: nx > 0.3 ? "start" : nx < -0.3 ? "end" : "middle" };
}

export function arrowHead([s, t]: [Point, Point]): [Point, Point] {
  const angle = Math.atan2(t[1] - s[1], t[0] - s[0]) + Math.PI;
  return [[t[0] + 14 * Math.cos(angle + 0.5), t[1] + 14 * Math.sin(angle + 0.5)], [t[0] + 14 * Math.cos(angle - 0.5), t[1] + 14 * Math.sin(angle - 0.5)]];
}

export function segmentDistance([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax, dy = by - ay, lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

export const overlaps = (a: Box, b: Box, margin: number) =>
  a.x < b.x + b.w + margin && b.x < a.x + a.w + margin && a.y < b.y + b.h + margin && b.y < a.y + a.h + margin;

/** Sampled every 4px, which is finer than any margin used here. */
export function crosses(box: Box, [a, b]: [Point, Point], margin: number): boolean {
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
  for (let i = 0; i <= steps; i++) {
    const x = a[0] + (b[0] - a[0]) * i / steps, y = a[1] + (b[1] - a[1]) * i / steps;
    if (x > box.x - margin && x < box.x + box.w + margin && y > box.y - margin && y < box.y + box.h + margin) return true;
  }
  return false;
}

/** The space an arrow label takes, with room for a ✓/✗ mark. */
export function labelBox(segment: [Point, Point], label: string): Box {
  const at = edgeLabel(segment), w = textWidth(label + " ✓", EDGE_FONT);
  return { x: at.anchor === "start" ? at.x : at.anchor === "end" ? at.x - w : at.x - w / 2, y: at.y - 10, w, h: 20 };
}

type RoutedEdge = { from: string; to: string; label: string; via?: Point[] };

/** Learner arrows and their labels, as obstacles for placing missing boxes. */
function routes(nodes: MapNode[], edges: RoutedEdge[]): { points: Point[]; label?: Box }[] {
  const byId = new Map(nodes.map(node => [node.id, node]));
  return edges.flatMap(edge => {
    const a = byId.get(edge.from), b = byId.get(edge.to), points = a && b ? edgeRoute(a, b, edge.via, sideShift(edges, edge)) : null;
    return points ? [{ points, label: edge.label ? labelBox(labelSegment(points), edge.label) : undefined }] : [];
  });
}

export function bounds(map: { nodes: MapNode[]; edges: RoutedEdge[]; annotations: ConceptMap["annotations"] }): Box | null {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  const add = (x: number, y: number) => { left = Math.min(left, x); top = Math.min(top, y); right = Math.max(right, x); bottom = Math.max(bottom, y); };
  for (const node of map.nodes) { add(node.x, node.y); add(node.x + node.w, node.y + node.h + 22); }
  for (const { points, label } of routes(map.nodes, map.edges)) {
    for (const point of points) add(...point);
    if (label) { add(label.x, label.y); add(label.x + label.w, label.y + label.h); }
  }
  for (const note of map.annotations) {
    if (note.type === "stroke") for (const [x, y] of note.points) add(x, y);
    else if (note.type === "line") { add(...note.from); add(...note.to); }
    else { add(note.x, note.y - 12); add(note.x + textWidth(note.text), note.y + 12); }
  }
  return left === Infinity ? null : { x: left, y: top, w: right - left, h: bottom - top };
}

/** Missing model nodes go beside a learner node they link to, clear of every box, arrow and arrow label. */
export function placeMissing(map: ConceptMap, grading: Grading): Map<string, MapNode> {
  const learner = map.nodes;
  const byId = new Map(learner.map(node => [node.id, node]));
  const learnerOf = new Map(grading.nodes.flatMap(node => node.matches ? [[node.matches, node.id] as const] : []));
  const arrows = routes(learner, map.edges);
  const segments = arrows.flatMap(({ points }) => points.slice(1).map((point, i): [Point, Point] => [points[i]!, point]));
  const taken: Box[] = [...learner, ...arrows.flatMap(({ label }) => label ? [label] : [])];
  const placed = new Map<string, MapNode>();
  const row = learner.length
    ? { x: Math.min(...learner.map(node => node.x)), y: Math.max(...learner.map(node => node.y + node.h)) + GAP + 22 }
    : { x: 0, y: 0 };
  for (const missing of grading.missingNodes) {
    const w = labelWidth(missing.label), h = 46;
    const anchor = grading.missingEdges
      .flatMap(edge => edge.from === missing.id ? [edge.to] : edge.to === missing.id ? [edge.from] : [])
      .map(id => byId.get(learnerOf.get(id) ?? "") ?? placed.get(id))
      .find(node => node !== undefined);
    const candidates: Box[] = [];
    if (anchor) {
      const [cx, cy] = center(anchor);
      for (const ring of [1, 2]) {
        // Room for a readable dashed arrow and its label between the two boxes.
        const dy = ring * (anchor.h / 2 + 72 + h / 2), dx = ring * (anchor.w / 2 + 72 + w / 2);
        for (const [ox, oy] of [[0, dy], [-dx / 2, dy], [dx / 2, dy], [-dx, 0], [dx, 0], [0, -dy], [-dx, dy], [dx, dy], [-dx, -dy], [dx, -dy]] as const) {
          candidates.push({ x: cx + ox - w / 2, y: cy + oy - h / 2, w, h });
        }
      }
    }
    for (let k = 0; k <= grading.missingNodes.length; k++) candidates.push({ x: row.x + k * (w + GAP), y: row.y, w, h });
    // Below everything there is always room, so the search cannot come up empty.
    candidates.push({ x: row.x, y: Math.max(...taken.map(box => box.y + box.h)) + GAP + 22, w, h });
    const spot = candidates.find(box => !taken.some(other => overlaps(box, other, 16)) && !segments.some(segment => crosses(box, segment, 16)))!;
    const node: MapNode = { id: missing.id, shape: "rectangle", ...spot, label: missing.label };
    placed.set(missing.id, node);
    taken.push({ ...spot, h: spot.h + 22 });
  }
  return placed;
}

/**
 * Top-down layers that follow arrow direction; each layer is ordered by its parents' positions.
 * An arrow that skips layers gets a slot in each layer it passes and bends through it, so it never crosses a box.
 */
type Layout = { nodes: MapNode[]; edges: (ModelEdge & { via?: Point[] })[] };

/** Widens the gap between boxes in a layer, 16px at a time, until no arrow label overlaps another label or a box. */
export function layered(nodes: ModelNode[], edges: ModelEdge[]): Layout {
  let layout = place(nodes, edges, GAP * 1.5);
  // ponytail: one gap for every layer; size each gap on its own if wide maps get too sparse.
  for (let gap = GAP * 1.5 + 16; gap <= GAP * 1.5 + 480 && labelsCollide(layout); gap += 16) layout = place(nodes, edges, gap);
  return layout;
}

function labelsCollide({ nodes, edges }: Layout): boolean {
  const labels = routes(nodes, edges).flatMap(route => route.label ? [route.label] : []);
  return labels.some((label, i) => nodes.some(node => overlaps(label, node, 4)) || labels.slice(i + 1).some(other => overlaps(label, other, 4)));
}

function place(nodes: ModelNode[], edges: ModelEdge[], gap: number): Layout {
  const layer = new Map(nodes.map(node => [node.id, 0]));
  for (let pass = 0; pass < nodes.length; pass++) {
    for (const edge of edges) {
      const next = (layer.get(edge.from) ?? 0) + 1;
      if (edge.from !== edge.to && layer.has(edge.to) && next < nodes.length && next > layer.get(edge.to)!) layer.set(edge.to, next);
    }
  }
  const placed = new Map<string, MapNode>();
  const via = edges.map((): Point[] => []);
  // Where an arrow last was: its bend in the previous layer, or its source.
  const reach = (i: number) => via[i]!.at(-1)?.[0] ?? center(placed.get(edges[i]!.from)!)[0];
  const depth = Math.max(0, ...layer.values());
  for (let row = 0; row <= depth; row++) {
    const members: { node?: ModelNode; edge: number; w: number; key: number }[] = nodes.filter(node => layer.get(node.id) === row).map(node => {
      const parents = edges.flatMap((edge, i) => edge.to === node.id && placed.has(edge.from) ? [reach(i)] : []);
      return { node, edge: -1, w: labelWidth(node.label), key: parents.length ? parents.reduce((sum, x) => sum + x, 0) / parents.length : Infinity };
    }).sort((a, b) => a.key === b.key ? 0 : a.key - b.key);
    // A slot goes into the middle of the boxes that share its parent, so the bent arrow runs between their arrows;
    // 120px leaves room for the labels of the arrows on either side.
    edges.forEach((edge, i) => {
      if (!(layer.get(edge.from)! < row && layer.get(edge.to)! > row)) return;
      const key = reach(i), after = members.findIndex(member => member.key > key);
      members.splice((after < 0 ? members.length : after) - Math.floor(members.filter(member => member.key === key).length / 2), 0, { edge: i, w: 120, key });
    });
    let x = -(members.reduce((sum, member) => sum + member.w, 0) + gap * (members.length - 1)) / 2;
    for (const { node, edge, w } of members) {
      if (node) placed.set(node.id, { id: node.id, shape: "rectangle", x, y: row * 116, w, h: 46, label: node.label });
      else via[edge]!.push([x + w / 2, row * 116 + 23]);
      x += w + gap;
    }
  }
  return { nodes: nodes.map(node => placed.get(node.id)!), edges: edges.map((edge, i) => via[i]!.length ? { ...edge, via: via[i] } : edge) };
}
