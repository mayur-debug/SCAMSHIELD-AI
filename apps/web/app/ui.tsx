import Link from "next/link";
import {
  ArrowRight,
  LayoutDashboard,
  ShieldCheck,
  History,
  ChartColumn,
  BookOpen,
  Settings,
  Info,
} from "lucide-react";
import { scanTypes } from "@scamshield/shared-types";
import { scanners } from "./catalog";
import { ThemeToggle } from "./theme";
import { OfflineStatus } from "./runtime";

export function Header() {
  return (
    <header className="topbar">
      <div className="container topbar-inner">
        <Link href="/" className="brand">
          <span className="brand-icon">
            <ShieldCheck size={21} aria-hidden="true" />
          </span>
          <span>
            ScamShield <b>AI</b>
          </span>
        </Link>
        <nav aria-label="Main navigation">
          <OfflineStatus />
          <Link href="/dashboard">Dashboard</Link>
          <ThemeToggle />
        </nav>
      </div>
    </header>
  );
}
export function Shell({
  children,
  active,
}: {
  children: React.ReactNode;
  active?: string;
}) {
  return (
    <>
      <Header />
      <div className="container workspace">
        <aside className="sidebar" aria-label="Workspace navigation panel">
          <nav aria-label="Workspace navigation">
            <Link
              href="/dashboard"
              aria-current={active === "dashboard" ? "page" : undefined}
            >
              <LayoutDashboard size={17} aria-hidden="true" /> Overview
            </Link>
            <p>Scanners</p>
            {scanTypes.map((type) => {
              const { title, icon: Icon } = scanners[type];
              return (
                <Link
                  key={type}
                  href={`/scan/${type}`}
                  aria-current={active === type ? "page" : undefined}
                >
                  <Icon size={17} aria-hidden="true" /> {title}
                </Link>
              );
            })}
            <p>Your workspace</p>
            {[
              { path: "history", title: "History", icon: History },
              { path: "analytics", title: "Analytics", icon: ChartColumn },
              { path: "learn", title: "Fraud awareness", icon: BookOpen },
              { path: "privacy", title: "Privacy settings", icon: Settings },
              { path: "about", title: "About", icon: Info },
            ].map(({ path, title, icon: Icon }) => (
              <Link
                key={path}
                href={"/" + path}
                aria-current={active === path ? "page" : undefined}
              >
                <Icon size={17} aria-hidden="true" />
                {title}
              </Link>
            ))}
          </nav>
        </aside>
        <main id="main" className="workspace-main">
          {children}
        </main>
      </div>
    </>
  );
}
export function ScanCards() {
  return (
    <div className="scan-grid">
      {scanTypes.map((type) => {
        const { title, description, icon: Icon } = scanners[type];
        return (
          <Link key={type} href={`/scan/${type}`} className="card scan-card">
            <div className="card-top">
              <span className="tile">
                <Icon size={20} aria-hidden="true" />
              </span>
              <ArrowRight size={17} aria-hidden="true" />
            </div>
            <h3>{title}</h3>
            <p>{description}</p>
          </Link>
        );
      })}
    </div>
  );
}
