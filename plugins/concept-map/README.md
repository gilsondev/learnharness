# Concept map

A Core LearnHarness plugin for teaching checks where the learner draws a concept map:
boxes for concepts and labelled arrows for the relations between them. The tutor supplies
a model map with the question; the answer is graded against it deterministically, inside
the answer request, with no model call. Requires the public question, surface and
learner-submission interception APIs. A version number alone does not establish
capabilities; use host documentation/types matching the target app.

## Core plugin and source reference

Enable Concept map in **Settings → Core plugins**. The app supplies and updates its code.
`concept-map` is a reserved Core ID even when disabled or missing. A Community fork needs
its own manifest/folder ID and its own native tool name: do not register
`concept_map_question` alongside the original.

## Question contract

The teacher-only tool `concept_map_question` poses a teach **check** (a predict-type pose
is refused). The prompt is the native `question` Markdown. The payload is the model map:

```json
{
  "nodes": [{ "id": "ghat", "label": "Estimate ĝ", "aliases": ["minibatch gradient"] },
            { "id": "g", "label": "Gradient g" }],
  "edges": [{ "from": "ghat", "to": "g", "label": "estimates" }]
}
```

Only nodes take `aliases`; an edge `label` is shown on a missing arrow and never graded.
Payloads stored with edge `aliases` still render and grade: the host checks a stored question
against the schema saved with it, and grading ignores the field.

`validateQuestion` refuses duplicate node ids, two nodes that accept the same text (label or
alias, after normalization), labels or aliases that are empty once markup is removed, edges
whose ends are not node ids, edges from a node to itself, and two edges in the same direction
between the same nodes.
Registered teacher instructions explain when a map fits, how to keep it small, to keep box
labels to one or two words with aliases for box names only, that arrows are graded by ends
and direction, and to discuss the learner's arrow labels from the answer JSON.

The answer is the drawn map: `nodes` (`id`, `shape` `rectangle`/`ellipse`, top-left `x`/`y`,
`w`/`h`, `label`), `edges` (`from`/`to` node ids, `label`) and `annotations` (pen strokes,
plain or arrowed lines, loose text). Annotations are drawn and exported, never graded.
Submit is enabled once at least one box has a label; an empty canvas publishes `empty`.

## Grading

`gradeAnswer` returns a frozen JSON result with counts, a status per learner box and arrow,
and the model boxes/arrows the learner did not draw:

- Labels are compared after removing case, extra whitespace, simple TeX/Markdown markup
  (`$…$`, `\mathbf`, `**`, `` ` ``, `_`, `^`) and accents on a, e, i, o, u, c and n
  (`Variância` = `Variancia`). Other marks count: `ĝ` is not `g`, and `\hat{g}` equals `ĝ`.
- A box matches a model box whose label or alias equals its label. Boxes left over then match
  when their label contains a model label or alias as whole words (`Navegador (usuário)`
  contains `Navegador`; `BD` is not inside `BDados`), but only when exactly one still
  unmatched model box is hit. Nothing else is fuzzy.
- Each model box matches at most one learner box, in drawing order. Extra boxes are wrong.
- An arrow is correct when both ends match the model arrow's ends in the same direction. Its
  label is not graded: the teacher reads it in the answer JSON. Each model arrow matches
  once, by the first learner arrow that way. Further arrows that way between the same boxes
  are `neutral`: no mark, not wrong, and they do not hold back the green badge. Other arrows,
  reversed ones included, are wrong.
- Unmatched model boxes and arrows are reported as missing.

The teacher receives the answer JSON, this result and a PNG of the map. The PNG is added by
this plugin's own submission interceptor, which acts only on `concept-map` answers.

## Canvas and answered view

**Open canvas** covers the session body. The toolbar is Pen, Eraser, Hand | Line,
Rectangle, Ellipse, Arrow, Text | Undo, Clear, with **Done** on the right and the host's
X beside it. The question stays visible at the bottom.

- Rectangle and Ellipse drag (or click) a box. Arrow from one box to another makes a link.
  An arrow end inside a box, or within 16px of its outline, connects to it; with several
  boxes in reach, the nearest wins. An arrow with a loose end, or with both ends on the same
  box, is a note. Line and Pen are notes.
- Any number of arrows may join the same two boxes, either way round. They fan out as curves
  48px apart at the middle, each with its label on the outside of its own curve. A lone arrow
  whose straight line would cross another box bends around it.
- Text inside a box sets its label and on a note edits it. Otherwise the arrow within 40px of
  the pointer, measured to any point of its path or to its label, is highlighted, and
  clicking sets its label. Elsewhere Text adds a note. Enter or clicking away keeps the text;
  Escape discards it.
- Eraser removes whole items; erasing a box removes its arrows. Hand pans, moves a box, or
  drags text: a note dropped within 40px of an unlabelled arrow (highlighted during the drag)
  becomes its label, and a label dragged away from every arrow becomes a note again.
- Every edit is published as the draft at once, so Done and the host X both keep the work.
  Undo covers edits made since the canvas opened.

The answered view shows the learner's map with green ✓ and red ✗ marks (neutral arrows carry
none), missing boxes in
amber dashes beside the box they link to, and missing arrows dashed with the model label.
Learner arrow labels appear as written; an arrow's mark reflects its ends and direction, and
an unlabelled arrow shows the mark alone. A badge in the
question heading reads `N of M concepts · A of B links` (the links part is left out when the
model has no arrows). It is green only when every concept and link is found and nothing is
marked ✗; otherwise it is amber. **Model map** reveals the tutor's map in top-down layers.

## Development

In a source checkout, `npm run sdk` generates the type-only `.sdk/`; in the authoring kit,
copy kit-root `types/` into `.sdk/` first. Then:

```sh
npm run typecheck
npm test               # grading, contract and layout rules
npm run build
npm run test:browser   # built plugin in a disposable Chrome fixture
```

The browser test needs local Chrome/Chromium (`CHROME_PATH` or a default path). It mocks
the host and covers drawing, labelling, readiness, Done/X, the answered view, the model map,
the PNG interceptor, both themes and cleanup. It does not exercise real host submission,
Markdown rendering or Electron windows. The root `npm test` also runs the grading tests.

## Source reading route

- [`src/contract.ts`](src/contract.ts): schemas, refinement, readiness and teacher instructions.
- [`src/grading.ts`](src/grading.ts) and [`src/backend.ts`](src/backend.ts): label
  normalization and the deterministic grader.
- [`src/main.ts`](src/main.ts) → [`src/editor.ts`](src/editor.ts) and [`src/canvas.ts`](src/canvas.ts):
  renderer registration, the card preview and the drawing surface.
- [`src/answered.ts`](src/answered.ts), [`src/layout.ts`](src/layout.ts) and
  [`src/render.ts`](src/render.ts): graded view, missing-box placement, layered model
  map, SVG drawing and PNG export.

## License

AGPL-3.0-only.
