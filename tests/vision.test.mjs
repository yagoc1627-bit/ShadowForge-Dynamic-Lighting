import test from "node:test";
import assert from "node:assert/strict";
import { makeTokenVisionPlan } from "../src/vision-core.js";

const token = (id, createdUserId, layer = "CHARACTER", position = { x: 10, y: 20 }) => ({
  id, createdUserId, layer, position
});

test("plans local vision only for configured character tokens owned by this player", () => {
  const plan = makeTokenVisionPlan([
    token("mine", "player-1"),
    token("other-player", "player-2"),
    token("map", "player-1", "MAP"),
    token("unconfigured", "player-1")
  ], "player-1", "PLAYER", { mine: 240, "other-player": 900, map: 500 });
  assert.deepEqual(plan, [{ tokenId: "mine", position: { x: 10, y: 20 }, radius: 240 }]);
});

test("fails closed for GM, absent player identity, or malformed input", () => {
  const items = [token("mine", "player-1")];
  assert.deepEqual(makeTokenVisionPlan(items, "player-1", "GM", { mine: 100 }), []);
  assert.deepEqual(makeTokenVisionPlan(items, "", "PLAYER", { mine: 100 }), []);
  assert.deepEqual(makeTokenVisionPlan(null, "player-1", "PLAYER", { mine: 100 }), []);
  assert.deepEqual(makeTokenVisionPlan(items, "player-1", "PLAYER", null), []);
});

test("ignores missing, zero, negative, non-finite and out-of-range radii", () => {
  const items = ["missing", "zero", "negative", "nan", "infinite", "too-large", "valid"]
    .map(id => token(id, "player-1"));
  const plan = makeTokenVisionPlan(items, "player-1", "PLAYER", {
    zero: 0, negative: -1, nan: NaN, infinite: Infinity, "too-large": 3001, valid: 3000
  });
  assert.deepEqual(plan.map(entry => [entry.tokenId, entry.radius]), [["valid", 3000]]);
});

test("ignores malformed ownership, ids, and coordinates without mutating scene items", () => {
  const items = [
    token("valid", "player-1"),
    { ...token("bad-x", "player-1"), position: { x: NaN, y: 1 } },
    { ...token("bad-y", "player-1"), position: { x: 1, y: Infinity } },
    { ...token("", "player-1") },
    { ...token("spoofed-layer", "player-1", "PROP") },
    { ...token("not-owned", "player-2") }
  ];
  const before = structuredClone(items);
  const plan = makeTokenVisionPlan(items, "player-1", "PLAYER", {
    valid: 100, "bad-x": 100, "bad-y": 100, "": 100, "spoofed-layer": 100, "not-owned": 100
  });
  assert.deepEqual(plan.map(entry => entry.tokenId), ["valid"]);
  assert.deepEqual(items, before);
});

test("copies token position so a plan cannot mutate the scene record", () => {
  const item = token("mine", "player-1");
  const plan = makeTokenVisionPlan([item], "player-1", "PLAYER", { mine: 300 });
  plan[0].position.x = 999;
  assert.deepEqual(item.position, { x: 10, y: 20 });
});
