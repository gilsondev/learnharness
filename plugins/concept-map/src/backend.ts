import type { JsonValue, PluginBackendContext } from "learnharness-plugin-api";
import { definition, instructions, readMap, type ConceptMapPayload } from "./contract.ts";
import { grade } from "./grading.ts";

export function activate(ctx: PluginBackendContext): () => void {
  const unregisterQuestion = ctx.registerQuestionType({
    ...definition,
    gradeAnswer: context => grade(context.input.payload as ConceptMapPayload, readMap(context.answer)) as unknown as JsonValue,
  });
  const unregisterInstructions = ctx.registerInstructions({ agents: ["teacher"], text: instructions });
  return () => { try { unregisterInstructions(); } finally { unregisterQuestion(); } };
}
