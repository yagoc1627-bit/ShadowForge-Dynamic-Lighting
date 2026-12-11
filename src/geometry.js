/**
 * Pure geometry helpers for ShadowForge's local Owlbear wall generation.
 * This module deliberately does not call the Owlbear SDK or mutate room data.
 */

/** @typedef {{ x: number, y: number }} Point */
/** @typedef {{ x1: number, y1: number, x2: number, y2: number }} SegmentRecord */

/** @typedef {SegmentRecord & { blocksVision: boolean, blocksMovement: boolean, id?: string }} BarrierRecord */
/** @typedef {SegmentRecord & { open: boolean, kind?: string, id?: string }} DoorRecord */

/**
 * @typedef {{ points: [Point, Point], blocking: boolean, source: "barrier" | "door", id?: string }} WallSpec
 */

/** @typedef {{ source: "barrier" | "door", id?: string, reason: string }} RejectedGeometry */

/**
 * Validate and copy a segment's coordinates. Degenerate segments and values
 * that would overflow the geometry calculation are rejected rather than sent
 * to the Owlbear SDK.
 * @param {SegmentRecord} segment
 * @returns {{ ok: true, points: [Point, Point] } | { ok: false, reason: string }}
 */
export function validateSegment(segment) {
  const values = [segment?.x1, segment?.y1, segment?.x2, segment?.y2];
  if (!values.every(value => typeof value === "number" && Number.isFinite(value))) {
    return { ok: false, reason: "coordinates-must-be-finite-numbers" };
  }

  const dx = segment.x2 - segment.x1;
  const dy = segment.y2 - segment.y1;
  const length = Math.hypot(dx, dy);
  if (!Number.isFinite(length)) {
    return { ok: false, reason: "segment-length-overflows" };
  }
  if (length === 0) {
    return { ok: false, reason: "segment-has-zero-length" };
  }

  return {
    ok: true,
    points: [{ x: segment.x1, y: segment.y1 }, { x: segment.x2, y: segment.y2 }]
  };
}

/**
 * Convert active room barriers and closed doors into SDK-neutral wall specs.
 * Invalid active segments are reported and skipped. Open doors and barriers
 * that do not block vision are intentionally omitted.
 * @param {readonly BarrierRecord[]} barriers
 * @param {readonly DoorRecord[]} doors
 * @returns {{ walls: WallSpec[], rejected: RejectedGeometry[] }}
 */
export function buildWallSpecs(barriers, doors) {
  /** @type {WallSpec[]} */
  const walls = [];
  /** @type {RejectedGeometry[]} */
  const rejected = [];

  const add = (source, record, blocking) => {
    const result = validateSegment(record);
    if (!result.ok) {
      rejected.push({ source, ...(typeof record?.id === "string" ? { id: record.id } : {}), reason: result.reason });
      return;
    }
    walls.push({
      points: result.points,
      blocking,
      source,
      ...(typeof record?.id === "string" ? { id: record.id } : {})
    });
  };

  for (const barrier of barriers ?? []) {
    if (barrier?.blocksVision === true) add("barrier", barrier, barrier.blocksMovement === true);
  }
  // Both common and secret doors are geometry, not a privacy boundary.
  for (const door of doors ?? []) {
    if (door && door.open !== true) add("door", door, true);
  }

  return { walls, rejected };
}
