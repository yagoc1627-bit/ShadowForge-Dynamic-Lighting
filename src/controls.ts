import OBR, { type ContextMenuContext } from "@owlbear-rodeo/sdk";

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
  const pageUrl = new URL(extensionUrl ?? window.location.href, window.location.href);
  pageUrl.search = "";
  pageUrl.hash = "";

  const iconUrl = new URL("./door.svg", pageUrl).toString();

  await OBR.contextMenu.create({
    id: CONTEXT_MENU_ID,
    icons: [{
      icon: iconUrl,
      label: "Portas ShadowForge",
      filter: {
        min: 1,
        roles: ["GM"],
        every: [{ key: "layer", value: "CHARACTER" }]
      }
    }],
    onClick: (context: ContextMenuContext, elementId: string) => {
      // Fail closed if the menu event is stale or the selected element is not
      // actually a token. The documented SDK item model exposes `layer`.
      if (!context.items.some(item => item.id === elementId && item.layer === "CHARACTER")) return;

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
