// Translation keys are checked by TypeScript against the English catalogues: a mistyped key fails the build.
import "i18next";
import type { DEFAULT_NS, RESOURCES } from "./index";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: typeof DEFAULT_NS;
    resources: (typeof RESOURCES)["en"];
  }
}
