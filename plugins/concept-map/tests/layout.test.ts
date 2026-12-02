import assert from "node:assert/strict";
import { test } from "node:test";
import type { MapNode } from "../src/contract.ts";
import { gradedScene } from "../src/answered.ts";
import { grade } from "../src/grading.ts";
import { center, crosses, EDGE_FONT, edgeLabel, edgeLine, edgeRoutes, labelBox, layered, nearestEdge, pathDistance, placeMissing, snapNode, textWidth, type Box, type Route } from "../src/layout.ts";
import { browserAnswer, browserModel, model, queueAnswer, queueModel, realAnswer, realModel } from "./fixtures.ts";

const overlap = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
// The mockup's learner layout, top-left coordinates.
const nodes: MapNode[] = [
  { id: "a", shape: "rectangle", x: 357, y: 39, w: 200, h: 46, label: "Full gradient g" },
  { id: "b", shape: "ellipse", x: 85, y: 159, w: 230, h: 62, label: "Minibatch estimate ĝ" },
  { id: "c", shape: "ellipse", x: 639, y: 152, w: 170, h: 56, label: "Batch size B" },
  { id: "d", shape: "rectangle", x: 305, y: 295, w: 190, h: 46, label: "Variance of ĝ" },
  { id: "e", shape: "rectangle", x: 639, y: 295, w: 170, h: 46, label: "Bias of ĝ > 0" },
];

test("an arrow end snaps to the nearest outline within 16px", () => {
  const box: MapNode = { id: "r", shape: "rectangle", x: 0, y: 0, w: 100, h: 40, label: "" };
  const ellipse: MapNode = { id: "e", shape: "ellipse", x: 0, y: 70, w: 100, h: 40, label: "" };
  assert.equal(snapNode([box], [50, 44])?.id, "r");
  assert.equal(snapNode([box], [50, 60]), undefined);
  assert.equal(snapNode([ellipse], [104, 90])?.id, "e");
  assert.equal(snapNode([ellipse], [120, 90]), undefined);
  assert.equal(snapNode([box, ellipse], [50, 50])?.id, "r", "10px from the box beats 20px from the ellipse");
  assert.equal(snapNode([box, ellipse], [50, 62])?.id, "e", "8px from the ellipse beats 22px from the box");
  assert.equal(snapNode([box, ellipse], [50, 20])?.id, "r", "an end inside a box stays on it");
});

test("a missing box sits beside the learner box it links to, without overlapping any box", () => {
  const grading = grade(model, { nodes, edges: [], annotations: [] });
  const placed = placeMissing({ nodes, edges: [], annotations: [] }, grading);
  const unbiased = placed.get("unb")!;
  assert.ok(unbiased);
  for (const node of nodes) assert.equal(overlap(unbiased, node), false, node.label);
  const [ux, uy] = center(unbiased), [bx, by] = center(nodes[1]!);
  assert.ok(Math.hypot(ux - bx, uy - by) < 200, "next to Minibatch estimate ĝ");
});

test("several missing boxes, linked or not, never overlap each other or the learner's", () => {
  const crowded = nodes.slice(0, 2);
  const grading = grade(model, { nodes: crowded, edges: [], annotations: [] });
  const placed = [...placeMissing({ nodes: crowded, edges: [], annotations: [] }, grading).values()];
  assert.equal(placed.length, 3);
  const all = [...crowded, ...placed];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) assert.equal(overlap(all[i]!, all[j]!), false, `${all[i]!.label} / ${all[j]!.label}`);
  const none = { nodes: [], edges: [], annotations: [] };
  const empty = [...placeMissing(none, grade(model, none)).values()];
  assert.equal(empty.length, 5);
  for (let i = 0; i < empty.length; i++) for (let j = i + 1; j < empty.length; j++) assert.equal(overlap(empty[i]!, empty[j]!), false);
});

test("the model map is layered top-down along arrow direction, and survives cycles", () => {
  const placed = new Map(layered(model.nodes, model.edges).nodes.map(node => [node.id, node]));
  for (const edge of model.edges) assert.ok(placed.get(edge.from)!.y < placed.get(edge.to)!.y, `${edge.from} above ${edge.to}`);
  const row = [...placed.values()].filter(node => node.y === placed.get("g")!.y).sort((a, b) => a.x - b.x);
  for (let i = 1; i < row.length; i++) assert.ok(row[i - 1]!.x + row[i - 1]!.w < row[i]!.x);
  const cycle = layered([{ id: "a", label: "A" }, { id: "b", label: "B" }], [{ from: "a", to: "b", label: "x" }, { from: "b", to: "a", label: "y" }]);
  assert.equal(cycle.nodes.length, 2);
  assert.ok(cycle.nodes.every(node => Number.isFinite(node.y)));
});

type Segment = [[number, number], [number, number]];
const turn = (a: [number, number], b: [number, number], c: [number, number]) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
const intersect = ([a, b]: Segment, [c, d]: Segment) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;

test("arrows between the same two boxes, either way round, get distinct curves that never cross, labels on their own curve", () => {
  const check = (nodes: MapNode[], edges: { from: string; to: string; label: string; via?: [number, number][] }[]) => {
    const routes = edgeRoutes(nodes, edges);
    let pairs = 0;
    edges.forEach((edge, i) => edges.forEach((other, j) => {
      if (j <= i || [edge.from, edge.to].sort().join() !== [other.from, other.to].sort().join()) return;
      pairs++;
      const a = routes[i]!, b = routes[j]!, name = `${edge.from}->${edge.to} #${i} and ${other.from}->${other.to} #${j}`;
      for (const x of segments(a.points)) for (const y of segments(b.points)) assert.equal(intersect(x, y), false, `${name} cross`);
      const middle = a.points[Math.floor(a.points.length / 2)]!;
      assert.ok(pathDistance(b.points, middle) >= 20, `${name} are ${pathDistance(b.points, middle).toFixed(1)}px apart at the middle`);
      if (edge.label) for (const y of segments(b.points)) assert.equal(crosses(labelBox(a.label, edge.label), y, 0), false, `label "${edge.label}" stays off ${name}`);
    }));
    return pairs;
  };
  assert.equal(check(browserAnswer.nodes, browserAnswer.edges), 2, "the real Django answer has two opposite pairs");
  const modelMap = layered(browserModel.nodes, browserModel.edges);
  assert.equal(check(modelMap.nodes, modelMap.edges), 2, "and so does its model map");
  assert.equal(check(queueAnswer.nodes, queueAnswer.edges), 15, "the real queue answer has six arrows between Cliente and API");
  const lone = edgeRoutes(nodes, [{ from: "c", to: "e", label: "" }])[0]!;
  assert.equal(lone.points.length, 2, "a lone arrow with a clear path stays straight");
});

test("six arrows between two boxes fan out within 60px of the straight line, neighbours apart", () => {
  const ends: MapNode[] = [{ id: "a", shape: "rectangle", x: 0, y: 0, w: 120, h: 46, label: "A" }, { id: "b", shape: "rectangle", x: 400, y: 0, w: 120, h: 46, label: "B" }];
  const routes = edgeRoutes(ends, Array.from({ length: 6 }, () => ({ from: "a", to: "b", label: "" })));
  const y = center(ends[0]!)[1];
  const middles = routes.map(route => route!.points[Math.floor(route!.points.length / 2)]!);
  for (const route of routes) assert.ok(Math.max(...route!.points.map(p => Math.abs(p[1] - y))) <= 62, `arc ${Math.max(...route!.points.map(p => Math.abs(p[1] - y))).toFixed(1)}px past the line`);
  const offsets = middles.map(p => p[1] - y).sort((a, b) => a - b);
  for (let i = 1; i < offsets.length; i++) assert.ok(offsets[i]! - offsets[i - 1]! >= 20, `neighbours ${offsets[i - 1]!.toFixed(1)} and ${offsets[i]!.toFixed(1)} coincide`);
  assert.ok(offsets[5]! - offsets[0]! >= 100, "the fan uses the room it has");
});

test("a lone arrow that would cross another box bends around it", () => {
  const row = (["a", "m", "z"] as const).map((id, i): MapNode => ({ id, shape: "rectangle", x: i * 220, y: 0, w: 120, h: 46, label: id }));
  const route = edgeRoutes(row, [{ from: "a", to: "z", label: "" }])[0]!;
  assert.ok(route.points.length > 2, "the arrow bends");
  for (const segment of segments(route.points)) assert.equal(crosses(row[1]!, segment, 0), false, "and misses the middle box");
});

test("Text finds an arrow within 40px of any point of its path", () => {
  const [route] = edgeRoutes(nodes, [{ from: "c", to: "e", label: "" }]) as Route[];
  const [start, end] = route!.points as [[number, number], [number, number]];
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]), ux = (end[0] - start[0]) / length, uy = (end[1] - start[1]) / length;
  const along = (t: number, off: number): [number, number] => [(start[0] + end[0]) / 2 + ux * t - uy * off, (start[1] + end[1]) / 2 + uy * t + ux * off];
  assert.equal(nearestEdge([route!], along(30, 30)), 0, "30px along the path from its midpoint and 30px off it");
  assert.equal(nearestEdge([route!], along(0, 60)), -1, "60px off the path");
  assert.equal(nearestEdge([route!, route!], along(0, 10), 40, i => i === 1), 1, "only allowed arrows count");
});

test("arrows run between outlines and labels sit on the arrow's left", () => {
  const line = edgeLine(nodes[2]!, nodes[4]!)!;
  assert.ok(line[0][1] > nodes[2]!.y + nodes[2]!.h - 1 && line[1][1] < nodes[4]!.y);
  assert.equal(edgeLabel(line).anchor, "start", "a downward arrow is labelled on its right side of the page");
  assert.equal(edgeLine(nodes[0]!, { ...nodes[0]!, id: "z" }), null, "overlapping boxes get no arrow");
});

test("a reversed learner arrow is not overdrawn by a dashed missing arrow", () => {
  const map = { nodes: nodes.slice(0, 2), edges: [{ from: "a", to: "b", label: "estimates" }], annotations: [] };
  const scene = gradedScene(map, grade(model, map));
  assert.deepEqual(scene.edges.filter(edge => [edge.from, edge.to].sort().join() === "a,b").map(edge => edge.status), ["wrong"]);
});

const segments = (points: [number, number][]) => points.slice(1).map((point, i): [[number, number], [number, number]] => [points[i]!, point]);

test("real case: the missing box keeps clear of every learner box, arrow and arrow label", () => {
  const grading = grade(realModel, realAnswer);
  assert.deepEqual(grading.missingNodes.map(node => node.id), ["cost"]);
  const cost = placeMissing(realAnswer, grading).get("cost")!;
  const byId = new Map(realAnswer.nodes.map(node => [node.id, node]));
  for (const node of realAnswer.nodes) assert.equal(overlap({ x: node.x - 16, y: node.y - 16, w: node.w + 32, h: node.h + 32 }, cost), false, node.label);
  for (const edge of realAnswer.edges) {
    const line = edgeLine(byId.get(edge.from)!, byId.get(edge.to)!)!;
    assert.equal(crosses(cost, line, 16), false, `arrow ${edge.label}`);
    const label = labelBox(line, edge.label);
    assert.equal(overlap({ x: label.x - 16, y: label.y - 16, w: label.w + 32, h: label.h + 32 }, cost), false, `label ${edge.label}`);
  }
});

test("real case: the reversed learner arrow stays the only arrow between its two boxes", () => {
  const scene = gradedScene(realAnswer, grade(realModel, realAnswer));
  const between = scene.edges.filter(edge => [edge.from, edge.to].sort().join() === "n2,n3");
  assert.deepEqual(between.map(edge => [edge.from, edge.to, edge.status]), [["n2", "n3", "wrong"]]);
});

test("model map: arrow labels clear each other and every box, on the real Django and gradient maps", () => {
  for (const payload of [browserModel, realModel]) {
    const { nodes, edges } = layered(payload.nodes, payload.edges);
    const routes = edgeRoutes(nodes, edges);
    const labels = edges.map((edge, i) => ({ edge, box: labelBox(routes[i]!.label, edge.label) }));
    for (const [i, { edge, box }] of labels.entries()) {
      for (const node of nodes) assert.equal(overlap(box, node), false, `${edge.label} label on ${node.label}`);
      for (const other of labels.slice(i + 1)) assert.equal(overlap(box, other.box), false, `${edge.label} label on ${other.edge.label} label`);
    }
  }
});

test("queue model map: each opposite pair shares a layer and no label sits on another arrow", () => {
  const { nodes, edges } = layered(queueModel.nodes, queueModel.edges);
  const byId = new Map(nodes.map(node => [node.id, node]));
  let pairs = 0;
  for (const edge of edges) if (edges.some(back => back.from === edge.to && back.to === edge.from)) {
    pairs++;
    assert.equal(byId.get(edge.from)!.y, byId.get(edge.to)!.y, `${edge.from} and ${edge.to} share a layer`);
  }
  assert.equal(pairs, 4);
  const routes = edgeRoutes(nodes, edges);
  for (const [i, edge] of edges.entries()) {
    const box = labelBox(routes[i]!.label, edge.label);
    for (const [j, other] of routes.entries()) if (j !== i) for (const segment of segments(other!.points)) assert.equal(crosses(box, segment, 0), false, `"${edge.label}" label on the ${edges[j]!.label} arrow`);
    for (const node of nodes) assert.equal(overlap(box, node), false, `"${edge.label}" label on ${node.label}`);
  }
});

test("django model map: boxes joined both ways sit at least 120px apart and wider than their arrow labels", () => {
  const { nodes, edges } = layered(browserModel.nodes, browserModel.edges);
  const byId = new Map(nodes.map(node => [node.id, node]));
  let pairs = 0;
  for (const edge of edges) if (edge.from < edge.to && edges.some(back => back.from === edge.to && back.to === edge.from)) {
    pairs++;
    const [left, right] = [byId.get(edge.from)!, byId.get(edge.to)!].sort((a, b) => a.x - b.x);
    const gap = right!.x - (left!.x + left!.w);
    const widest = Math.max(...edges.filter(other => [other.from, other.to].sort().join() === [edge.from, edge.to].sort().join()).map(other => textWidth(other.label, EDGE_FONT)));
    assert.ok(gap >= 120, `${left!.label}–${right!.label} gap ${gap}px`);
    assert.ok(gap >= widest, `${left!.label}–${right!.label} gap ${gap}px under the ${widest}px label`);
  }
  assert.equal(pairs, 2);
});

test("real case: model map arrows bend around boxes and their labels sit clear of boxes", () => {
  const { nodes, edges } = layered(realModel.nodes, realModel.edges);
  const routes = edgeRoutes(nodes, edges);
  assert.ok(edges.find(edge => edge.label === "reduces")!.via, "the layer-skipping arrow bends");
  for (const [i, edge] of edges.entries()) {
    const points = routes[i]!.points;
    const label = labelBox(routes[i]!.label, edge.label);
    for (const node of nodes) {
      if (node.id !== edge.from && node.id !== edge.to) for (const segment of segments(points)) assert.equal(crosses(node, segment, 4), false, `${edge.label} through ${node.label}`);
      assert.equal(overlap(label, node), false, `${edge.label} label on ${node.label}`);
    }
    // The bent arrow runs through a slot wide enough to clear its neighbours' label text (no ✓/✗ in the model map).
    const at = edgeLabel(routes[i]!.label), w = textWidth(edge.label, EDGE_FONT);
    const text = { x: at.anchor === "start" ? at.x : at.anchor === "end" ? at.x - w : at.x - w / 2, y: at.y - 8, w, h: 16 };
    for (const [j, other] of edges.entries()) {
      if (other === edge || !other.via) continue;
      for (const segment of segments(routes[j]!.points)) assert.equal(crosses(text, segment, 0), false, `${edge.label} label on the ${other.label} arrow`);
    }
  }
});
