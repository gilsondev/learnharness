import type { PluginFrontendContext, PluginQuestionRenderer } from "learnharness-plugin-api";
import { QUESTION_TYPE_ID, readMap, type ConceptMapPayload } from "./contract.ts";
import { mountAnswered } from "./answered.ts";
import { mountAnswerEditor } from "./editor.ts";
import { bounds } from "./layout.ts";
import { exportPng } from "./render.ts";

export function activate(ctx: PluginFrontendContext): () => void {
  const unregisterRenderer = ctx.registerQuestionRenderer({
    id: QUESTION_TYPE_ID,
    supportedContractVersions: [1],
    mountAnswerEditor: (container, props) => mountAnswerEditor(ctx, container, props),
    mountAnswered: (container, props) => mountAnswered(ctx, container, props),
  } satisfies PluginQuestionRenderer<ConceptMapPayload>);
  // The teacher gets a picture of the map next to its JSON, for this question type only.
  const unregisterInterceptor = ctx.registerSubmissionInterceptor({
    id: "concept-map-image",
    async intercept(input, context) {
      if (input.type !== "plugin-question-answer" || context.type !== "plugin-question-answer" ||
        context.question.pluginId !== ctx.manifest.id || context.question.typeId !== QUESTION_TYPE_ID) return;
      const map = readMap(input.answer);
      const image = await exportPng(map, bounds(map), context.signal);
      return { ...input, answerImages: [...input.answerImages, image] };
    },
  });
  return () => { try { unregisterInterceptor(); } finally { unregisterRenderer(); } };
}
