import type { NextConfig } from "next";
const basePath = process.env.SCAMSHIELD_BASE_PATH ?? "";
const config: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  poweredByHeader: false,
  transpilePackages: ["@scamshield/shared-types", "@scamshield/fraud-engine"],
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};
export default config;
