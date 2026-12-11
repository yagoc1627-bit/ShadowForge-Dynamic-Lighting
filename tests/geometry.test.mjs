import test from "node:test";
import assert from "node:assert/strict";
import { buildWallSpecs, validateSegment } from "../src/geometry.js";

test("accepts and copies a finite, non-degenerate segment", () => {
  const input = { x1: -10, y1: 2, x2: 30, y2: 2 };
  const result = validateSegment(input);
  assert.equal(result.ok, true);
  assert.deepEqual(result.points, [{ x: -10, y: 2 }, { x: 30, y: 2 }]);
  assert.notEqual(result.points[0], input);
});

test("rejects non-numeric, non-finite and zero-length segments", () => {
  assert.equal(validateSegment({ x1: "0", y1: 0, x2: 1, y2: 1 }).reason, "coordinates-must-be-finite-numbers");
  assert.equal(validateSegment({ x1: 0, y1: NaN, x2: 1, y2: 1 }).reason, "coordinates-must-be-finite-numbers");
  assert.equal(validateSegment({ x1: 0, y1: 0, x2: Infinity, y2: 1 }).reason, "coordinates-must-be-finite-numbers");
  assert.equal(validateSegment({ x1: 4, y1: 4, x2: 4, y2: 4 }).reason, "segment-has-zero-length");
});

test("rejects coordinates whose difference overflows", () => {
  const result = validateSegment({ x1: -Number.MAX_VALUE, y1: 0, x2: Number.MAX_VALUE, y2: 0 });
  assert.deepEqual(result, { ok: false, reason: "segment-length-overflows" });
});

test("builds active vision barriers, preserving movement blocking independently", () => {
  const result = buildWallSpecs([
    { id: "solid", x1: 0, y1: 0, x2: 10, y2: 0, blocksVision: true, blocksMovement: true },
    { id: "window", x1: 0, y1: 5, x2: 10, y2: 5, blocksVision: true, blocksMovement: false },
    { id: "not-vision", x1: 0, y1: 10, x2: 10, y2: 10, blocksVision: false, blocksMovement: true }
  ], []);
  assert.deepEqual(result.walls.map(wall => [wall.id, wall.blocking]), [["solid", true], ["window", false]]);
  assert.deepEqual(result.rejected, []);
});

test("closed doors block regardless of label; open doors are omitted", () => {
  const result = buildWallSpecs([], [
    { id: "common", x1: 1, y1: 2, x2: 3, y2: 4, kind: "common", open: false },
    { id: "secret", x1: 5, y1: 6, x2: 7, y2: 8, kind: "secret", open: false },
    { id: "open", x1: 9, y1: 10, x2: 11, y2: 12, kind: "secret", open: true }
  ]);
  assert.deepEqual(result.walls.map(wall => [wall.id, wall.source, wall.blocking]), [
    ["common", "door", true], ["secret", "door", true]
  ]);
});

test("reports and skips malformed active records without losing valid geometry", () => {
  const result = buildWallSpecs([
    { id: "broken", x1: 0, y1: 0, x2: 0, y2: 0, blocksVision: true, blocksMovement: true },
    { id: "valid", x1: 0, y1: 0, x2: 1, y2: 0, blocksVision: true, blocksMovement: false }
  ], [
    { id: "bad-door", x1: 0, y1: 0, x2: NaN, y2: 1, open: false }
  ]);
  assert.deepEqual(result.walls.map(wall => wall.id), ["valid"]);
  assert.deepEqual(result.rejected, [
    { source: "barrier", id: "broken", reason: "segment-has-zero-length" },
    { source: "door", id: "bad-door", reason: "coordinates-must-be-finite-numbers" }
  ]);
});

test("does not mutate room records", () => {
  const barriers = [{ id: "b", x1: 0, y1: 0, x2: 2, y2: 3, blocksVision: true, blocksMovement: false }];
  const before = structuredClone(barriers);
  buildWallSpecs(barriers, []);
  assert.deepEqual(barriers, before);
});
