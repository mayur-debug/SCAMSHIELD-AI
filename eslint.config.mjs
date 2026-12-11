import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypes from "eslint-config-next/typescript";
export default defineConfig([
  ...nextVitals,
  ...nextTypes,
  { settings: { next: { rootDir: "apps/web/" } } },
  globalIgnores([
    ".toolchains/**",
    "apps/android/**/build/**",
    "apps/android/.gradle/**",
    "**/.next/**",
    "**/out/**",
    "**/next-env.d.ts",
    "apps/web/public/vendor/**",
    "playwright-report/**",
    "test-results/**",
  ]),
]);
