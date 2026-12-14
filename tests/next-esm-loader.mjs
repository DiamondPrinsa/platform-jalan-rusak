import { registerHooks } from "node:module";

const NEXT_SHIM_SUBPATHS = new Set(["next/server", "next/headers", "next/navigation"]);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (NEXT_SHIM_SUBPATHS.has(specifier)) {
      return nextResolve(`${specifier}.js`, context);
    }
    return nextResolve(specifier, context);
  },
});
