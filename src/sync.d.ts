export type RoomRecord = Record<string, unknown>;
export interface MergeResult<T extends RoomRecord = RoomRecord> {
  data: T;
  /** JSON-like field paths where both sides changed; the proposed/local value won. */
  conflicts: string[];
}
export function mergeRoomData<T extends RoomRecord = RoomRecord>(base: T, proposed: T, latest: T): MergeResult<T>;
/** Cooperative policy helper: permits only open-state toggles on existing common doors. */
export function isCommonDoorToggleOnly(previous: RoomRecord, next: RoomRecord): boolean;
export class AuthorizationError extends Error {
  constructor();
}
export interface RoomDataSyncOptions<T extends RoomRecord = RoomRecord> {
  key: string;
  getMetadata: () => Promise<Record<string, unknown>>;
  setMetadata: (update: Record<string, unknown>) => Promise<void>;
  authorize?: (latest: T, merged: T) => boolean | Promise<boolean>;
  maxAttempts?: number;
}
export interface SaveResult<T extends RoomRecord = RoomRecord> {
  data: T;
  conflicts: string[];
  /** True only if the exact merged value was observed immediately after writing. Not a CAS guarantee. */
  verified: boolean;
}
export function createRoomDataSync<T extends RoomRecord = RoomRecord>(options: RoomDataSyncOptions<T>): {
  save(base: T, proposed: T): Promise<SaveResult<T>>;
};
