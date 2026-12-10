import type { Metadata } from "next";
import { Shell } from "../ui";
import { HistoryClient } from "./history-client";
export const metadata: Metadata = { title: "Scan history" };
export default function HistoryPage() {
  return (
    <Shell active="history">
      <h1>Scan history</h1>
      <HistoryClient />
    </Shell>
  );
}
