export interface Point {
  x: number;
  y: number;
}

export interface SegmentRecord {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface BarrierRecord extends SegmentRecord {
  id?: string;
  blocksVision: boolean;
  blocksMovement: boolean;
}

export interface DoorRecord extends SegmentRecord {
  id?: string;
  kind?: string;
  open: boolean;
}

export interface WallSpec {
  points: [Point, Point];
  blocking: boolean;
  source: "barrier" | "door";
  id?: string;
}

export interface RejectedGeometry {
  source: "barrier" | "door";
  id?: string;
  reason: string;
}

export function validateSegment(
  segment: SegmentRecord,
): { ok: true; points: [Point, Point] } | { ok: false; reason: string };

export function buildWallSpecs(
  barriers: readonly BarrierRecord[],
  doors: readonly DoorRecord[],
): { walls: WallSpec[]; rejected: RejectedGeometry[] };
