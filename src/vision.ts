import OBR, { buildLight } from "@owlbear-rodeo/sdk";
import type { Item } from "@owlbear-rodeo/sdk";
import { makeTokenVisionPlan, TOKEN_VISION_MARKER } from "./vision-core.js";

/**
 * Add one player-local PRIMARY light for each configured CHARACTER token
 * created by the current player. This is a visual overlay, never an access
 * control: scene/map data remains available according to Owlbear permissions.
 * This module does not change shared fog fill, room metadata, or token ownership.
 */
export type TokenVisionRadii = Record<string, number>;

let pendingSync: Promise<void> = Promise.resolve();

export function syncPlayerTokenVision(radiiByTokenId: TokenVisionRadii): Promise<void> {
  const operation = pendingSync.then(async () => {
    const [role, playerId] = await Promise.all([OBR.player.getRole(), OBR.player.getId()]);
    // Restrict light creation to each PLAYER's own CHARACTER-layer items.
    const characters = await OBR.scene.items.getItems(
      item => item.layer === "CHARACTER" && item.createdUserId === playerId
    );
    const plan = makeTokenVisionPlan(characters, playerId, role, radiiByTokenId);
    const isGeneratedVision = (item: Item) =>
      item.type === "LIGHT" && item.metadata?.[TOKEN_VISION_MARKER] === true;
    const previous = await OBR.scene.local.getItems(isGeneratedVision);
    const next = plan.map(entry => buildLight()
      .position(entry.position)
      .attenuationRadius(entry.radius)
      .sourceRadius(0)
      .falloff(1)
      .innerAngle(360)
      .outerAngle(360)
      .lightType("PRIMARY")
      .attachedTo(entry.tokenId)
      .name("ShadowForge · visão local do token")
      .metadata({ [TOKEN_VISION_MARKER]: true })
      .build());

    // Add first, then replace old effects. On failure, preserve the last working
    // view and best-effort clean up only the temporary lights created here.
    if (next.length) await OBR.scene.local.addItems(next);
    try {
      if (previous.length) await OBR.scene.local.deleteItems(previous.map(item => item.id));
    } catch (error) {
      if (next.length) {
        try { await OBR.scene.local.deleteItems(next.map(item => item.id)); }
        catch (cleanupError) { console.error("Falha ao limpar visão local temporária", cleanupError); }
      }
      throw error;
    }
  });
  // Do not poison later retries after one SDK call fails.
  pendingSync = operation.catch(() => undefined);
  return operation;
}
