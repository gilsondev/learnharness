import assert from "node:assert/strict";
import { test } from "node:test";
import { Compile } from "typebox/compile";
import type { PluginBackendContext, PluginQuestionTypeDefinition } from "learnharness-plugin-api";
import { activate } from "../src/backend.ts";
import { answerState, definition, instructions, readMap } from "../src/contract.ts";
import { learner, model } from "./fixtures.ts";

const question = Compile(definition.questionSchema);
const answer = Compile(definition.answerSchema);
const validate = (payload: unknown, type: "check" | "predict" = "check") =>
  definition.validateQuestion({ chatId: "c", variant: "teach", contractVersion: 1, input: { type, nodeId: "n", question: "Map it", payload } as never });

test("registers one teacher-only check type that grades with the real grader, and cleans up", () => {
  const calls: unknown[] = [];
  const cleanup = activate({
    registerQuestionType(value) { calls.push(value); return () => { calls.push("question disposed"); }; },
    registerInstructions(value) { calls.push(value); return () => { calls.push("instructions disposed"); }; },
  } as PluginBackendContext);
  const registered = calls[0] as PluginQuestionTypeDefinition;
  assert.equal(registered.id, "concept-map");
  assert.equal(registered.label, "Concept map");
  assert.equal(registered.teach?.toolName, "concept_map_question");
  assert.equal(registered.probe, undefined);
  const result = registered.gradeAnswer!({ chatId: "c", questionId: "q", variant: "teach", contractVersion: 1, signal: new AbortController().signal,
    input: { type: "check", nodeId: "n", question: "Map it", payload: model as never }, answer: learner as never }) as { concepts: unknown };
  assert.deepEqual(result.concepts, { matched: 4, total: 5 });
  assert.deepEqual(calls[1], { agents: ["teacher"], text: instructions });
  cleanup();
  assert.deepEqual(calls.slice(2), ["instructions disposed", "question disposed"]);
});

test("teacher payload: nodes with ids, labels and aliases; labelled edges without aliases", () => {
  assert.equal(question.Check(model), true);
  for (const payload of [
    { nodes: [], edges: [] },
    { nodes: [{ id: " ", label: "x" }], edges: [] },
    { nodes: [{ id: "a", label: "" }], edges: [] },
    { nodes: [{ id: "a", label: "x", aliases: [""] }], edges: [] },
    { nodes: [{ id: "a", label: "x" }], edges: [{ from: "a", to: "a", label: " " }] },
    { nodes: [{ id: "a", label: "x", shape: "rectangle" }], edges: [] },
    { nodes: [{ id: "a", label: "x" }] },
    { nodes: [{ id: "a", label: "x" }, { id: "b", label: "y" }], edges: [{ from: "a", to: "b", label: "is", aliases: ["has"] }] },
  ]) assert.equal(question.Check(payload), false, JSON.stringify(payload));
});

test("validateQuestion requires unique ids, known edge ends and the check type", () => {
  assert.deepEqual(validate(model), []);
  assert.deepEqual(validate({ nodes: [{ id: "a", label: "x" }, { id: "a", label: "y" }], edges: [] }), ['Node id "a" is used more than once.']);
  assert.deepEqual(validate({ nodes: [{ id: "a", label: "x" }], edges: [{ from: "a", to: "z", label: "is" }] }), ['Edge "is" refers to unknown node id "z".']);
  assert.match(validate(model, "predict")!.join(), /type "check"/);
  assert.deepEqual(validate({ nodes: [{ id: "a", label: "a" }], edges: [{ from: "a", to: "a", label: "is" }] }), ['Edge "is" points from node "a" to itself.']);
  const two = [{ id: "a", label: "x" }, { id: "b", label: "y" }];
  assert.deepEqual(validate({ nodes: two, edges: [{ from: "a", to: "b", label: "is" }, { from: "a", to: "b", label: "has" }] }),
    ['Two edges point from node "a" to node "b"; arrows are graded by direction only, so keep one.']);
  assert.deepEqual(validate({ nodes: two, edges: [{ from: "a", to: "b", label: "asks" }, { from: "b", to: "a", label: "answers" }] }), [], "one edge each way is fine");
});

test("validateQuestion refuses labels and aliases that two nodes accept, or that are empty once normalized", () => {
  const collide = (nodes: unknown[]) => validate({ nodes, edges: [] })!;
  assert.match(collide([{ id: "a", label: "Variância" }, { id: "b", label: "variancia" }]).join(), /Nodes "a" and "b" both accept "variancia"/);
  assert.match(collide([{ id: "a", label: "x", aliases: ["Batch size"] }, { id: "b", label: "batch  SIZE" }]).join(), /Nodes "a" and "b"/);
  assert.match(collide([{ id: "a", label: "Batch size" }, { id: "b", label: "y", aliases: ["batch size"] }]).join(), /Nodes "a" and "b"/);
  assert.deepEqual(collide([{ id: "a", label: "g" }, { id: "b", label: "ĝ" }]), [], "ĝ and g are different concepts");
  assert.deepEqual(collide([{ id: "a", label: "x", aliases: ["X"] }]), [], "a node may repeat its own label");
  assert.deepEqual(collide([{ id: "a", label: "$$" }]), ['"$$" in node "a" has no text left once markup is removed.']);
  assert.match(collide([{ id: "a", label: "x", aliases: ["**"] }]).join(), /"\*\*" in node "a"/);
  assert.deepEqual(validate({ nodes: [{ id: "a", label: "x" }, { id: "b", label: "y" }], edges: [{ from: "a", to: "b", label: "``" }] }),
    ['"``" in edge "``" has no text left once markup is removed.']);
});

test("answer schema accepts drawn maps and rejects malformed items", () => {
  assert.equal(answer.Check(learner), true);
  assert.equal(answer.Check({ nodes: [], edges: [], annotations: [{ type: "line", from: [0, 0], to: [1, 1], arrow: true }] }), true);
  for (const value of [
    {}, { nodes: [], edges: [] },
    { nodes: [{ id: "a", shape: "circle", x: 0, y: 0, w: 1, h: 1, label: "" }], edges: [], annotations: [] },
    { nodes: [], edges: [], annotations: [{ type: "stroke", points: [[0]] }] },
    { nodes: [], edges: [], annotations: [{ type: "text", x: 0, y: 0 }] },
  ]) assert.equal(answer.Check(value), false, JSON.stringify(value));
});

test("editor readiness: empty, unready without a labelled box, ready with one", () => {
  assert.deepEqual(answerState(readMap(null)), { status: "empty" });
  const note = { nodes: [], edges: [], annotations: [{ type: "text" as const, x: 0, y: 0, text: "hi" }] };
  assert.equal(answerState(note).status, "unready");
  const unlabelled = { ...note, nodes: [{ ...learner.nodes[0]!, label: " " }] };
  assert.equal(answerState(unlabelled).status, "unready");
  assert.deepEqual(answerState(learner), { status: "ready", value: learner });
  assert.deepEqual(readMap({ nodes: "x" }), { nodes: [], edges: [], annotations: [] });
});

test("instructions teach when a map fits, how to write ids, labels and aliases, and that notes are not graded", () => {
  for (const pattern of [/three or more ideas relate/, /asks to be checked with concept maps/, /short id/, /aliases/, /plain text/, /never graded/, /PNG/, /one or two words/, /whole words/, /aliases for box names only/, /label is not graded/, /arrow labels in the JSON/]) assert.match(instructions, pattern);
});
