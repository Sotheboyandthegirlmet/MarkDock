import type { NextConfig } from "next";
import { readFileSync } from "node:fs";

const config: NextConfig = {
  env: { MARKDOCK_THEME_CSS: readFileSync(require.resolve("tailwindcss/theme.css"), "utf8") },
  output: "standalone",
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  poweredByHeader: false,
};
export default config;
