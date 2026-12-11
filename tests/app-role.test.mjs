import test from "node:test";
import assert from "node:assert/strict";
import {
  createShadowForgePopoverUrl,
  getShadowForgeAppRole,
  routeShadowForgeApp
} from "../src/app-role.js";

test("the manifest URL defaults to background-only mode", () => {
  assert.equal(getShadowForgeAppRole(""), "background");
  assert.equal(getShadowForgeAppRole("?v=2"), "background");
  assert.equal(getShadowForgeAppRole("?shadowforge=other"), "background");
  assert.equal(getShadowForgeAppRole("?shadowforge=popover"), "popover");
});

test("popover URL preserves the hosted subpath and marks the interactive instance", () => {
  const url = new URL(createShadowForgePopoverUrl(
    undefined,
    "https://yagoc1627-bit.github.io/ShadowForge-Dynamic-Lighting/index.html?old=1#section"
  ));
  assert.equal(url.origin, "https://yagoc1627-bit.github.io");
  assert.equal(url.pathname, "/ShadowForge-Dynamic-Lighting/index.html");
  assert.equal(url.search, "?shadowforge=popover");
  assert.equal(url.hash, "");
});

test("explicit hosted URL is normalized and routed into the popover", () => {
  const url = new URL(createShadowForgePopoverUrl(
    "https://example.test/ext/index.html?stale=yes#top",
    "https://another.test/base/"
  ));
  assert.equal(url.href, "https://example.test/ext/index.html?shadowforge=popover");
});

test("simulated background and popover boots run only their own initializer", async () => {
  const effects = [];
  const handlers = {
    background: async () => { effects.push("context-menu"); },
    popover: async () => { effects.push("modes-and-scene-listeners"); }
  };

  await routeShadowForgeApp("", handlers);
  assert.deepEqual(effects, ["context-menu"]);
  effects.length = 0;

  await routeShadowForgeApp("?shadowforge=popover", handlers);
  assert.deepEqual(effects, ["modes-and-scene-listeners"]);
});
