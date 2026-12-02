import assert from "node:assert/strict";
import { test } from "node:test";
import type { ConceptMap } from "../src/contract.ts";
import { grade, isComplete, normalize, readGrading } from "../src/grading.ts";
import { box, browserAnswer, browserModel, learner, model, queueAnswer, queueModel } from "./fixtures.ts";

test("normalize ignores case, whitespace, simple TeX/Markdown and accents on vowels, c and n", () => {
  assert.equal(normalize("  Batch\n SIZE   b "), "batch size b");
  assert.equal(normalize("Minibatch estimate ĝ"), normalize("minibatch ESTIMATE ĝ"));
  assert.equal(normalize("Café"), "cafe");
  assert.equal(normalize("Variancia"), normalize("Variância"));
  assert.equal(normalize("Ação ÑANDÚ"), "acao nandu");
  assert.notEqual(normalize("Variance of g"), normalize("Variance of ĝ"));
  assert.notEqual(normalize("E[g] = ĝ"), normalize("E[ĝ] = g"));
  assert.notEqual(normalize("ŷ"), normalize("y"));
  assert.notEqual(normalize("θ̂"), normalize("θ"));
  assert.equal(normalize("\\hat{g}"), normalize("ĝ"));
  assert.equal(normalize("\\hat g"), normalize("ĝ"));
  assert.equal(normalize("\\widehat{y}"), normalize("ŷ"));
  assert.notEqual(normalize("\\hat{g}"), normalize("g"));
  assert.equal(normalize("$E[\\hat{g}] = g$"), normalize("E[ĝ]=g"));
  assert.equal(normalize("\\(\\mathbf{x}_i\\)"), normalize("x_i"));
  assert.equal(normalize("**bold** `code` x^2"), normalize("bold code x²"));
  assert.equal(normalize("\\alpha\\,decay"), "alpha decay");
  assert.equal(normalize("a ~ b"), "a b");
  assert.notEqual(normalize("variance"), normalize("variant"));
  assert.notEqual(normalize("x > 0"), normalize("x < 0"));
  assert.equal(normalize(" \n\t"), "");
});

test("the mockup map scores 4 of 5 concepts and 3 of 4 links, marking each item", () => {
  const result = grade(model, learner);
  assert.deepEqual(result.concepts, { matched: 4, total: 5 });
  assert.deepEqual(result.links, { matched: 3, total: 4 });
  assert.deepEqual(result.nodes.map(node => [node.id, node.status, node.matches]), [
    ["a", "correct", "g"], ["b", "correct", "ghat"], ["c", "correct", "B"], ["d", "correct", "var"], ["e", "wrong", undefined],
  ]);
  assert.deepEqual(result.edges.map(edge => edge.status), ["correct", "correct", "correct", "wrong"]);
  assert.deepEqual(result.missingNodes, [{ id: "unb", label: "Unbiased: E[ĝ] = g" }]);
  assert.deepEqual(result.missingEdges, [{ from: "ghat", to: "unb", label: "is" }]);
  assert.deepEqual(readGrading(JSON.parse(JSON.stringify(result))), result);
});

test("annotations never count, even when their text matches a model label", () => {
  const result = grade(model, { nodes: [], edges: [], annotations: learner.annotations });
  assert.deepEqual(result.concepts, { matched: 0, total: 5 });
  assert.equal(result.missingNodes.length, 5);
  assert.equal(result.missingEdges.length, 4);
});

test("aliases count for nodes", () => {
  const result = grade(model, { nodes: [box("x", "MINIBATCH  gradient"), box("y", "E[\\hat g]=g")], edges: [{ from: "x", to: "y", label: " IS " }], annotations: [] });
  assert.deepEqual(result.nodes.map(node => node.matches), ["ghat", "unb"]);
  assert.deepEqual(result.edges.map(edge => edge.status), ["correct"]);
});

test("the real browser/Django/PostgreSQL map scores 3 of 3 concepts and 4 of 4 links", () => {
  const result = grade(browserModel, browserAnswer);
  assert.deepEqual(result.concepts, { matched: 3, total: 3 });
  assert.deepEqual(result.links, { matched: 4, total: 4 });
  assert.deepEqual(result.nodes.map(node => node.matches), ["nav", "dj", "pg"]);
  assert.deepEqual(result.missingEdges, []);
});

test("a box containing a model name as whole words matches only when exactly one free node is hit", () => {
  const payload = { nodes: [{ id: "web", label: "Browser" }, { id: "db", label: "Database", aliases: ["BD"] }, { id: "srv", label: "Server" }], edges: [] };
  const matches = (...labels: string[]) => grade(payload, { nodes: labels.map((label, i) => box(`n${i}`, label)), edges: [], annotations: [] }).nodes.map(node => node.matches);
  assert.deepEqual(matches("Browser (user)"), ["web"]);
  assert.deepEqual(matches("Web browser"), ["web"]);
  assert.deepEqual(matches("BD principal"), ["db"]);
  assert.deepEqual(matches("BDados"), [undefined], "BD must be a whole word");
  assert.deepEqual(matches("Browsers"), [undefined], "Browser must be a whole word");
  assert.deepEqual(matches("Browser talks to Server"), [undefined], "two free model nodes hit");
  assert.deepEqual(matches("Server", "Browser talks to Server"), ["srv", "web"], "only still-unmatched nodes count");
  assert.deepEqual(matches("Server app", "Server"), [undefined, "srv"], "exact matches go first");
  assert.deepEqual(matches("Browser", "Browser (user)"), ["web", undefined], "a model node matches once");
});

test("a model node matches at most one learner node; duplicates are wrong", () => {
  const result = grade(model, { nodes: [box("1", "Batch size B"), box("2", "batch size b")], edges: [], annotations: [] });
  assert.deepEqual(result.nodes.map(node => node.status), ["correct", "wrong"]);
  assert.deepEqual(result.concepts, { matched: 1, total: 5 });
});

test("an edge is graded by its ends and direction, never its label", () => {
  const nodes = [box("b", "Minibatch estimate ĝ"), box("a", "Full gradient g"), box("e", "Bias")];
  const statuses = (edges: ConceptMap["edges"]) => grade(model, { nodes, edges, annotations: [] }).edges.map(edge => edge.status);
  assert.deepEqual(statuses([{ from: "b", to: "a", label: "estimates" }]), ["correct"]);
  assert.deepEqual(statuses([{ from: "b", to: "a", label: "approximates" }]), ["correct"], "different label");
  assert.deepEqual(statuses([{ from: "b", to: "a", label: "" }]), ["correct"], "unlabelled arrow");
  assert.deepEqual(statuses([{ from: "a", to: "b", label: "estimates" }]), ["wrong"], "reversed direction");
  assert.deepEqual(statuses([{ from: "b", to: "e", label: "estimates" }]), ["wrong"], "unmatched end");
  assert.deepEqual(statuses([{ from: "b", to: "missing-id", label: "estimates" }]), ["wrong"], "unknown end");
  assert.deepEqual(statuses([{ from: "b", to: "a", label: "estimates" }, { from: "b", to: "a", label: "" }]), ["correct", "neutral"], "a model edge matches once; a second arrow that way is neutral");
  assert.deepEqual(statuses([{ from: "a", to: "b", label: "" }, { from: "a", to: "b", label: "" }]), ["wrong", "wrong"], "repeats of a wrong direction stay wrong");
});

test("a second arrow in a matched direction is neutral and keeps the badge green", () => {
  const payload = { nodes: [{ id: "x", label: "X" }, { id: "y", label: "Y" }], edges: [{ from: "x", to: "y", label: "feeds" }] };
  const result = grade(payload, { nodes: [box("1", "X"), box("2", "Y")], edges: [{ from: "1", to: "2", label: "" }, { from: "1", to: "2", label: "again" }], annotations: [] });
  assert.deepEqual(result.edges.map(edge => edge.status), ["correct", "neutral"]);
  assert.deepEqual(result.links, { matched: 1, total: 1 });
  assert.equal(isComplete(result), true);
  assert.equal(isComplete({ ...result, edges: [...result.edges, { from: "2", to: "1", label: "", status: "wrong" }] }), false, "a wrong arrow still blocks it");
});

test("the real queue map: Cliente→API is correct, the four repeats are neutral, the reversed Worker→RabbitMQ is wrong", () => {
  const result = grade(queueModel, queueAnswer);
  assert.deepEqual(result.concepts, { matched: 5, total: 5 });
  assert.deepEqual(result.links, { matched: 5, total: 7 });
  assert.deepEqual(result.edges.map(edge => edge.status), ["correct", "correct", "correct", "wrong", "neutral", "neutral", "neutral", "neutral", "correct", "correct"]);
  assert.deepEqual(result.missingEdges.map(edge => `${edge.from}->${edge.to}`), ["rabbit->worker", "banco->api"]);
});

test("blank learner labels never match", () => {
  const result = grade({ nodes: [{ id: "x", label: "x" }], edges: [] }, { nodes: [box("1", "  ")], edges: [], annotations: [] });
  assert.equal(result.nodes[0]!.status, "wrong");
});

test("readGrading refuses foreign shapes", () => {
  for (const value of [null, 1, "x", [], {}, { concepts: { matched: 1, total: 1 } }]) assert.equal(readGrading(value), null);
});
