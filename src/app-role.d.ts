export type ShadowForgeAppRole = "background" | "popover";
export function getShadowForgeAppRole(search: string): ShadowForgeAppRole;
export function routeShadowForgeApp<T>(
  search: string,
  handlers: Record<ShadowForgeAppRole, () => T | Promise<T>>
): Promise<T>;
export function createShadowForgePopoverUrl(extensionUrl: string | undefined, currentUrl: string): string;
