import type { ConceptMap, ConceptMapPayload, MapNode } from "../src/contract.ts";

export const model: ConceptMapPayload = {
  nodes: [
    { id: "g", label: "Full gradient g" },
    { id: "ghat", label: "Minibatch estimate ĝ", aliases: ["minibatch gradient"] },
    { id: "B", label: "Batch size B" },
    { id: "var", label: "Variance of ĝ" },
    { id: "unb", label: "Unbiased: E[ĝ] = g", aliases: ["E[ĝ] = g"] },
  ],
  edges: [
    { from: "ghat", to: "g", label: "estimates" },
    { from: "ghat", to: "var", label: "has" },
    { from: "B", to: "var", label: "shrinks", aliases: ["reduces"] },
    { from: "ghat", to: "unb", label: "is" },
  ],
};
export const box = (id: string, label: string): MapNode => ({ id, shape: "rectangle", x: 0, y: 0, w: 160, h: 46, label });
// The learner map from the mockups: one wrong box and one wrong arrow.
export const learner: ConceptMap = {
  nodes: [box("a", "Full gradient g"), box("b", "Minibatch estimate ĝ"), box("c", "Batch size B"), box("d", "Variance of ĝ"), box("e", "Bias of ĝ > 0")],
  edges: [
    { from: "b", to: "a", label: "estimates" },
    { from: "b", to: "d", label: "has" },
    { from: "c", to: "d", label: "shrinks" },
    { from: "c", to: "e", label: "reduces" },
  ],
  annotations: [{ type: "text", x: 0, y: 0, text: "Batch size B" }, { type: "stroke", points: [[0, 0], [4, 4]] }],
};

// A real Electron run: the learner reversed "sets size of" and left out "Compute per step".
export const realModel: ConceptMapPayload = {
  nodes: [
    { id: "full", label: "Full gradient g", aliases: ["full-batch gradient", "g", "true gradient"] },
    { id: "mb", label: "Minibatch gradient g_B", aliases: ["minibatch estimate", "g_B", "minibatch gradient", "ĝ"] },
    { id: "batch", label: "Batch size B", aliases: ["B", "minibatch size", "batch size"] },
    { id: "noise", label: "Noise variance σ²/B", aliases: ["variance", "sigma^2/B", "noise", "σ²/B", "noise std"] },
    { id: "cost", label: "Compute per step", aliases: ["cost per step", "cost", "compute"] },
  ],
  edges: [
    { from: "mb", to: "full", label: "estimates", aliases: ["is unbiased estimate of", "approximates", "is an unbiased estimate of", "is unbiased for"] },
    { from: "batch", to: "mb", label: "sets size of", aliases: ["determines", "sets", "defines", "controls size of"] },
    { from: "mb", to: "noise", label: "has variance", aliases: ["has noise", "variance is", "is noisy with"] },
    { from: "batch", to: "noise", label: "reduces", aliases: ["shrinks", "lowers", "controls", "divides"] },
    { from: "batch", to: "cost", label: "increases", aliases: ["raises", "scales", "drives"] },
  ],
};
export const realAnswer: ConceptMap = {
  nodes: [
    { id: "n1", shape: "rectangle", x: 562, y: 160, w: 230, h: 60, label: "Full gradient g" },
    { id: "n2", shape: "ellipse", x: 272, y: 320, w: 240, h: 70, label: "minibatch estimate" },
    { id: "n3", shape: "ellipse", x: 812, y: 320, w: 200, h: 70, label: "Batch size B" },
    { id: "n4", shape: "rectangle", x: 412, y: 520, w: 200, h: 60, label: "Variance" },
    { id: "n5", shape: "rectangle", x: 812, y: 520, w: 200, h: 60, label: "Bias of ĝ > 0" },
  ],
  edges: [
    { from: "n2", to: "n1", label: "approximates" },
    { from: "n3", to: "n4", label: "shrinks" },
    { from: "n2", to: "n4", label: "has variance" },
    { from: "n2", to: "n3", label: "sets size of" },
    { from: "n3", to: "n5", label: "reduces" },
  ],
  annotations: [
    { type: "text", x: 232, y: 190, text: "reduces noise?" },
    { type: "stroke", points: [[1012, 170], [1012, 170], [1016, 177.2], [1020, 182.6], [1024, 185.0], [1028, 183.6], [1032, 179.0], [1036, 172.1], [1040, 164.7], [1044, 158.6], [1048, 155.3], [1052, 155.6], [1056, 159.4], [1060, 165.8], [1064, 173.2], [1068, 179.9], [1072, 184.1], [1076, 184.8], [1080, 182.0], [1084, 176.2], [1088, 168.9]] },
    { type: "line", from: [182, 640], to: [312, 700], arrow: false },
    { type: "line", from: [1092, 220], to: [1132, 280], arrow: true },
  ],
};
