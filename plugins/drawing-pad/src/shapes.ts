import type { Point, Shape } from "./strokes.ts";

// Shapes become ordinary pen strokes, sampled densely enough for the eraser's
// segment test and the export bounds to treat them like hand-drawn ink.
const STEP = 4, MIN_DRAG = 4, HEAD = 14, HEAD_ANGLE = 28 * Math.PI / 180;
const at = (x: number, y: number): Point => ({ x, y, pressure: .5 });
function lineTo(points: Point[], x: number, y: number): void {
  const from = points.at(-1)!, steps = Math.max(1, Math.ceil(Math.hypot(x - from.x, y - from.y) / STEP));
  for (let i = 1; i <= steps; i++) points.push(at(from.x + (x - from.x) * i / steps, from.y + (y - from.y) * i / steps));
}
/** The outline for a drag from `from` to `to`, or no points for a drag under 4px.
 * `constrain` (Shift) makes squares and circles and snaps lines to 45 degrees. */
export function shapePoints(shape: Shape, from: Point, to: Point, constrain: boolean): Point[] {
  let dx = to.x - from.x, dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  if (length < MIN_DRAG) return [];
  if (constrain && (shape === "line" || shape === "arrow")) {
    const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * Math.PI / 4;
    dx = length * Math.cos(angle); dy = length * Math.sin(angle);
  } else if (constrain) {
    const side = Math.max(Math.abs(dx), Math.abs(dy));
    dx = dx < 0 ? -side : side; dy = dy < 0 ? -side : side;
  }
  const x = from.x + dx, y = from.y + dy, points = [at(from.x, from.y)];
  if (shape === "rectangle") {
    lineTo(points, x, from.y); lineTo(points, x, y); lineTo(points, from.x, y); lineTo(points, from.x, from.y);
  } else if (shape === "ellipse") {
    const cx = from.x + dx / 2, cy = from.y + dy / 2, rx = Math.abs(dx) / 2, ry = Math.abs(dy) / 2;
    const steps = Math.max(8, Math.ceil(2 * Math.PI * Math.max(rx, ry) / STEP));
    points[0] = at(cx + rx, cy);
    for (let i = 1; i <= steps; i++) points.push(at(cx + rx * Math.cos(2 * Math.PI * i / steps), cy + ry * Math.sin(2 * Math.PI * i / steps)));
  } else {
    lineTo(points, x, y);
    if (shape === "arrow") {
      const back = Math.atan2(-dy, -dx);
      for (const side of [-1, 1]) {
        lineTo(points, x + HEAD * Math.cos(back + side * HEAD_ANGLE), y + HEAD * Math.sin(back + side * HEAD_ANGLE));
        if (side < 0) lineTo(points, x, y);
      }
    }
  }
  return points;
}
