import type { JsonValue, PluginQuestionAnswerState, PluginQuestionTypeDefinition } from "learnharness-plugin-api";
import { normalize } from "./grading.ts";

export const QUESTION_TYPE_ID = "concept-map";

export type ModelNode = { id: string; label: string; aliases?: string[] };
export type ModelEdge = { from: string; to: string; label: string };
export type ConceptMapPayload = { nodes: ModelNode[]; edges: ModelEdge[] };

export type Shape = "rectangle" | "ellipse";
export type Point = [number, number];
/** x/y is the top-left corner, in canvas pixels. */
export type MapNode = { id: string; shape: Shape; x: number; y: number; w: number; h: number; label: string };
export type MapEdge = { from: string; to: string; label: string };
export type Annotation =
  | { type: "stroke"; points: Point[] }
  | { type: "line"; from: Point; to: Point; arrow: boolean }
  | { type: "text"; x: number; y: number; text: string };
export type ConceptMap = { nodes: MapNode[]; edges: MapEdge[]; annotations: Annotation[] };

export const instructions = "Prefer concept_map_question with type \"check\" when an understanding check is about how three or more ideas relate (causes, parts, dependencies, data or control flow, what changes what); keep the quiz for an isolated fact or a single step. If the learner asks to be checked with concept maps, use concept_map_question for those checks instead of the quiz. The learner draws boxes and labelled arrows on a canvas. Write the prompt in question: say what to connect and that every arrow needs a label. In payload, give the model map you expect: nodes with a short id and a short concept name as label (one or two words, such as \"Browser\" or \"Batch size B\"), and edges from one node id to another with a short verb phrase as label (\"estimates\", \"reduces\"), pointing in the direction the relation reads. At most one edge per direction between two nodes. Keep the map small: about 3 to 7 nodes and up to 8 edges. Grading is deterministic. A box matches a node when its text equals the node label or an alias, ignoring case, spacing, accents and simple TeX, or when it contains exactly one node's label or alias as whole words (\"Browser (user)\" matches \"Browser\"). Add aliases for box names only: synonyms, symbols, abbreviations. An arrow is graded only by its ends and direction; its label is not graded. The learner may draw several arrows between the same two boxes: the first one in a model direction is graded, and further ones that way are neutral. Write labels as plain text with Unicode such as ĝ or ≥, not TeX. After submission you receive the learner's map as JSON, per-item results (correct, wrong, neutral, missing) and a PNG of the drawing. Read the learner's arrow labels in the JSON and discuss in your reply whether they state the relation correctly. Pen strokes, lines and loose text are the learner's notes and are never graded. Use the result as evidence about the learner's model: discuss wrong and missing links, not only the score.";

const text = (description: string) => ({ type: "string", pattern: "\\S", description });
const aliases = {
  type: "array",
  items: { type: "string", pattern: "\\S" },
  description: "Other names that count as this concept: synonyms, symbols or abbreviations. A box matches when its text equals one, ignoring case, spacing, accents and simple TeX, or contains exactly one node's name as whole words.",
};
const number = { type: "number" };
const point = { type: "array", items: number, minItems: 2, maxItems: 2 };

export const definition = {
  id: QUESTION_TYPE_ID,
  label: "Concept map",
  contractVersion: 1,
  showThinking: true,
  questionSchema: {
    type: "object",
    properties: {
      nodes: {
        type: "array",
        minItems: 1,
        description: "Concepts of the model map. The learner sees them only after submitting.",
        items: {
          type: "object",
          properties: {
            id: text("Short unique id that edges refer to, such as \"ghat\" or \"bias\". Never shown to the learner."),
            label: text("Short concept name, one or two words, as a learner would write it in a box, such as \"Browser\" or \"Batch size B\"."),
            aliases,
          },
          required: ["id", "label"],
          additionalProperties: false,
        },
      },
      edges: {
        type: "array",
        description: "Arrows of the model map, at most one per direction between two nodes. A learner arrow is graded by its ends and direction only: it points from `from` to `to`.",
        items: {
          type: "object",
          properties: {
            from: text("Node id where the arrow starts."),
            to: text("Node id the arrow points to."),
            label: text("Short verb phrase for the relation, such as \"estimates\" or \"reduces\". Shown on missing arrows; not used for grading."),
          },
          required: ["from", "to", "label"],
          additionalProperties: false,
        },
      },
    },
    required: ["nodes", "edges"],
    additionalProperties: false,
  },
  answerSchema: {
    type: "object",
    properties: {
      nodes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", pattern: "\\S" },
            shape: { type: "string", enum: ["rectangle", "ellipse"] },
            x: number, y: number, w: number, h: number,
            label: { type: "string" },
          },
          required: ["id", "shape", "x", "y", "w", "h", "label"],
          additionalProperties: false,
        },
      },
      edges: {
        type: "array",
        items: {
          type: "object",
          properties: { from: { type: "string" }, to: { type: "string" }, label: { type: "string" } },
          required: ["from", "to", "label"],
          additionalProperties: false,
        },
      },
      annotations: {
        type: "array",
        items: {
          anyOf: [
            { type: "object", properties: { type: { const: "stroke" }, points: { type: "array", items: point } }, required: ["type", "points"], additionalProperties: false },
            { type: "object", properties: { type: { const: "line" }, from: point, to: point, arrow: { type: "boolean" } }, required: ["type", "from", "to", "arrow"], additionalProperties: false },
            { type: "object", properties: { type: { const: "text" }, x: number, y: number, text: { type: "string" } }, required: ["type", "x", "y", "text"], additionalProperties: false },
          ],
        },
      },
    },
    required: ["nodes", "edges", "annotations"],
    additionalProperties: false,
  },
  teach: {
    toolName: "concept_map_question",
    description: "Ask the learner to draw a concept map: boxes for concepts and labelled arrows for relations. Supply the model map as payload {nodes:[{id,label,aliases?}], edges:[{from,to,label}]}. On submission the boxes and arrow directions are graded deterministically against it, and you receive the map JSON, per-item results and a PNG.",
  },
  validateQuestion({ input }) {
    const { nodes, edges } = input.payload as ConceptMapPayload;
    const problems: string[] = [];
    if (input.type === "predict") problems.push("A concept map is an understanding check: pose it with type \"check\".");
    const ids = new Set<string>();
    // Matching is greedy, so two model nodes that accept the same text could swap and misgrade a correct map.
    const owner = new Map<string, string>();
    const blank = (text: string, item: string) => { if (!normalize(text)) problems.push(`"${text}" in ${item} has no text left once markup is removed.`); };
    for (const node of nodes) {
      if (ids.has(node.id)) problems.push(`Node id "${node.id}" is used more than once.`);
      ids.add(node.id);
      for (const text of [node.label, ...(node.aliases ?? [])]) {
        blank(text, `node "${node.id}"`);
        const key = normalize(text), other = owner.get(key);
        if (key && other !== undefined && other !== node.id) problems.push(`Nodes "${other}" and "${node.id}" both accept "${text}"; make their labels and aliases distinct.`);
        if (key) owner.set(key, node.id);
      }
    }
    const directions = new Set<string>();
    for (const edge of edges) {
      for (const end of [edge.from, edge.to]) if (!ids.has(end)) problems.push(`Edge "${edge.label}" refers to unknown node id "${end}".`);
      if (edge.from === edge.to) problems.push(`Edge "${edge.label}" points from node "${edge.from}" to itself.`);
      blank(edge.label, `edge "${edge.label}"`);
      const direction = `${edge.from}\n${edge.to}`;
      if (directions.has(direction)) problems.push(`Two edges point from node "${edge.from}" to node "${edge.to}"; arrows are graded by direction only, so keep one.`);
      directions.add(direction);
    }
    return problems;
  },
} satisfies PluginQuestionTypeDefinition;

/** Empty only when nothing is drawn; Submit needs at least one labelled box. */
export function answerState(map: ConceptMap): PluginQuestionAnswerState {
  if (!map.nodes.length && !map.edges.length && !map.annotations.length) return { status: "empty" };
  return { status: map.nodes.some(node => /\S/.test(node.label)) ? "ready" : "unready", value: map as unknown as JsonValue };
}

export function readMap(value: unknown): ConceptMap {
  const map = value !== null && typeof value === "object" && !Array.isArray(value) ? value as Partial<ConceptMap> : {};
  return {
    nodes: Array.isArray(map.nodes) ? map.nodes : [],
    edges: Array.isArray(map.edges) ? map.edges : [],
    annotations: Array.isArray(map.annotations) ? map.annotations : [],
  };
}
