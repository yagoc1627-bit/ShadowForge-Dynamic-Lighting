// Pure planning helpers for per-player token vision. These decide which
// tokens may contribute a local effect; they do not grant access to scene data.
export const TOKEN_VISION_MARKER = "io.shadowforge.dynamic-lighting/token-vision";

/**
 * Build a plan only for CHARACTER items created by the current PLAYER.
 * GM views intentionally receive no token-scoped lights, and malformed or
 * unowned items fail closed.
 */
export function makeTokenVisionPlan(items, playerId, role, radiiByTokenId) {
  if (role !== "PLAYER" || typeof playerId !== "string" || playerId.length === 0) return [];
  if (!Array.isArray(items) || !radiiByTokenId || typeof radiiByTokenId !== "object") return [];

  const plan = [];
  for (const item of items) {
    if (!item || item.layer !== "CHARACTER" || item.createdUserId !== playerId) continue;
    if (typeof item.id !== "string" || item.id.length === 0) continue;
    const position = item.position;
    if (!position || typeof position.x !== "number" || !Number.isFinite(position.x) ||
        typeof position.y !== "number" || !Number.isFinite(position.y)) continue;
    if (!Object.hasOwn(radiiByTokenId, item.id)) continue;

    const radius = radiiByTokenId[item.id];
    // 0 disables vision. The app's UI caps configured vision at 3000 world px.
    if (typeof radius !== "number" || !Number.isFinite(radius) || radius <= 0 || radius > 3000) continue;
    plan.push({ tokenId: item.id, position: { x: position.x, y: position.y }, radius });
  }
  return plan;
}
