import type { PluginButtonProps, PluginFrontendContext, PluginQuestionEditorHandle, PluginQuestionEditorProps } from "learnharness-plugin-api";
import { answerState, readMap, type ConceptMap, type ConceptMapPayload } from "./contract.ts";
import { openCanvas } from "./canvas.ts";
import { PEN } from "./icons.ts";
import { bounds } from "./layout.ts";
import { createSvg, drawScene, fitViewBox, LIVE_PALETTE } from "./render.ts";

const fromAnswer = (answer: PluginQuestionEditorProps["answer"]): ConceptMap => answer.status === "empty" ? readMap(null) : readMap(answer.value);

/** The card shows Open canvas, or a preview of the drawn map with Edit map. */
export function mountAnswerEditor(ctx: PluginFrontendContext, container: HTMLElement, props: PluginQuestionEditorProps<ConceptMapPayload>): PluginQuestionEditorHandle {
  const document = container.ownerDocument;
  let map = fromAnswer(props.answer), active = props.active, disposed = false;
  let closeCanvas: (() => void) | undefined;
  const root = document.createElement("div");
  root.className = "lh-cmap-frame";
  const { svg, world } = createSvg(document, LIVE_PALETTE);
  svg.setAttribute("role", "img");
  const empty = document.createElement("div");
  empty.className = "lh-cmap-empty";
  const openSlot = document.createElement("span"), hint = document.createElement("span");
  hint.textContent = "Boxes, arrows and labels. Every arrow needs a label.";
  empty.append(openSlot, hint);
  const editSlot = document.createElement("span");
  editSlot.className = "lh-cmap-corner";
  root.append(svg, empty, editSlot);
  container.append(root);

  const open = () => {
    if (disposed || !active || closeCanvas) return;
    closeCanvas = openCanvas(ctx, {
      map, question: props.input.question, signal: props.signal,
      onChange(next) {
        if (disposed || props.signal.aborted) return;
        map = next;
        render();
        props.onChange(answerState(map));
      },
      // The button that opened the canvas may be hidden now, so focus whichever one is showing.
      onClosed() { closeCanvas = undefined; if (!disposed) focusButton(); },
    });
  };
  const buttonProps = (label: string, variant: PluginButtonProps["variant"]): PluginButtonProps => ({ label, icon: PEN, variant, size: "sm", onClick: open, disabled: !active });
  const openButton = ctx.ui.mountButton(openSlot, buttonProps("Open canvas", "default"), { signal: props.signal });
  const editButton = ctx.ui.mountButton(editSlot, buttonProps("Edit map", "outline"), { signal: props.signal });

  function focusButton(): void {
    if (active) root.querySelector<HTMLButtonElement>(root.hasAttribute("data-empty") ? ".lh-cmap-empty button" : ".lh-cmap-corner button")?.focus();
  }
  function render(): void {
    const blank = !map.nodes.length && !map.edges.length && !map.annotations.length;
    root.toggleAttribute("data-empty", blank);
    empty.hidden = !blank; svg.toggleAttribute("hidden", blank); editSlot.hidden = blank;
    drawScene(world, map);
    fitViewBox(svg, bounds(map), 860, 340);
    svg.setAttribute("aria-label", `Your concept map: ${map.nodes.map(node => node.label || "unlabelled box").join(", ")}; ${map.edges.length} arrows.`);
  }
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    props.signal.removeEventListener("abort", dispose);
    closeCanvas?.();
    openButton.dispose(); editButton.dispose();
    root.remove();
  };
  if (props.signal.aborted) dispose();
  else { props.signal.addEventListener("abort", dispose, { once: true }); render(); }
  return {
    update(next) {
      if (disposed) return;
      if (next.active !== active) {
        active = next.active;
        openButton.update({ disabled: !active }); editButton.update({ disabled: !active });
      }
      const incoming = fromAnswer(next.answer);
      if (JSON.stringify(incoming) !== JSON.stringify(map)) { map = incoming; render(); }
    },
    focus() { if (!disposed) focusButton(); },
    dispose,
  };
}
