import type { Metadata } from "next";
import { Shell } from "../ui";
import { PrivacyClient } from "./privacy-client";
export const metadata: Metadata = { title: "Privacy settings" };
export default function PrivacyPage() {
  return (
    <Shell active="privacy">
      <h1>Privacy settings</h1>
      <PrivacyClient />
    </Shell>
  );
}
