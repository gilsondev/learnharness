import type { ConceptMap, MapNode, ModelEdge, ModelNode, Point } from "./contract.ts";
import type { Grading } from "./grading.ts";

export interface Box { x: number; y: number; w: number; h: number }
export const NODE_FONT = 15;
export const EDGE_FONT = 13;
const GAP = 32, PAIR_GAP = 120;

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

/** Unit vector to the left of travel from a to b, the side `edgeLabel` uses. */
function left(a: MapNode, b: MapNode): Point {
  const [ax, ay] = center(a), [bx, by] = center(b), length = Math.hypot(bx - ax, by - ay) || 1;
  return [(by - ay) / length, -(bx - ax) / length];
}

/** Arrow between two outlines with a 10px gap at each end; null when they overlap. */
export function edgeLine(a: MapNode, b: MapNode): [Point, Point] | null {
  const start = border(a, center(b)), end = border(b, center(a));
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
  const [ax, ay] = center(a), [bx, by] = center(b);
  if (length < 24 || Math.hypot(bx - ax, by - ay) <= Math.hypot(start[0] - ax, start[1] - ay)) return null;
  const ux = (end[0] - start[0]) / length, uy = (end[1] - start[1]) / length;
  return [[start[0] + ux * 10, start[1] + uy * 10], [end[0] - ux * 10, end[1] - uy * 10]];
}

/** A curve from outline to outline whose middle sits `bend` px to the left of the straight arrow. */
function curve(a: MapNode, b: MapNode, bend: number): Point[] | null {
  const line = edgeLine(a, b);
  if (!line || !bend) return line;
  const [nx, ny] = left(a, b), [ax, ay] = center(a), [bx, by] = center(b);
  const lateral = ([x, y]: Point) => (x - ax) * nx + (y - ay) * ny;
  let control: Point = [(ax + bx) / 2 + nx * bend * 2, (ay + by) / 2 + ny * bend * 2], start = control, end = control;
  const gap = (from: Point): Point => {
    const length = Math.hypot(control[0] - from[0], control[1] - from[1]) || 1;
    return [from[0] + (control[0] - from[0]) / length * 10, from[1] + (control[1] - from[1]) / length * 10];
  };
  // The ends leave the boxes toward the control point, off the straight line; pull the control in so the middle sits `bend` px out.
  for (let pass = 0; pass < 2; pass++) {
    start = gap(border(a, control)); end = gap(border(b, control));
    const out = 2 * bend - (lateral(start) + lateral(end)) / 2;
    control = [(ax + bx) / 2 + nx * out, (ay + by) / 2 + ny * out];
  }
  return Array.from({ length: 17 }, (_, i): Point => {
    const t = i / 16, u = 1 - t;
    return [u * u * start[0] + 2 * u * t * control[0] + t * t * end[0], u * u * start[1] + 2 * u * t * control[1] + t * t * end[1]];
  });
}

const segmentsOf = (points: Point[]) => points.slice(1).map((point, i): [Point, Point] => [points[i]!, point]);
const PARALLEL = 48, FAN = 60;

/** The drawn path of an arrow, and its label segment oriented so the label sits on the outside of its bend (`flip`). */
export interface Route { points: Point[]; label: [Point, Point]; flip: boolean }

/** A short piece of the path at `t` (0 to 1) of its length, pointing along it. */
function segmentAt(points: Point[], t: number): [Point, Point] {
  const segments = segmentsOf(points), lengths = segments.map(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]));
  let rest = t * lengths.reduce((sum, length) => sum + length, 0), i = 0;
  while (i < segments.length - 1 && rest > lengths[i]!) rest -= lengths[i++]!;
  const [a, b] = segments[i]!, length = lengths[i] || 1, ux = (b[0] - a[0]) / length, uy = (b[1] - a[1]) / length;
  const p: Point = [a[0] + ux * rest, a[1] + uy * rest];
  return [[p[0] - ux * 4, p[1] - uy * 4], [p[0] + ux * 4, p[1] + uy * 4]];
}

/** The label segment of `route` at `t` of its length, or its default place. */
export function labelAt(route: Route, t?: number): [Point, Point] {
  if (t === undefined) return route.label;
  const segment = segmentAt(route.points, t);
  return route.flip ? [segment[1], segment[0]] : segment;
}

/**
 * Every arrow between the same two boxes, either way round, curves to its own side, `PARALLEL` px apart at the middle,
 * closer when needed so the outermost stays within `FAN` px of the straight line.
 * A lone arrow that would cross another box bends around it. Arrows through `via` keep their bends.
 */
export function edgeRoutes(nodes: MapNode[], edges: RoutedEdge[]): (Route | null)[] {
  const byId = new Map(nodes.map(node => [node.id, node]));
  const pair = (edge: RoutedEdge) => [edge.from, edge.to].sort().join("\n");
  const groups = new Map<string, number[]>();
  edges.forEach((edge, i) => groups.set(pair(edge), [...(groups.get(pair(edge)) ?? []), i]));
  return edges.map((edge, i) => {
    const a = byId.get(edge.from), b = byId.get(edge.to);
    if (!a || !b || a === b) return null;
    const group = groups.get(pair(edge))!;
    // Offsets are measured in the direction from the smaller id, so opposite arrows share one fan.
    const spacing = Math.min(PARALLEL, 2 * FAN / Math.max(1, group.length - 1));
    let bend = (group.indexOf(i) - (group.length - 1) / 2) * spacing * (edge.from < edge.to ? 1 : -1);
    let points: Point[] | null;
    if (edge.via?.length) {
      const [nx, ny] = left(a, b);
      points = edgeRoute(a, b, edge.via)?.map(([x, y]): Point => [x + nx * bend, y + ny * bend]) ?? null;
    } else {
      const others = nodes.filter(node => node !== a && node !== b);
      const clear = (candidate: number) => {
        const path = curve(a, b, candidate);
        return !path || !segmentsOf(path).some(segment => others.some(node => crosses(node, segment, 6)));
      };
      if (group.length === 1) bend = [0, ...Array.from({ length: 20 }, (_, k) => (Math.floor(k / 2) + 1) * 24 * (k % 2 ? -1 : 1))].find(clear) ?? 0;
      points = curve(a, b, bend);
    }
    if (!points) return null;
    const middle = labelSegment(points), flip = bend < 0;
    const route: Route = { points, label: flip ? [middle[1], middle[0]] : middle, flip };
    return { ...route, label: labelAt(route, edge.labelAt) };
  });
}

/** Shortest distance from a point to a drawn path. */
export const pathDistance = (points: Point[], p: Point) => Math.min(...segmentsOf(points).map(([a, b]) => segmentDistance(p, a, b)));

/** The arrow whose path or label anchor is nearest `p` within `radius`, among those `allowed`; -1 when none. */
export function nearestEdge(routes: (Route | null)[], p: Point, radius = 40, allowed: (index: number) => boolean = () => true): number {
  let best = -1, bestDistance = radius;
  routes.forEach((route, i) => {
    if (!route || !allowed(i)) return;
    const at = edgeLabel(route.label), distance = Math.min(pathDistance(route.points, p), Math.hypot(p[0] - at.x, p[1] - at.y));
    if (distance <= bestDistance) [best, bestDistance] = [i, distance];
  });
  return best;
}

/** Arrow points from outline to outline, bending through `via`, with a 10px gap at each end. */
export function edgeRoute(a: MapNode, b: MapNode, via: Point[] = []): Point[] | null {
  if (!via.length) return edgeLine(a, b);
  const step = (from: Point, to: Point): Point => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
    return [from[0] + (to[0] - from[0]) / length * 10, from[1] + (to[1] - from[1]) / length * 10];
  };
  const first = via[0]!, last = via.at(-1)!;
  return [step(border(a, first), first), ...via, step(border(b, last), last)];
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

/** `labelAt` slides the label along its route, as a fraction of the route's length. */
type RoutedEdge = { from: string; to: string; label: string; via?: Point[]; labelAt?: number };

/** Learner arrows and their labels, as obstacles for placing missing boxes. */
function routes(nodes: MapNode[], edges: RoutedEdge[]): { points: Point[]; label?: Box }[] {
  return edgeRoutes(nodes, edges).flatMap((route, i) => route ? [{ points: route.points, label: edges[i]!.label ? labelBox(route.label, edges[i]!.label) : undefined }] : []);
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
 * Boxes joined by arrows both ways share a layer, side by side. An arrow that closes a cycle does not set layers.
 * An arrow that skips layers downward gets a slot in each layer it passes and bends through it, so it never crosses a box.
 */
type Layout = { nodes: MapNode[]; edges: (ModelEdge & { via?: Point[]; labelAt?: number })[] };

/** Widens the gap between boxes in a layer, 16px at a time, until no arrow label overlaps another label, a box or an arrow. */
export function layered(nodes: ModelNode[], edges: ModelEdge[]): Layout {
  let layout = slideLabels(place(nodes, edges, GAP * 1.5));
  // ponytail: one gap for every layer; size each gap on its own if wide maps get too sparse.
  for (let gap = GAP * 1.5 + 16; gap <= GAP * 1.5 + 480 && labelsCollide(layout); gap += 16) layout = slideLabels(place(nodes, edges, gap));
  return layout;
}

const LABEL_SPOTS = [undefined, 0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8];

/** Each label takes the first spot along its own arrow that keeps 12px from other arrows and clear of boxes and earlier labels. */
function slideLabels({ nodes, edges }: Layout): Layout {
  const all = edgeRoutes(nodes, edges), taken: Box[] = [];
  return {
    nodes,
    edges: edges.map((edge, i) => {
      const route = all[i];
      if (!route || !edge.label) return edge;
      const others = all.flatMap((other, j) => other && j !== i ? segmentsOf(other.points) : []);
      const boxAt = (t?: number) => labelBox(labelAt(route, t), edge.label);
      const t = LABEL_SPOTS.find(spot => {
        const box = boxAt(spot);
        return !others.some(segment => crosses(box, segment, 12)) && !nodes.some(node => overlaps(box, node, 4)) && !taken.some(other => overlaps(box, other, 4));
      });
      taken.push(boxAt(t));
      return t === undefined ? edge : { ...edge, labelAt: t };
    }),
  };
}

function labelsCollide({ nodes, edges }: Layout): boolean {
  const all = edgeRoutes(nodes, edges);
  const labels = all.flatMap((route, i) => route && edges[i]!.label ? [{ i, box: labelBox(route.label, edges[i]!.label) }] : []);
  return labels.some(({ i, box }, k) => nodes.some(node => overlaps(box, node, 4)) || labels.slice(k + 1).some(other => overlaps(box, other.box, 4)) ||
    all.some((route, j) => route && j !== i && segmentsOf(route.points).some(segment => crosses(box, segment, 0))));
}

function place(nodes: ModelNode[], edges: ModelEdge[], gap: number): Layout {
  const known = new Set(nodes.map(node => node.id));
  const links = edges.filter(edge => edge.from !== edge.to && known.has(edge.from) && known.has(edge.to));
  // Boxes joined by arrows both ways form a unit, walked from an end so each pair sits side by side.
  const partners = new Map(nodes.map(node => [node.id, links.filter(edge => edge.from === node.id && links.some(back => back.from === edge.to && back.to === edge.from)).map(edge => edge.to)]));
  const unitOf = new Map<string, string[]>();
  for (const node of nodes) {
    if (unitOf.has(node.id)) continue;
    const component = new Set([node.id]);
    for (const id of component) for (const next of partners.get(id)!) component.add(next);
    const start = [...component].reduce((best, id) => partners.get(id)!.length < partners.get(best)!.length ? id : best);
    const unit: string[] = [];
    const walk = (id: string) => { if (unitOf.has(id)) return; unitOf.set(id, unit); unit.push(id); for (const next of partners.get(id)!) walk(next); };
    walk(start);
  }
  const units = [...new Set(unitOf.values())], unit = (id: string) => unitOf.get(id)!;
  // Depth-first in node order; an arrow back to a unit still being visited closes a cycle and does not count.
  const state = new Map<string[], "open" | "done">(), forward: ModelEdge[] = [];
  const visit = (from: string[]) => {
    state.set(from, "open");
    for (const edge of links) {
      if (unit(edge.from) !== from || unit(edge.to) === from) continue;
      const seen = state.get(unit(edge.to));
      if (seen !== "open") forward.push(edge);
      if (!seen) visit(unit(edge.to));
    }
    state.set(from, "done");
  };
  for (const item of units) if (!state.has(item)) visit(item);
  const level = new Map(units.map(item => [item, 0]));
  for (let pass = 0; pass < units.length; pass++) for (const edge of forward) level.set(unit(edge.to), Math.max(level.get(unit(edge.to))!, level.get(unit(edge.from))! + 1));
  const layer = (id: string) => level.get(unit(id))!;

  const byId = new Map(nodes.map(node => [node.id, node]));
  const placed = new Map<string, MapNode>();
  const via = edges.map((): Point[] => []);
  // Where an arrow last was: its bend in the previous layer, or its source.
  const reach = (i: number) => via[i]!.at(-1)?.[0] ?? center(placed.get(edges[i]!.from)!)[0];
  // Boxes joined both ways sit far enough apart that the wider arrow label fits between them on a near-straight arrow.
  const pairGap = (a: string, b: string) => Math.max(gap, PAIR_GAP, ...links.filter(edge => edge.from === a && edge.to === b || edge.from === b && edge.to === a).map(edge => textWidth(edge.label + " ✓", EDGE_FONT) + 32));
  const width = (ids: string[]) => ids.reduce((sum, id, k) => sum + labelWidth(byId.get(id)!.label) + (k ? pairGap(ids[k - 1]!, id) : 0), 0);
  const depth = Math.max(0, ...level.values());
  for (let row = 0; row <= depth; row++) {
    const members: { ids?: string[]; edge: number; w: number; key: number }[] = units.filter(item => level.get(item) === row).map(ids => {
      const parents = edges.flatMap((edge, i) => ids.includes(edge.to) && placed.has(edge.from) ? [reach(i)] : []);
      return { ids, edge: -1, w: width(ids), key: parents.length ? parents.reduce((sum, x) => sum + x, 0) / parents.length : Infinity };
    }).sort((a, b) => a.key === b.key ? 0 : a.key - b.key);
    // A slot goes into the middle of the boxes that share its parent, so the bent arrow runs between their arrows;
    // 120px leaves room for the labels of the arrows on either side.
    links.forEach(edge => {
      const i = edges.indexOf(edge);
      if (!(layer(edge.from) < row && layer(edge.to) > row)) return;
      const key = reach(i), after = members.findIndex(member => member.key > key);
      members.splice((after < 0 ? members.length : after) - Math.floor(members.filter(member => member.key === key).length / 2), 0, { edge: i, w: 120, key });
    });
    let x = -(members.reduce((sum, member) => sum + member.w, 0) + gap * (members.length - 1)) / 2;
    for (const { ids, edge, w } of members) {
      if (!ids) via[edge]!.push([x + w / 2, row * 116 + 23]);
      else ids.forEach((id, k) => {
        const node = byId.get(id)!, nodeWidth = labelWidth(node.label);
        placed.set(id, { id, shape: "rectangle", x, y: row * 116, w: nodeWidth, h: 46, label: node.label });
        x += nodeWidth + (k + 1 < ids.length ? pairGap(id, ids[k + 1]!) : gap);
      });
      if (!ids) x += w + gap;
    }
  }
  return { nodes: nodes.map(node => placed.get(node.id)!), edges: edges.map((edge, i) => via[i]!.length ? { ...edge, via: via[i] } : edge) };
}
