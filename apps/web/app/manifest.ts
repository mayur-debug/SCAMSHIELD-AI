import type { MetadataRoute } from "next";
import { assetPath } from "../lib/paths";
export const dynamic = "force-static";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ScamShield AI",
    short_name: "ScamShield",
    description: "Private, local digital fraud checks.",
    start_url: assetPath("/dashboard/"),
    scope: assetPath("/"),
    display: "standalone",
    background_color: "#0b1120",
    theme_color: "#0b1120",
    icons: [192, 512].map((size) => ({
      src: assetPath("/icons/icon-" + size + ".png"),
      sizes: size + "x" + size,
      type: "image/png",
      purpose: "any",
    })),
  };
}
