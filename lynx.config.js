import { pluginReactLynx } from "@lynx-js/react-rsbuild-plugin";
import { defineConfig } from "@lynx-js/rspeedy";

export default defineConfig({
  source: { entry: { main: "./src/app/index.tsx" } },
  output: { distPath: { root: "dist" } },
  plugins: [pluginReactLynx({ enableCSSInheritance: true, defaultDisplayLinear: false })],
  environments: { web: {} },
});
