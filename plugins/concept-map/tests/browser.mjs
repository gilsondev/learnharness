import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import puppeteer from "puppeteer-core";
import { grade } from "../src/grading.ts";
import { browserAnswer, browserModel, queueAnswer, queueModel, realAnswer, realModel } from "./fixtures.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const built = path.join(root, "dist");
const chrome = process.env.CHROME_PATH ?? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(file => fs.existsSync(file));
if (!chrome) throw new Error("Set CHROME_PATH to a local Chrome/Chromium executable.");
const evidence = fs.mkdtempSync(path.join(os.tmpdir(), "lh-concept-map-browser-"));
const model = {
  nodes: [
    { id: "g", label: "Full gradient g" }, { id: "ghat", label: "Minibatch estimate ĝ" }, { id: "B", label: "Batch size B" },
    { id: "var", label: "Variance of ĝ" }, { id: "unb", label: "Unbiased: E[ĝ] = g" },
  ],
  edges: [
    { from: "ghat", to: "g", label: "estimates" }, { from: "ghat", to: "var", label: "has" },
    { from: "B", to: "var", label: "shrinks" }, { from: "ghat", to: "unb", label: "is" },
  ],
};
const question = "Map how the minibatch estimate relates to the full gradient. Label every arrow, and show what batch size changes.";

// App tokens (dark default, Catppuccin Latte for light) and a host that mounts widgets like the app:
// container > div > button, a page-body surface with its own floating X, badge and Markdown stubs.
const html = `<!doctype html><html class="dark"><head><meta charset="utf-8"><link rel="icon" href="data:,"><link rel="stylesheet" href="/styles.css"><style>
:root{--background:#141414;--foreground:#e6e6e6;--card:#1c1c1c;--muted-foreground:#8d8d8d;--accent:#2a2a2a;--border:#434343;--ring:#8d8d8d;
--lh-line-strong:#e6e6e6;--lh-error:#ef4444;--lh-success:#22c55e;--lh-warning:#f59e0b;--font-prose:system-ui,sans-serif;--font-ui:ui-monospace,monospace}
.light{--background:#eff1f5;--foreground:#4c4f69;--card:#e6e9ef;--muted-foreground:#6c6f85;--accent:#dcdfe7;--border:#ccd0da;--lh-line-strong:#4c4f69;--lh-error:#d20f39;--lh-success:#40a02b;--lh-warning:#df8e1d}
body{margin:0;background:var(--background);color:var(--foreground);font-family:var(--font-prose)}
#page{position:relative;width:1300px;height:860px;display:flow-root}
#card{width:896px;margin:24px auto;border:1px solid var(--border);border-radius:14px;padding:18px 22px;background:var(--card)}
.heading{display:flex;gap:10px;align-items:center;font:500 11px var(--font-ui);letter-spacing:.06em;text-transform:uppercase;color:var(--muted-foreground);margin-bottom:6px}
.fixture-surface{position:absolute;inset:0;z-index:5;background:var(--background)}
.fixture-x{position:absolute;top:8px;right:8px;z-index:9;width:28px;height:28px;min-width:28px}
button{height:32px;min-width:32px;border:1px solid var(--border);border-radius:8px;background:var(--background);color:var(--foreground);display:inline-flex;align-items:center;gap:8px;font:500 12px var(--font-ui)}
button[data-variant=default]{background:var(--foreground);color:var(--background)}
button svg{width:16px;height:16px}
</style></head><body><div id="page"><div id="card"><div class="heading"><span id="label">Check · Concept map</span><span id="header"></span></div><div id="body"></div></div></div><script type="module">
import {activate} from '/main.js';
const host = window.host = {publications:[],surfaces:0,widgets:0,renderer:null,interceptor:null};
const scoped = (signal, node, onDispose) => { let done = false; host.widgets++;
  const dispose = () => { if (done) return; done = true; host.widgets--; signal.removeEventListener('abort', dispose); node.remove(); onDispose?.(); };
  if (signal.aborted) dispose(); else signal.addEventListener('abort', dispose, {once:true}); return dispose; };
const ui = {
  mountButton(container, props, {signal}) {
    const widget = document.createElement('div'), button = document.createElement('button');
    widget.append(button); container.append(widget);
    const render = () => { button.innerHTML = (props.icon ?? '') + (props.iconOnly ? '' : '<span>' + props.label + '</span>');
      button.setAttribute('aria-label', props.label); button.title = props.title ?? ''; button.disabled = !!props.disabled; button.dataset.variant = props.variant ?? 'default'; };
    button.onclick = () => props.onClick(); render();
    return { update(next) { props = {...props, ...next}; render(); }, dispose: scoped(signal, widget) };
  },
  mountBadge(container, props, {signal}) {
    const node = document.createElement('span'); node.className = 'fixture-badge';
    const render = () => { node.textContent = props.text; node.dataset.color = props.color ?? ''; node.style.color = props.color ?? ''; };
    render(); container.append(node);
    return { update(next) { props = {...props, ...next}; render(); }, dispose: scoped(signal, node) };
  },
  mountMarkdown(container, props, {signal}) {
    const node = document.createElement('div'); node.textContent = props.text; container.append(node);
    return { update(next) { node.textContent = next.text; }, dispose: scoped(signal, node) };
  },
  openSurface(props, {signal}) {
    const frame = document.createElement('div'); frame.className = 'fixture-surface'; frame.setAttribute('aria-label', props.title);
    const x = document.createElement('button'); x.className = 'fixture-x'; x.setAttribute('aria-label', 'Close'); x.textContent = '×';
    const content = document.createElement('div'); content.style.cssText = 'position:absolute;inset:0';
    frame.append(content, x); document.querySelector('#page').append(frame); host.surfaces++;
    const controller = new AbortController(); let cleanup;
    const dispose = scoped(signal, frame, () => { controller.abort(); cleanup?.(); host.surfaces--; });
    x.onclick = () => { props.onClose?.(); dispose(); };
    cleanup = props.content(content, controller.signal);
    return { update(next) { props = {...props, ...next}; }, dispose };
  },
};
activate({ manifest: {id: 'concept-map'}, ui,
  registerQuestionRenderer(value) { host.renderer = value; return () => { host.renderer = null; }; },
  registerSubmissionInterceptor(value) { host.interceptor = value; return () => { host.interceptor = null; }; } });
host.mountEditor = (answer = {status:'empty'}) => {
  host.controller?.abort(); host.controller = new AbortController(); host.answer = answer;
  host.editor = host.renderer.mountAnswerEditor(document.querySelector('#body'), { input: {type:'check', nodeId:'n', question: ${JSON.stringify(question)}, payload: ${JSON.stringify(model)}},
    chatId:'c', questionId:'q', contractVersion:1, variant:'teach', signal: host.controller.signal, active: true, answer,
    onChange(state) { host.answer = state; host.publications.push(state); } });
};
host.mountAnswered = (answer, grading, header = true, payload = ${JSON.stringify(model)}) => {
  host.controller?.abort(); host.controller = new AbortController();
  host.renderer.mountAnswered(document.querySelector('#body'), { input: {type:'check', nodeId:'n', question: ${JSON.stringify(question)}, payload},
    chatId:'c', questionId:'q', contractVersion:1, variant:'teach', signal: host.controller.signal, answer, grading, ...(header ? {headerContainer: document.querySelector('#header')} : {}) });
};
host.intercept = async (pluginId, typeId) => {
  const input = Object.freeze({type:'plugin-question-answer', answer: host.answer.value, answerImages: [], thinking:{text:'',images:[]}, readingThinking:{text:'',images:[]}});
  const result = await host.interceptor.intercept(input, {type:'plugin-question-answer', question:{pluginId, typeId}, signal: new AbortController().signal});
  if (!result) return null;
  const image = new Image(); image.src = 'data:image/png;base64,' + result.answerImages[0].data; await image.decode();
  return { count: result.answerImages.length, mimeType: result.answerImages[0].mimeType, width: image.naturalWidth, height: image.naturalHeight, same: result.answer === input.answer };
};
window.ready = true;
</script></body></html>`;

const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  if (pathname === "/") { res.setHeader("content-type", "text/html"); res.end(html); return; }
  const file = path.resolve(built, "." + pathname);
  if (!file.startsWith(built + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end(); return; }
  res.setHeader("content-type", file.endsWith(".css") ? "text/css" : "text/javascript");
  res.end(fs.readFileSync(file));
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await puppeteer.launch({ executablePath: chrome, headless: true, userDataDir: path.join(evidence, "profile"), args: ["--no-sandbox"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1300, height: 860, deviceScaleFactor: 2 });
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.waitForFunction(() => window.ready);
  const shot = name => page.screenshot({ path: path.join(evidence, `${name}.png`) });
  const answer = () => page.evaluate(() => window.host.answer);
  const click = selector => page.$eval(selector, node => node.click());
  const tool = label => click(`.lh-cmap-tools button[aria-label="${label}"]`);
  const drag = async (from, to, steps = 8) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps }); await page.mouse.up(); };
  const type = async (at, text) => {
    await page.mouse.click(...at);
    await page.waitForSelector(".lh-cmap-input");
    await page.keyboard.type(text);
    await page.keyboard.press("Enter");
  };

  // 1. Empty card: dashed frame with Open canvas and the hint.
  await page.evaluate(() => window.host.mountEditor());
  assert.equal(await page.$eval(".lh-cmap-frame", node => getComputedStyle(node).borderTopStyle), "dashed");
  assert.match(await page.$eval(".lh-cmap-empty", node => node.textContent), /Boxes, arrows and labels\. Every arrow needs a label\./);
  await shot("1-question");

  // 2. Canvas: toolbar order, separators, Done, prompt at the bottom.
  await click('.lh-cmap-empty button');
  await page.waitForSelector(".lh-cmap-board");
  assert.deepEqual(await page.$$eval(".lh-cmap-tools > span", nodes => nodes.map(node => node.classList.contains("lh-cmap-sep") ? "|" : node.querySelector("button").getAttribute("aria-label"))),
    ["Pen", "Eraser", "Hand", "|", "Line", "Rectangle", "Ellipse", "Arrow", "Text", "|", "Undo", "Clear"]);
  assert.equal(await page.$eval(".lh-cmap-actions button", node => node.getAttribute("aria-label")), "Done");
  const middle = selector => page.$eval(selector, node => { const box = node.getBoundingClientRect(); return box.top + box.height / 2; });
  assert.equal(await middle(".lh-cmap-actions button"), await middle(".fixture-x"), "Done lines up with the host X");
  assert.match(await page.$eval(".lh-cmap-tools", node => node.getAttribute("aria-label")), /Rectangle selected/);
  assert.equal(await page.$eval('.lh-cmap-tools button[aria-label="Undo"]', node => node.disabled), true);
  assert.match(await page.$eval(".lh-cmap-reference", node => node.textContent), /Check · Concept map.*Map how the minibatch/);
  const bottom = await page.$eval(".lh-cmap-reference", node => node.getBoundingClientRect().bottom);
  assert.ok(Math.abs(bottom - (860 - 24)) < 2, `prompt sits 24px above the bottom (${bottom})`);

  // Boxes: rectangle/ellipse by drag; a click gives a default-size box.
  await drag([550, 140], [750, 186]);
  await tool("Ellipse");
  await drag([200, 230], [430, 292]);
  await drag([840, 222], [1010, 278]);
  await tool("Rectangle");
  await drag([500, 370], [690, 416]);
  await page.mouse.click(925, 393);
  assert.equal((await answer()).status, "unready", "boxes without labels cannot be submitted");
  await tool("Text");
  for (const [at, label] of [[[650, 163], "Full gradient g"], [[315, 261], "Minibatch estimate ĝ"], [[925, 250], "Batch size B"], [[595, 393], "Variance of ĝ"], [[925, 393], "Bias of ĝ > 0"]]) await type(at, label);
  let state = await answer();
  assert.equal(state.status, "ready");
  assert.deepEqual(state.value.nodes.map(node => [node.shape, node.label]), [["rectangle", "Full gradient g"], ["ellipse", "Minibatch estimate ĝ"], ["ellipse", "Batch size B"], ["rectangle", "Variance of ĝ"], ["rectangle", "Bias of ĝ > 0"]]);
  assert.deepEqual(state.value.nodes[4], { id: "n5", shape: "rectangle", x: 835, y: 369, w: 180, h: 48, label: "Bias of ĝ > 0" });

  // Arrows between boxes are links; an arrow with a loose end is a note.
  await tool("Arrow");
  await drag([360, 250], [600, 165]);
  await drag([340, 280], [560, 390]);
  await drag([880, 260], [640, 390]);
  await drag([925, 270], [925, 385]);
  await drag([1100, 600], [1180, 650]);
  state = await answer();
  assert.deepEqual(state.value.edges.map(edge => [edge.from, edge.to, edge.label]), [["n2", "n1", ""], ["n2", "n4", ""], ["n3", "n4", ""], ["n3", "n5", ""]]);
  assert.deepEqual(state.value.annotations, [{ type: "line", from: [1100, 600], to: [1180, 650], arrow: true }]);
  // An end within 16px of a box's outline snaps to it: this arrow starts 4px below the "Full gradient g" box.
  await drag([650, 190], [595, 393]);
  assert.deepEqual((await answer()).value.edges.at(-1), { from: "n1", to: "n4", label: "" });
  await tool("Undo");
  await tool("Arrow");
  const midpoints = await page.$$eval(".lh-cmap-viewport svg path.lh-cmap-ink", paths => paths.slice(0, 4).map(path => {
    const length = path.getTotalLength(), at = path.getPointAtLength(length * 0.32);
    const box = path.ownerSVGElement.getBoundingClientRect(); return [at.x + box.left, at.y + box.top];
  }));
  await tool("Text");
  for (const [i, label] of ["estimates", "has", "shrinks"].entries()) await type(midpoints[i], label);
  await page.mouse.click(...midpoints[3]);
  await page.keyboard.type("reduc");
  assert.deepEqual(await page.$eval(".lh-cmap-input", node => [node.spellcheck, node.getAttribute("autocomplete"), node.getAttribute("autocorrect"), node.getAttribute("autocapitalize")]),
    [false, "off", "off", "off"]);
  const input = await page.$eval(".lh-cmap-input", node => ({ border: getComputedStyle(node).borderTopStyle, color: getComputedStyle(node).borderTopColor }));
  assert.deepEqual(input, { border: "dashed", color: "rgb(245, 158, 11)" });
  await shot("2-canvas-typing");
  // Enter that confirms an IME composition must not commit the label.
  await page.$eval(".lh-cmap-input", node => node.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true, cancelable: true })));
  assert.ok(await page.$(".lh-cmap-input"), "composition Enter keeps the input open");
  await page.keyboard.type("es");
  await page.keyboard.press("Enter");
  state = await answer();
  assert.deepEqual(state.value.edges.map(edge => edge.label), ["estimates", "has", "shrinks", "reduces"]);
  assert.deepEqual(await page.$eval(".lh-cmap-viewport svg", node => [...node.querySelectorAll("text")].map(text => text.textContent)).then(texts => texts.includes("reduces")), true);

  // Escape discards typing; a loose text is a note; text inside a box edits that box.
  await page.mouse.click(1100, 200);
  await page.keyboard.type("note");
  await page.keyboard.press("Escape");
  assert.equal((await answer()).value.annotations.length, 1);
  await type([1100, 200], "my note");
  assert.deepEqual((await answer()).value.annotations.at(-1), { type: "text", x: 1100, y: 200, text: "my note" });

  // Pen notes, whole-item Eraser, Undo.
  await tool("Pen");
  await drag([150, 520], [300, 560], 12);
  assert.equal((await answer()).value.annotations.at(-1).type, "stroke");
  await tool("Eraser");
  await drag([220, 500], [230, 600]);
  assert.equal((await answer()).value.annotations.some(note => note.type === "stroke"), false);
  await drag([1095, 590], [1190, 660]);
  await drag([1100, 195], [1130, 205]);
  assert.deepEqual((await answer()).value.annotations, []);
  await tool("Undo"); await tool("Undo"); await tool("Undo");
  assert.equal((await answer()).value.annotations.filter(note => note.type === "stroke").length, 1);
  await tool("Undo");
  assert.deepEqual((await answer()).value.annotations.map(note => note.type), ["line", "text"]);
  // Erasing a box takes its arrows; Undo brings both back.
  await drag([905, 393], [945, 393]);
  assert.equal((await answer()).value.nodes.length, 4);
  assert.equal((await answer()).value.edges.length, 3);
  await tool("Undo");
  assert.equal((await answer()).value.edges.length, 4);

  // Hand moves a box (arrows follow) or pans the view without editing.
  await tool("Hand");
  const before = (await answer()).value;
  await drag([1150, 760], [1100, 740]);
  assert.deepEqual((await answer()).value, before, "panning is not an edit");
  await drag([1100 - 50 + 50, 300], [1100 - 50 + 50, 300]);
  await drag([600, 143], [610, 133]);
  const moved = (await answer()).value.nodes[0];
  assert.deepEqual([moved.x, moved.y], [before.nodes[0].x + 10, before.nodes[0].y - 10]);
  await shot("2-canvas");

  // Done closes and keeps the draft; the card shows a preview with Edit map.
  await click(".lh-cmap-actions button");
  assert.equal(await page.evaluate(() => window.host.surfaces), 0);
  assert.equal(await page.$eval(".lh-cmap-frame", node => node.hasAttribute("data-empty")), false);
  assert.ok(await page.$eval(".lh-cmap-corner button", node => node.textContent.includes("Edit map")));
  assert.equal(await page.evaluate(() => document.activeElement?.textContent), "Edit map", "focus returns to the visible button");
  assert.equal(await page.$eval(".lh-cmap-corner", node => getComputedStyle(node).backgroundColor), "rgb(20, 20, 20)", "Edit map sits on an opaque backing");
  assert.equal(await page.$$eval(".lh-cmap-frame svg rect, .lh-cmap-frame svg ellipse", nodes => nodes.length), 5);
  await shot("3-ready");

  // The host X also closes and keeps later edits.
  await click(".lh-cmap-corner button");
  await page.waitForSelector(".lh-cmap-board");
  await tool("Text");
  await type([1100, 120], "kept");
  await click(".fixture-x");
  assert.equal(await page.evaluate(() => window.host.surfaces), 0);
  assert.equal((await answer()).value.annotations.at(-1).text, "kept");

  // The interceptor adds a PNG only to this plugin's question type.
  const png = await page.evaluate(() => window.host.intercept("concept-map", "concept-map"));
  assert.equal(png.count, 1); assert.equal(png.mimeType, "image/png"); assert.equal(png.same, true);
  assert.ok(png.width > 800 && png.height > 400, `${png.width}x${png.height}`);
  assert.equal(await page.evaluate(() => window.host.intercept("drawing-pad", "concept-map")), null);
  assert.equal(await page.evaluate(() => window.host.intercept("concept-map", "code")), null);

  // A remount from a saved draft shows the same map without publishing.
  const saved = await answer();
  const published = await page.evaluate(() => window.host.publications.length);
  await page.evaluate(value => window.host.mountEditor(value), saved);
  assert.equal(await page.evaluate(() => window.host.publications.length), published);
  assert.equal(await page.$$eval(".lh-cmap-frame svg rect, .lh-cmap-frame svg ellipse", nodes => nodes.length), 5);

  // Answered view: marks, missing items, badge, model map.
  const learnerMap = (await answer()).value;
  const result = grade(model, learnerMap);
  await page.evaluate((map, grading) => window.host.mountAnswered(map, { result: grading }), learnerMap, result);
  const badge = await page.$eval("#header .fixture-badge", node => ({ text: node.textContent, color: node.dataset.color }));
  assert.deepEqual(badge, { text: "4 of 5 concepts · 3 of 4 links", color: "var(--lh-warning, #f59e0b)" });
  const statuses = await page.$$eval(".lh-cmap-frame svg rect, .lh-cmap-frame svg ellipse", nodes => nodes.map(node => node.getAttribute("data-status")));
  assert.deepEqual(statuses, ["correct", "correct", "correct", "correct", "wrong", "missing"]);
  const marks = await page.$$eval(".lh-cmap-frame svg text", nodes => nodes.map(node => node.textContent));
  for (const text of ["Full gradient g", "✓", "Bias of ĝ > 0", "✗", "Unbiased: E[ĝ] = g", "missing", "estimates ✓", "reduces ✗", "is"]) assert.ok(marks.includes(text), `${text} in ${marks}`);
  // As in the mockup, the label stays centred and its mark sits 12px past the label's estimated end.
  const markGap = await page.$$eval(".lh-cmap-frame svg text", nodes => {
    const label = nodes.find(node => node.textContent === "Full gradient g"), mark = label.nextElementSibling;
    return [mark.textContent, Number(mark.getAttribute("x")) - Number(label.getAttribute("x"))];
  });
  assert.equal(markGap[0], "✓");
  assert.ok(Math.abs(markGap[1] - ("Full gradient g".length * 15 * 0.25 + 12)) < 0.2, String(markGap[1]));
  const missingStroke = await page.$eval('.lh-cmap-frame svg rect[data-status="missing"]', node => ({ dash: getComputedStyle(node).strokeDasharray, color: getComputedStyle(node).stroke }));
  assert.deepEqual(missingStroke, { dash: "7px, 7px", color: "rgb(245, 158, 11)" });
  assert.equal(await page.$eval('.lh-cmap-frame svg rect[data-status="correct"]', node => getComputedStyle(node).stroke), "rgb(34, 197, 94)");
  assert.equal(await page.$$eval('.lh-cmap-frame svg path[data-status="missing"]', nodes => nodes.length), 2, "dashed shaft and solid head");
  await click(".lh-cmap-disclosure button");
  assert.equal(await page.$eval(".lh-cmap-disclosure button", node => [node.textContent, node.getAttribute("aria-expanded")].join()), "Hide model map,true");
  assert.equal(await page.$$eval(".lh-cmap-model svg rect", nodes => nodes.length), 5);
  await shot("4-feedback-model-map");
  await click(".lh-cmap-disclosure button");
  assert.equal(await page.$(".lh-cmap-model"), null);
  await shot("4-feedback");
  await page.evaluate(() => document.documentElement.classList.replace("dark", "light"));
  assert.equal(await page.$eval('.lh-cmap-frame svg rect[data-status="correct"]', node => getComputedStyle(node).stroke), "rgb(64, 160, 43)");
  await shot("4-feedback-light");
  await page.evaluate(() => document.documentElement.classList.replace("light", "dark"));

  // A complete map turns the badge green; a grading error shows a neutral badge without marks.
  const perfect = grade(model, { ...learnerMap, nodes: learnerMap.nodes.map(node => node.label.startsWith("Bias") ? { ...node, label: "Unbiased: E[ĝ] = g" } : node),
    edges: [...learnerMap.edges.slice(0, 3), { from: "n2", to: "n5", label: "is" }] });
  await page.evaluate((map, grading) => window.host.mountAnswered(map, { result: grading }), learnerMap, perfect);
  assert.deepEqual(await page.$eval("#header .fixture-badge", node => [node.textContent, node.dataset.color]), ["5 of 5 concepts · 4 of 4 links", "var(--lh-success, #22c55e)"]);
  // Everything found plus a wrong extra stays amber; a model without arrows leaves out the links count.
  const extra = { ...learnerMap, nodes: [...learnerMap.nodes.map(node => node.label.startsWith("Bias") ? { ...node, label: "Unbiased: E[ĝ] = g" } : node), { id: "x", shape: "rectangle", x: 0, y: 600, w: 120, h: 46, label: "Momentum" }],
    edges: [...learnerMap.edges.slice(0, 3), { from: "n2", to: "n5", label: "is" }] };
  await page.evaluate((map, grading) => window.host.mountAnswered(map, { result: grading }), extra, grade(model, extra));
  assert.deepEqual(await page.$eval("#header .fixture-badge", node => [node.textContent, node.dataset.color]), ["5 of 5 concepts · 4 of 4 links", "var(--lh-warning, #f59e0b)"]);
  const single = { nodes: [{ id: "g", label: "Full gradient g" }], edges: [] };
  await page.evaluate((map, grading, payload) => window.host.mountAnswered(map, { result: grading }, true, payload), learnerMap, grade(single, learnerMap), single);
  assert.equal(await page.$eval("#header .fixture-badge", node => node.textContent), "1 of 1 concepts");
  await page.evaluate(map => window.host.mountAnswered(map, { error: "boom" }, false), learnerMap);
  assert.equal(await page.$("#header .fixture-badge"), null);
  assert.equal(await page.$eval("#body .fixture-badge", node => node.textContent), "Could not grade");
  assert.equal(await page.$$eval(".lh-cmap-frame svg [data-status]", nodes => nodes.length), 0);

  // The real Electron case: the missing box and the model map's layer-skipping arrow stay clear of other items.
  await page.evaluate((map, grading, payload) => window.host.mountAnswered(map, { result: grading }, true, payload), realAnswer, grade(realModel, realAnswer), realModel);
  await shot("5-real-graded");
  await click(".lh-cmap-disclosure button");
  await page.$eval(".lh-cmap-model", node => node.scrollIntoView());
  const modelBox = await page.$eval(".lh-cmap-model", node => { const box = node.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; });
  await page.screenshot({ path: path.join(evidence, "5-real-model-map.png"), clip: modelBox });
  await page.evaluate(() => window.scrollTo(0, 0));

  // The real manual test: arrow labels are shown as written, and an unlabelled arrow still gets its ✓.
  await page.evaluate((map, grading, payload) => window.host.mountAnswered(map, { result: grading }, true, payload), browserAnswer, grade(browserModel, browserAnswer), browserModel);
  assert.equal(await page.$eval("#header .fixture-badge", node => node.textContent), "3 of 3 concepts · 4 of 4 links");
  assert.deepEqual(await page.$$eval(".lh-cmap-frame svg text.lh-cmap-small", nodes => nodes.map(node => node.textContent)),
    ["Solicita pagina de produtos ✓", "Busca os produtos ✓", "Retorna resultado ✓", "✓"]);
  // Opposite arrows between the same boxes sit apart instead of sharing one line.
  const middles = await page.$$eval('.lh-cmap-frame svg path.lh-cmap-ink[data-status="correct"]', paths => paths.map(path => {
    const point = path.getPointAtLength(path.getTotalLength() / 2);
    return [point.x, point.y];
  }));
  for (const [i, j] of [[0, 3], [1, 2]]) assert.ok(Math.hypot(middles[i][0] - middles[j][0], middles[i][1] - middles[j][1]) >= 12, `arrows ${i} and ${j} are apart`);
  await shot("6-real-browser-django");
  await click(".lh-cmap-disclosure button");
  await page.$eval(".lh-cmap-model", node => node.scrollIntoView());
  const djangoModel = await page.$eval(".lh-cmap-model", node => { const box = node.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; });
  await page.screenshot({ path: path.join(evidence, "6-real-browser-django-model-map.png"), clip: djangoModel });
  await page.evaluate(() => window.scrollTo(0, 0));

  // Several arrows between the same boxes each get a curve; Text finds an arrow by its path; Hand moves text on and off arrows.
  await page.evaluate(() => window.host.mountEditor());
  await click(".lh-cmap-empty button");
  await page.waitForSelector(".lh-cmap-board");
  await drag([150, 300], [330, 360]);
  await drag([650, 300], [830, 360]);
  await tool("Text");
  await type([240, 330], "Cliente");
  await type([740, 330], "API");
  await tool("Arrow");
  await drag([300, 330], [700, 330]);
  await drag([300, 340], [700, 340]);
  assert.deepEqual((await answer()).value.edges.map(edge => [edge.from, edge.to]), [["n1", "n2"], ["n1", "n2"]]);
  const arrows = await page.$$eval(".lh-cmap-viewport svg > g path.lh-cmap-ink", paths => paths.map(path => {
    const point = path.getPointAtLength(path.getTotalLength() / 2);
    return { d: path.getAttribute("d"), middle: [point.x, point.y] };
  }));
  assert.equal(arrows.length, 2);
  assert.notEqual(arrows[0].d, arrows[1].d);
  assert.ok(Math.abs(arrows[0].middle[1] - arrows[1].middle[1]) >= 40, `two distinct curves: ${JSON.stringify(arrows.map(arrow => arrow.middle))}`);
  const upper = arrows[0].middle[1] < arrows[1].middle[1] ? 0 : 1;
  await tool("Text");
  await page.mouse.move(500, arrows[upper].middle[1] - 30);
  assert.deepEqual(await page.$$eval(".lh-cmap-viewport svg > g path.lh-cmap-ink", paths => paths.map(path => path.classList.contains("lh-cmap-hot"))), [upper === 0, upper === 1], "hover highlights the arrow 30px below");
  await type([500, arrows[upper].middle[1] - 30], "solicita");
  assert.equal((await answer()).value.edges[upper].label, "solicita");
  assert.deepEqual((await answer()).value.annotations, []);
  // A loose text dragged near the unlabelled arrow becomes its label; the arrow highlights during the drag.
  const lower = 1 - upper;
  await type([420, 470], "busca");
  await tool("Hand");
  await page.mouse.move(430, 470); await page.mouse.down();
  await page.mouse.move(500, arrows[lower].middle[1] + 25, { steps: 8 });
  assert.equal(await page.$$eval(".lh-cmap-viewport svg > g path.lh-cmap-hot", paths => paths.length), 1);
  await page.mouse.up();
  let board = (await answer()).value;
  assert.deepEqual([board.edges[lower].label, board.annotations], ["busca", []]);
  await shot("7-canvas-parallel-arrows");
  // A label dragged away from every arrow becomes loose text again; Undo puts it back.
  const label = await page.$$eval(".lh-cmap-viewport svg > g text", nodes => nodes.filter(node => node.textContent === "solicita").map(node => {
    const box = node.getBBox(); return [box.x + box.width / 2, box.y + box.height / 2];
  })[0]);
  await drag(label, [label[0], label[1] - 150]);
  board = (await answer()).value;
  assert.equal(board.edges[upper].label, "");
  assert.deepEqual(board.annotations.map(note => [note.type, note.text]), [["text", "solicita"]]);
  await tool("Undo");
  board = (await answer()).value;
  assert.deepEqual([board.edges[upper].label, board.annotations], ["solicita", []]);
  await click(".lh-cmap-actions button");

  // The real queue case: Cliente→API is correct, its four repeats carry no mark, and the reversed Worker→RabbitMQ is wrong.
  await page.evaluate((map, grading, payload) => window.host.mountAnswered(map, { result: grading }, true, payload), queueAnswer, grade(queueModel, queueAnswer), queueModel);
  assert.deepEqual(await page.$eval("#header .fixture-badge", node => [node.textContent, node.dataset.color]), ["5 of 5 concepts · 5 of 7 links", "var(--lh-warning, #f59e0b)"]);
  assert.deepEqual(await page.$$eval(".lh-cmap-frame svg path.lh-cmap-ink", paths => paths.map(path => path.getAttribute("data-status"))),
    ["correct", "correct", "correct", "wrong", null, null, null, null, "correct", "correct"]);
  await shot("8-real-queue-graded");
  await click(".lh-cmap-disclosure button");
  await page.$eval(".lh-cmap-model", node => node.scrollIntoView());
  const queueModelBox = await page.$eval(".lh-cmap-model", node => { const box = node.getBoundingClientRect(); return { x: box.x, y: box.y, width: box.width, height: box.height }; });
  await page.screenshot({ path: path.join(evidence, "8-real-queue-model-map.png"), clip: queueModelBox });
  await page.evaluate(() => window.scrollTo(0, 0));

  // Aborting the mount leaves nothing behind.
  await page.evaluate(() => window.host.controller.abort());
  assert.equal(await page.$eval("#body", node => node.childElementCount), 0);
  assert.equal(await page.evaluate(() => window.host.widgets), 0);
  assert.deepEqual(errors, []);
  console.log(`Concept map browser checks passed. Screenshots: ${evidence}`);
} finally {
  await browser?.close();
  server.close();
}
