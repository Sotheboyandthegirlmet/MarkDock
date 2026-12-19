import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";

const themeCSS = readFileSync(require.resolve("tailwindcss/theme.css"), "utf8");
// Rebuild cached output only when the compiler, template rules or bundled theme change.
const compiler = createHash("sha256")
  .update(readFileSync("app/themes/parse.ts"))
  .update(readFileSync("app/themes/archive.ts"))
  .update(readFileSync("app/themes/sandbox/script.ts"))
  .update(readFileSync("app/themes/sandbox/settings.ts"))
  .update(readFileSync("app/themes/sandbox/protocol.ts"))
  .update(readFileSync("app/themes/sandbox/canvasProtocol.ts"))
  .update(readFileSync("app/themes/template.ts"))
  .update(readFileSync("app/themes/layouts.ts"))
  .update(readFileSync("app/themes/tokens.ts"))
  .update(readFileSync("app/themes/system.ts"))
  .update(readFileSync("app/themes/startupConfig.ts"))
  .update(readFileSync("app/themes/assets.ts"))
  .update(readFileSync("app/themes/markup.ts"))
  .update(readFileSync("app/themes/svg.ts"))
  .update(require("tailwindcss/package.json").version)
  .update(themeCSS)
  .digest("hex");
const themeVersion = (name: string) =>
  createHash("sha256").update(readFileSync("public/themes/" + name + ".zip")).digest("hex");

const config: NextConfig = {
  env: {
    MARKDOCK_THEME_CSS: themeCSS,
    MARKDOCK_THEME_COMPILER: compiler,
    MARKDOCK_PIXEL_VERSION: themeVersion("pixel"),
    MARKDOCK_PINE_LAKE_VERSION: themeVersion("pine-lake"),
  },
  output: "standalone",
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
};
export default config;
