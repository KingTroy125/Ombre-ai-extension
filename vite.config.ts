import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { crx } from "@crxjs/vite-plugin";
import manifest from "./manifest.json" with { type: "json" };

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), crx({ manifest: manifest as any })],
  server: {
    port: 5173,
    strictPort: true,
    hmr: { port: 5173 },
  },
  build: {
    // Sidepanel pulls React + Markdown + A2UI; after code-splitting the entry
    // stays under this, while async A2UI chunks are reported separately.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      // CRXJS plugin hooks dominate wall time on this project; the timing
      // table is noise, not a failure (see PLUGIN_TIMINGS warning).
      checks: {
        pluginTimings: false,
      },
      input: {
        popup: "index.html",
        options: "options.html",
        sidepanel: "sidepanel.html",
      },
      output: {
        codeSplitting: {
          groups: [
            {
              name: "a2ui",
              test: /node_modules[\\/]@a2ui[\\/]/,
              priority: 30,
            },
            {
              name: "react-vendor",
              test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/,
              priority: 20,
            },
            {
              name: "markdown-vendor",
              test: /node_modules[\\/](react-markdown|remark-gfm|mdast-|micromark|unified|unist-|hast-|property-information|vfile|decode-named-character-reference|character-entities|devlop|bail|trough|space-separated-tokens|comma-separated-tokens|trim-lines|ccount|escape-string-regexp|markdown-table)[\\/]/,
              priority: 15,
            },
          ],
        },
      },
    },
  },
});
