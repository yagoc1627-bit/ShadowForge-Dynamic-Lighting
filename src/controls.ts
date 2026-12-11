import OBR, { type ContextMenuContext } from "@owlbear-rodeo/sdk";
import { createShadowForgePopoverUrl } from "./app-role.js";

const CONTEXT_MENU_ID = "io.shadowforge.dynamic-lighting/door-controls";
const POPOVER_ID = "io.shadowforge.dynamic-lighting/door-controls-popover";

/**
 * Registers a token context-menu entry that opens this extension's existing UI
 * in an Owlbear popover. It intentionally does not register an OBR action, so
 * it adds no icon to the toolbar.
 *
 * Call once from OBR.onReady(). `extensionUrl` is useful when the app is hosted
 * at a nonstandard URL; otherwise the current extension document URL is used.
 */
export async function registerShadowForgeControls(extensionUrl?: string): Promise<void> {
  const pageUrl = createShadowForgePopoverUrl(extensionUrl, window.location.href);
  const iconUrl = new URL("./door.svg", pageUrl).toString();

  await OBR.contextMenu.create({
    id: CONTEXT_MENU_ID,
    icons: [{
      icon: iconUrl,
      label: "Controles ShadowForge",
      filter: {
        min: 1,
        roles: ["GM", "PLAYER"],
        every: [{ key: "layer", value: "CHARACTER" }]
      }
    }],
    onClick: (context: ContextMenuContext, elementId: string) => {
      // elementId identifies the clicked menu button, not a selected item.
      // Check the selected tokens independently and use the button as anchor.
      if (!context.items.some(item => item.layer === "CHARACTER")) return;

      void OBR.popover.open({
        id: POPOVER_ID,
        url: pageUrl.toString(),
        width: 380,
        height: 560,
        anchorElementId: elementId
      }).catch(error => {
        console.error("Não foi possível abrir os controles ShadowForge", error);
      });
    }
  });
}

/** Removes the registered contextual entry, e.g. during app teardown. */
export async function unregisterShadowForgeControls(): Promise<void> {
  await OBR.contextMenu.remove(CONTEXT_MENU_ID);
}
