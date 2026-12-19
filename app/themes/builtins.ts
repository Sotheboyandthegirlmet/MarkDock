import pixel from "../../themes/pixel/theme.json" with { type: "json" };
import pineLake from "../../themes/pine-lake/theme.json" with { type: "json" };

// Linear is rendered by the app. These bundled ZIPs use the same runtime as imports.
export const builtins = {
  pixel: { name: pixel.name, startup: pixel.startup, sample: "pixelSample" },
  "pine-lake": { name: pineLake.name, startup: pineLake.startup, sample: "pineLakeSample" },
};
export type Builtin = keyof typeof builtins;
export const builtinKeys = Object.keys(builtins) as Builtin[];
export const isBuiltin = (key: string | null): key is Builtin => key !== null && Object.hasOwn(builtins, key);
export const builtinURL = (key: Builtin) => "/themes/" + key + ".zip";
