import assert from "node:assert/strict";
import { test } from "node:test";
import type { MapNode } from "../src/contract.ts";
import { gradedScene } from "../src/answered.ts";
import { grade } from "../src/grading.ts";
import { center, crosses, EDGE_FONT, edgeLabel, edgeLine, edgeRoute, labelBox, labelSegment, layered, placeMissing, segmentDistance, sideShift, snapNode, textWidth, type Box } from "../src/layout.ts";
import { browserAnswer, browserModel, model, realAnswer, realModel } from "./fixtures.ts";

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

test("two arrows running opposite ways between the same boxes sit apart, each with its label on its own side", () => {
  const check = (nodes: MapNode[], edges: { from: string; to: string; label: string; via?: [number, number][] }[]) => {
    const byId = new Map(nodes.map(node => [node.id, node]));
    const route = (edge: typeof edges[number]) => edgeRoute(byId.get(edge.from)!, byId.get(edge.to)!, edge.via, sideShift(edges, edge))!;
    let pairs = 0;
    for (const edge of edges) {
      const back = edges.find(other => other.from === edge.to && other.to === edge.from);
      if (!back) continue;
      pairs++;
      const segment = labelSegment(route(edge)), other = labelSegment(route(back));
      const gap = Math.min(...segment.map(p => segmentDistance(p, ...other)), ...other.map(p => segmentDistance(p, ...segment)));
      assert.ok(gap >= 12, `${edge.from}->${edge.to} is ${gap.toFixed(1)}px from its reverse`);
      if (edge.label) assert.ok(!crosses(labelBox(segment, edge.label), other, 0), `label "${edge.label}" stays off the reverse arrow`);
    }
    return pairs;
  };
  assert.equal(check(browserAnswer.nodes, browserAnswer.edges), 4, "the real Django answer has two opposite pairs");
  const modelMap = layered(browserModel.nodes, browserModel.edges);
  assert.equal(check(modelMap.nodes, modelMap.edges), 4, "and so does its model map");
  assert.equal(sideShift(browserAnswer.edges, browserAnswer.edges[0]!), 7);
  assert.equal(sideShift(model.edges, model.edges[0]!), 0, "a one-way arrow stays on the line between the boxes");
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
    const byId = new Map(nodes.map(node => [node.id, node]));
    const labels = edges.map(edge => ({ edge, box: labelBox(labelSegment(edgeRoute(byId.get(edge.from)!, byId.get(edge.to)!, edge.via, sideShift(edges, edge))!), edge.label) }));
    for (const [i, { edge, box }] of labels.entries()) {
      for (const node of nodes) assert.equal(overlap(box, node), false, `${edge.label} label on ${node.label}`);
      for (const other of labels.slice(i + 1)) assert.equal(overlap(box, other.box), false, `${edge.label} label on ${other.edge.label} label`);
    }
  }
});

test("real case: model map arrows bend around boxes and their labels sit clear of boxes", () => {
  const { nodes, edges } = layered(realModel.nodes, realModel.edges);
  const byId = new Map(nodes.map(node => [node.id, node]));
  assert.ok(edges.find(edge => edge.label === "reduces")!.via, "the layer-skipping arrow bends");
  for (const edge of edges) {
    const points = edgeRoute(byId.get(edge.from)!, byId.get(edge.to)!, edge.via)!;
    const label = labelBox(labelSegment(points), edge.label);
    for (const node of nodes) {
      if (node.id !== edge.from && node.id !== edge.to) for (const segment of segments(points)) assert.equal(crosses(node, segment, 4), false, `${edge.label} through ${node.label}`);
      assert.equal(overlap(label, node), false, `${edge.label} label on ${node.label}`);
    }
    // The bent arrow runs through a slot wide enough to clear its neighbours' label text (no ✓/✗ in the model map).
    const at = edgeLabel(labelSegment(points)), w = textWidth(edge.label, EDGE_FONT);
    const text = { x: at.anchor === "start" ? at.x : at.anchor === "end" ? at.x - w : at.x - w / 2, y: at.y - 8, w, h: 16 };
    for (const other of edges) {
      if (other === edge || !other.via) continue;
      const route = edgeRoute(byId.get(other.from)!, byId.get(other.to)!, other.via)!;
      for (const segment of segments(route)) assert.equal(crosses(text, segment, 0), false, `${edge.label} label on the ${other.label} arrow`);
    }
  }
});
