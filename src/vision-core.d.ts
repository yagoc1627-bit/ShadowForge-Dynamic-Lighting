export type VisionRole = "GM" | "PLAYER";
export type VisionPlanEntry = {
  tokenId: string;
  position: { x: number; y: number };
  radius: number;
};
export declare const TOKEN_VISION_MARKER: string;
export declare function makeTokenVisionPlan(
  items: unknown[],
  playerId: string,
  role: VisionRole,
  radiiByTokenId: Record<string, unknown>
): VisionPlanEntry[];
