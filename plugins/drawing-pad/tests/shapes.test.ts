import assert from "node:assert/strict";
import { it } from "node:test";
import { shapePoints } from "../src/shapes.ts";
import type { Point } from "../src/strokes.ts";
// Stylus pressure on the drag ends must not reach the outline.
const at = (x: number, y: number): Point => ({ x, y, pressure: .9 });
const xy = (points: Point[]) => points.map(({ x, y }) => [Math.round(x * 1000) / 1000 + 0, Math.round(y * 1000) / 1000 + 0]);

it("samples a line every 4px with fixed 0.5 pressure", () => {
  const points = shapePoints("line", at(0, 0), at(8, 0), false);
  assert.deepEqual(points, [{ x: 0, y: 0, pressure: .5 }, { x: 4, y: 0, pressure: .5 }, { x: 8, y: 0, pressure: .5 }]);
});
it("discards drags shorter than 4px for every shape", () => {
  for (const shape of ["line", "rectangle", "ellipse", "arrow"] as const) {
    assert.deepEqual(shapePoints(shape, at(10, 10), at(12, 13), false), [], shape);
    assert.deepEqual(shapePoints(shape, at(10, 10), at(12, 13), true), [], shape);
    assert.notDeepEqual(shapePoints(shape, at(10, 10), at(14, 10), false), [], shape);
  }
});
it("outlines a closed rectangle and a Shift square", () => {
  assert.deepEqual(xy(shapePoints("rectangle", at(0, 0), at(8, 4), false)), [[0, 0], [4, 0], [8, 0], [8, 4], [4, 4], [0, 4], [0, 0]]);
  assert.deepEqual(xy(shapePoints("rectangle", at(0, 0), at(8, -4), true)),
    [[0, 0], [4, 0], [8, 0], [8, -4], [8, -8], [4, -8], [0, -8], [0, -4], [0, 0]]);
});
it("outlines an ellipse inside the drag box and a Shift circle", () => {
  const ellipse = shapePoints("ellipse", at(0, 0), at(8, 4), false);
  assert.equal(ellipse.length, 9);
  assert.deepEqual(xy([ellipse[0]!, ellipse[2]!, ellipse[4]!, ellipse[6]!, ellipse.at(-1)!]), [[8, 2], [4, 4], [0, 2], [4, 0], [8, 2]]);
  for (const { x, y } of ellipse) assert.equal(Math.round((((x - 4) / 4) ** 2 + ((y - 2) / 2) ** 2) * 1e9), 1e9);
  const circle = shapePoints("ellipse", at(0, 0), at(8, 4), true);
  assert.deepEqual(xy([circle[0]!, circle[2]!, circle[4]!, circle[6]!]), [[8, 4], [4, 8], [0, 4], [4, 0]]);
  for (const { x, y } of circle) assert.equal(Math.round(Math.hypot(x - 4, y - 4) * 1e9), 4e9);
});
it("Shift snaps lines and arrows to multiples of 45 degrees, keeping the drag length", () => {
  assert.deepEqual(xy([shapePoints("line", at(0, 0), at(30, 4), true).at(-1)!]), [[30.265, 0]]);
  assert.deepEqual(xy([shapePoints("line", at(0, 0), at(20, 17), true).at(-1)!]), [[18.561, 18.561]]);
  assert.deepEqual(xy([shapePoints("arrow", at(0, 0), at(-3, 30), true)[8]!]), [[0, 30.15]]);
});
it("draws an arrow as one polyline: shaft, one arm, back to the tip, the other arm", () => {
  const arrow = shapePoints("arrow", at(0, 0), at(20, 0), false), path = xy(arrow);
  assert.deepEqual(path.slice(0, 6), [[0, 0], [4, 0], [8, 0], [12, 0], [16, 0], [20, 0]]);
  const armX = 20 - 14 * Math.cos(28 * Math.PI / 180), armY = 14 * Math.sin(28 * Math.PI / 180);
  assert.deepEqual(path[9], [Math.round(armX * 1000) / 1000, Math.round(armY * 1000) / 1000]);
  assert.deepEqual(path[13], [20, 0]);
  assert.deepEqual(path.at(-1), [Math.round(armX * 1000) / 1000, -Math.round(armY * 1000) / 1000]);
  assert.equal(arrow.length, 18);
});
it("keeps every outline gap within 4px so the eraser and export treat shapes like ink", () => {
  for (const shape of ["line", "rectangle", "ellipse", "arrow"] as const) for (const constrain of [false, true]) {
    const points = shapePoints(shape, at(-37, 12), at(161, -83), constrain);
    for (let i = 1; i < points.length; i++)
      assert.ok(Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y) <= 4 + 1e-9, `${shape} ${constrain} ${i}`);
    assert.ok(points.every(point => point.pressure === .5));
  }
});
