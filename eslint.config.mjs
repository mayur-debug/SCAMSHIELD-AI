import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypes from "eslint-config-next/typescript";
export default defineConfig([
  ...nextVitals,
  ...nextTypes,
  { settings: { next: { rootDir: "apps/web/" } } },
  globalIgnores([
    ".toolchains/**",
    "ai/.venv/**",
    "ai/data/**",
    "ai/runs/**",
    "apps/android/**/build/**",
    "apps/android/.gradle/**",
    "**/.next/**",
    "**/out/**",
    "**/next-env.d.ts",
    "apps/web/public/vendor/**",
    "apps/web/public/models/**",
    "playwright-report/**",
    "test-results/**",
    "apps/browser-extension/dist/**",
  ]),
]);
