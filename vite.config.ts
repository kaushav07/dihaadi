import { cloudflare } from "@cloudflare/vite-plugin";
import preact from "@preact/preset-vite";
import { defineConfig, type Plugin } from "vite";

/**
 * The game chunk (Phaser and the scenes) is a dynamic import so the UI paints first, but it is
 * needed straight away: preload it from index.html so it downloads alongside the entry instead
 * of after it.
 */
function preloadGame(): Plugin {
  return {
    name: "dihaadi:preload-game",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return;
        const game = Object.values(bundle).find(
          (c) => c.type === "chunk" && c.isDynamicEntry && c.facadeModuleId?.endsWith("/src/client/game.ts"),
        );
        if (!game || game.type !== "chunk") return;
        // Skip what the entry already preloads as its own static imports.
        const have = new Set([ctx.chunk?.fileName, ...(ctx.chunk?.imports ?? [])]);
        const files = [...game.imports, game.fileName].filter((f) => !have.has(f));
        return files.map((f) => ({
          tag: "link",
          attrs: { rel: "modulepreload", crossorigin: true, href: `/${f}` },
          injectTo: "head" as const,
        }));
      },
    },
  };
}

export default defineConfig({
  plugins: [preact(), cloudflare(), preloadGame()],
  build: {
    rolldownOptions: {
      output: {
        // Phaser changes far less often than the game's own code: its own file stays cached across deploys.
        codeSplitting: { groups: [{ name: "phaser", test: /node_modules[\\/]phaser[\\/]/ }] },
      },
    },
  },
});
