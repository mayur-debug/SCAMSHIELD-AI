import type { Metadata } from "next";
import { Shell } from "../ui";
import { LocalDashboard } from "../local-dashboard";
export const metadata: Metadata = { title: "Personal analytics" };
export default function AnalyticsPage() {
  return (
    <Shell active="analytics">
      <h1>Personal analytics</h1>
      <LocalDashboard analytics />
    </Shell>
  );
}
