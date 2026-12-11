const POPOVER_QUERY_KEY = "shadowforge";
const POPOVER_QUERY_VALUE = "popover";

/** Distinguish the hidden background page from the one interactive popover page. */
export function getShadowForgeAppRole(search) {
  return new URLSearchParams(search).get(POPOVER_QUERY_KEY) === POPOVER_QUERY_VALUE
    ? "popover"
    : "background";
}

/** Run exactly one app role so a popover never registers background services twice. */
export async function routeShadowForgeApp(search, handlers) {
  return handlers[getShadowForgeAppRole(search)]();
}

/** Build the UI URL while removing stale query/hash fragments from the host URL. */
export function createShadowForgePopoverUrl(extensionUrl, currentUrl) {
  const pageUrl = new URL(extensionUrl ?? currentUrl, currentUrl);
  pageUrl.search = "";
  pageUrl.hash = "";
  pageUrl.searchParams.set(POPOVER_QUERY_KEY, POPOVER_QUERY_VALUE);
  return pageUrl.toString();
}
