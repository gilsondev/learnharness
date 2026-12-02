import type { ConceptMap, ConceptMapPayload, MapNode, ModelNode } from "./contract.ts";

export interface NodeResult { id: string; label: string; status: "correct" | "wrong"; matches?: string }
/** `neutral`: a further arrow in a direction an earlier arrow already matched; neither right nor wrong. */
export interface EdgeResult { from: string; to: string; label: string; status: "correct" | "wrong" | "neutral" }
export interface Grading {
  concepts: { matched: number; total: number };
  links: { matched: number; total: number };
  /** Learner items in drawing order; `matches` is the model node id. */
  nodes: NodeResult[];
  edges: EdgeResult[];
  /** Model items the learner did not draw; edge ends are model node ids. */
  missingNodes: { id: string; label: string }[];
  missingEdges: { from: string; to: string; label: string }[];
}

const ACCENTS: Record<string, string> = { hat: "\u0302", widehat: "\u0302", tilde: "\u0303", widetilde: "\u0303", bar: "\u0304", overline: "\u0304", dot: "\u0307", ddot: "\u0308", vec: "\u20d7" };
const ACCENT = /\\(hat|widehat|tilde|widetilde|bar|overline|dot|ddot|vec)(?![a-zA-Z])\s*(?:\{([^{}]*)\}|(\\[a-zA-Z]+|[^\s\\{}]))/g;
const FORMATTING = /\\(?:hat|widehat|tilde|widetilde|bar|overline|dot|ddot|vec|mathbf|mathrm|mathit|mathcal|mathbb|boldsymbol|textbf|textit|text|operatorname|displaystyle|left|right)(?![a-zA-Z])/g;

/**
 * Case, whitespace, simple TeX/Markdown markup and accents on a, e, i, o, u, c, n never decide a match.
 * Other marks are meaning in math (ĝ is not g), so `\hat{g}` becomes g + U+0302 like ĝ.
 */
export function normalize(text: string): string {
  return text
    .replace(ACCENT, (_, accent: string, braced?: string, single?: string) => (braced ?? single ?? "") + ACCENTS[accent])
    .replace(/\\[,;:! ]|~/g, " ")
    .replace(FORMATTING, "")
    .replace(/\\[()[\]]/g, "")
    .replace(/\\([a-zA-Z]+)/g, "$1")
    .replace(/[$*_`{}^]/g, "")
    .normalize("NFKD").replace(/([aeioucnAEIOUCN])\p{M}+/gu, "$1")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/ ?([^\p{L}\p{M}\p{N} ]) ?/gu, "$1")
    .trim();
}

const names = (model: ModelNode) => [model.label, ...(model.aliases ?? [])].map(normalize).filter(Boolean);
const WORD = "[\\p{L}\\p{M}\\p{N}]";
const containsWords = (text: string, words: string) =>
  new RegExp(`(?<!${WORD})${words.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!${WORD})`, "u").test(text);

/**
 * A box matches a model node by its exact normalized label or alias first. Failing that, it matches when its label
 * contains one model name as whole words ("Navegador (usuário)" contains "Navegador"), only if exactly one
 * still-unmatched model node is hit. Arrow labels are not graded: an arrow is correct when its ends match and a
 * model edge points the same way. Each model item matches once; further arrows that way are neutral.
 */
export function grade(payload: ConceptMapPayload, map: ConceptMap): Grading {
  const modelOf = new Map<string, string>();
  const usedNodes = new Set<string>();
  const free = () => payload.nodes.filter(model => !usedNodes.has(model.id));
  const take = (node: MapNode, model: ModelNode | undefined) => { if (model) { usedNodes.add(model.id); modelOf.set(node.id, model.id); } };
  for (const node of map.nodes) {
    const label = normalize(node.label);
    if (label) take(node, free().find(model => names(model).includes(label)));
  }
  for (const node of map.nodes) {
    const label = normalize(node.label);
    if (!label || modelOf.has(node.id)) continue;
    const hits = free().filter(model => names(model).some(name => containsWords(label, name)));
    if (hits.length === 1) take(node, hits[0]);
  }
  const nodes = map.nodes.map((node): NodeResult => {
    const model = modelOf.get(node.id);
    return model ? { id: node.id, label: node.label, status: "correct", matches: model } : { id: node.id, label: node.label, status: "wrong" };
  });
  const usedEdges = new Set<number>();
  const edges = map.edges.map((edge): EdgeResult => {
    const from = modelOf.get(edge.from), to = modelOf.get(edge.to);
    const same = (candidate: { from: string; to: string }) => from !== undefined && candidate.from === from && candidate.to === to;
    const index = payload.edges.findIndex((candidate, i) => !usedEdges.has(i) && same(candidate));
    if (index >= 0) usedEdges.add(index);
    const status = index >= 0 ? "correct" : payload.edges.some(same) ? "neutral" : "wrong";
    return { from: edge.from, to: edge.to, label: edge.label, status };
  });
  return {
    concepts: { matched: usedNodes.size, total: payload.nodes.length },
    links: { matched: usedEdges.size, total: payload.edges.length },
    nodes,
    edges,
    missingNodes: payload.nodes.filter(node => !usedNodes.has(node.id)).map(({ id, label }) => ({ id, label })),
    missingEdges: payload.edges.filter((_, i) => !usedEdges.has(i)).map(({ from, to, label }) => ({ from, to, label })),
  };
}

/** Every model item found and nothing marked wrong; neutral arrows do not count against it. */
export const isComplete = (grading: Grading) => grading.concepts.matched === grading.concepts.total && grading.links.matched === grading.links.total &&
  ![...grading.nodes, ...grading.edges].some(item => item.status === "wrong");

/** Saved grading is frozen JSON; refuse anything that does not have this shape. */
export function readGrading(value: unknown): Grading | null {
  if (value === null || typeof value !== "object") return null;
  const grading = value as Partial<Grading>;
  const count = (c: unknown) => !!c && typeof c === "object" && typeof (c as { matched?: unknown }).matched === "number" && typeof (c as { total?: unknown }).total === "number";
  if (!count(grading.concepts) || !count(grading.links) || ![grading.nodes, grading.edges, grading.missingNodes, grading.missingEdges].every(Array.isArray)) return null;
  return grading as Grading;
}
