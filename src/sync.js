const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const MISSING = Symbol("missing");

function clone(value) {
  if (value === MISSING) return MISSING;
  return structuredClone(value);
}

function same(a, b) {
  if (a === b) return true;
  if (a === MISSING || b === MISSING || typeof a !== typeof b || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v, i) => same(v, b[i]));
  }
  if (typeof a !== "object") return false;
  const ak = Object.keys(a).sort();
  const bk = Object.keys(b).sort();
  return ak.length === bk.length && ak.every((key, i) => key === bk[i] && same(a[key], b[key]));
}

function get(object, key) {
  return object && own(object, key) ? object[key] : MISSING;
}
function put(object, key, value) {
  if (value === MISSING) delete object[key];
  else object[key] = clone(value);
}

function mergeEntityArray(base, local, remote, path, conflicts) {
  const b = new Map(base.map(item => [item.id, item]));
  const l = new Map(local.map(item => [item.id, item]));
  const r = new Map(remote.map(item => [item.id, item]));
  const ids = [...new Set([...b.keys(), ...l.keys(), ...r.keys()])];
  const out = [];
  for (const id of ids) {
    const bv = b.has(id) ? b.get(id) : MISSING;
    const lv = l.has(id) ? l.get(id) : MISSING;
    const rv = r.has(id) ? r.get(id) : MISSING;
    const merged = mergeValue(bv, lv, rv, `${path}[${JSON.stringify(id)}]`, conflicts);
    if (merged !== MISSING) out.push(merged);
  }
  return out;
}

function mergeValue(base, local, remote, path, conflicts) {
  if (same(local, base)) return clone(remote);
  if (same(remote, base) || same(local, remote)) return clone(local);

  if (base !== MISSING && local !== MISSING && remote !== MISSING &&
      !Array.isArray(base) && !Array.isArray(local) && !Array.isArray(remote) &&
      base && local && remote && typeof base === "object" && typeof local === "object" && typeof remote === "object") {
    const out = {};
    const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)]);
    for (const key of keys) put(out, key, mergeValue(get(base, key), get(local, key), get(remote, key), `${path}.${key}`, conflicts));
    return out;
  }

  const entityList = [base, local, remote].filter(v => v !== MISSING);
  if (entityList.length === 3 && entityList.every(Array.isArray) && entityList.every(list => list.every(item => item && typeof item.id === "string"))) {
    return mergeEntityArray(base, local, remote, path, conflicts);
  }

  conflicts.push(path || "$");
  return clone(local); // Explicit policy: local intent wins on the same field; callers are told.
}

/** True only for an edit that changes open-state on existing common doors and nothing else. */
export function isCommonDoorToggleOnly(previous, next) {
  if (!previous || !next || !Array.isArray(previous.doors) || !Array.isArray(next.doors)) return false;
  const otherPrevious = { ...previous };
  const otherNext = { ...next };
  delete otherPrevious.doors;
  delete otherNext.doors;
  if (!same(otherPrevious, otherNext)) return false;
  if (previous.doors.length !== next.doors.length) return false;
  const before = new Map(previous.doors.map(door => [door?.id, door]));
  const after = new Map(next.doors.map(door => [door?.id, door]));
  if (before.size !== previous.doors.length || after.size !== next.doors.length || before.size !== after.size) return false;
  for (const [id, oldDoor] of before) {
    const newDoor = after.get(id);
    if (!newDoor || !oldDoor) return false;
    if (oldDoor.kind !== "common") {
      if (!same(oldDoor, newDoor)) return false;
      continue;
    }
    const oldWithoutOpen = { ...oldDoor };
    const newWithoutOpen = { ...newDoor };
    delete oldWithoutOpen.open;
    delete newWithoutOpen.open;
    if (!same(oldWithoutOpen, newWithoutOpen) || typeof newDoor.open !== "boolean") return false;
  }
  return true;
}

/** Three-way, field-wise merge. Concurrent distinct entities/fields survive; same-field conflicts are reported and local wins. */
export function mergeRoomData(base, proposed, latest) {
  const conflicts = [];
  const merged = mergeValue(base ?? {}, proposed ?? {}, latest ?? {}, "", conflicts);
  return { data: merged === MISSING ? {} : merged, conflicts };
}

export class AuthorizationError extends Error {
  constructor() {
    super("Room data write was not authorized");
    this.name = "AuthorizationError";
  }
}

/**
 * Create a per-extension-instance writer. It serializes this instance's writes,
 * rebases local edits on fresh metadata, rechecks authorization before writing,
 * and reports read-back mismatch without claiming atomicity.
 */
export function createRoomDataSync({ key, getMetadata, setMetadata, authorize = async () => true, maxAttempts = 2 }) {
  if (!key || typeof getMetadata !== "function" || typeof setMetadata !== "function") throw new TypeError("key and metadata functions are required");
  let tail = Promise.resolve();

  async function commit(base, proposed) {
    let conflicts = [];
    for (let attempt = 0; attempt < Math.max(1, maxAttempts); attempt++) {
      const metadata = await getMetadata();
      const latest = metadata?.[key] && typeof metadata[key] === "object" ? metadata[key] : {};
      const result = mergeRoomData(base, proposed, latest);
      conflicts = [...new Set([...conflicts, ...result.conflicts])];
      if (!await authorize(clone(latest), clone(result.data))) throw new AuthorizationError();

      if (!same(latest, result.data)) await setMetadata({ [key]: result.data });
      const check = await getMetadata();
      const observed = check?.[key] && typeof check[key] === "object" ? check[key] : {};
      if (same(observed, result.data)) return { data: clone(result.data), conflicts, verified: true };
      // A read-back mismatch is evidence of a concurrent overwrite. Rebase once;
      // it is still not a conditional write and cannot rule out a later race.
    }
    const finalMeta = await getMetadata();
    const observed = finalMeta?.[key] && typeof finalMeta[key] === "object" ? finalMeta[key] : {};
    return { data: clone(observed), conflicts, verified: false };
  }

  return {
    save(base, proposed) {
      const operation = tail.then(() => commit(clone(base ?? {}), clone(proposed ?? {})));
      tail = operation.then(() => undefined, () => undefined);
      return operation;
    }
  };
}
