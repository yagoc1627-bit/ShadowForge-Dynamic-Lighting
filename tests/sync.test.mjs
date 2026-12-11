import test from "node:test";
import assert from "node:assert/strict";
import { AuthorizationError, createRoomDataSync, isCommonDoorToggleOnly, mergeRoomData } from "../src/sync.js";

const room = (extra = {}) => ({ doors: [], barriers: [], lights: [], tokenVision: {}, ...extra });
const door = (id, open = false) => ({ id, x1: 0, y1: 0, x2: 10, y2: 0, kind: "common", open });

test("three-way merge preserves concurrent additions to entity arrays", () => {
  const base = room();
  const local = room({ doors: [door("local")] });
  const remote = room({ doors: [door("remote")] });
  const result = mergeRoomData(base, local, remote);
  assert.deepEqual(result.data.doors.map(item => item.id).sort(), ["local", "remote"]);
  assert.deepEqual(result.conflicts, []);
});

test("merges independent fields of a shared entity and token settings", () => {
  const base = room({ doors: [door("d")], tokenVision: { a: 30 } });
  const local = room({ doors: [{ ...door("d"), open: true }], tokenVision: { a: 30, b: 80 } });
  const remote = room({ doors: [{ ...door("d"), x2: 25 }], tokenVision: { a: 60 } });
  const result = mergeRoomData(base, local, remote);
  assert.deepEqual(result.data.doors, [{ ...door("d"), x2: 25, open: true }]);
  assert.deepEqual(result.data.tokenVision, { a: 60, b: 80 });
  assert.deepEqual(result.conflicts, []);
});

test("reports same-field conflict and applies the documented local-wins policy", () => {
  const base = room({ doors: [door("d")] });
  const local = room({ doors: [{ ...door("d"), x2: 20 }] });
  const remote = room({ doors: [{ ...door("d"), x2: 30, open: true }] });
  const result = mergeRoomData(base, local, remote);
  assert.equal(result.data.doors[0].x2, 20);
  assert.equal(result.data.doors[0].open, true);
  assert.deepEqual(result.conflicts, ['.doors["d"].x2']);
});

test("writer rebases on latest metadata and verifies its read-back", async () => {
  let stored = room({ doors: [door("remote")] });
  const writes = [];
  const sync = createRoomDataSync({
    key: "io.shadowforge.dynamic-lighting/room-data",
    getMetadata: async () => ({ "io.shadowforge.dynamic-lighting/room-data": structuredClone(stored) }),
    setMetadata: async update => {
      writes.push(update);
      stored = structuredClone(update["io.shadowforge.dynamic-lighting/room-data"]);
    }
  });
  const base = room();
  const proposed = room({ doors: [door("local")] });
  const result = await sync.save(base, proposed);
  assert.deepEqual(result.data.doors.map(item => item.id).sort(), ["local", "remote"]);
  assert.equal(result.verified, true);
  assert.equal(writes.length, 1);
});

test("authorization rejection prevents metadata writes", async () => {
  let writes = 0;
  const sync = createRoomDataSync({
    key: "k",
    getMetadata: async () => ({ k: room() }),
    setMetadata: async () => { writes++; },
    authorize: async () => false
  });
  await assert.rejects(sync.save(room(), room({ doors: [door("x")] })), AuthorizationError);
  assert.equal(writes, 0);
});

test("reports read-back mismatch instead of claiming success", async () => {
  let stored = room();
  const sync = createRoomDataSync({
    key: "k",
    getMetadata: async () => ({ k: structuredClone(stored) }),
    setMetadata: async update => { stored = { ...update.k, lostByConcurrentWriter: true }; },
    maxAttempts: 1
  });
  const result = await sync.save(room(), room({ doors: [door("x")] }));
  assert.equal(result.verified, false);
  assert.equal(result.data.lostByConcurrentWriter, true);
});

test("player policy allows only common-door state changes", () => {
  const baseline = room({ doors: [door("common"), { ...door("secret"), kind: "secret" }] });
  const allowed = room({ doors: [{ ...door("common"), open: true }, { ...door("secret"), kind: "secret" }] });
  assert.equal(isCommonDoorToggleOnly(baseline, allowed), true);
  assert.equal(isCommonDoorToggleOnly(baseline, room({ doors: [{ ...door("common"), x2: 99 }, { ...door("secret"), kind: "secret" }] })), false);
  assert.equal(isCommonDoorToggleOnly(baseline, room({ doors: [door("common"), { ...door("secret"), kind: "secret", open: true }] })), false);
  assert.equal(isCommonDoorToggleOnly(baseline, room({ doors: baseline.doors, lights: [{ id: "new" }] })), false);
});
