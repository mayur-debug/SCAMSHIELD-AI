import type { Metadata } from "next";
import { Shell } from "../ui";
import { LocalDashboard } from "../local-dashboard";
export const metadata: Metadata = { title: "Dashboard" };
export default function Dashboard() {
  return (
    <Shell active="dashboard">
      <h1>Dashboard</h1>
      <LocalDashboard />
    </Shell>
  );
}
