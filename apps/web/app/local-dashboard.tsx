"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { scanTypes } from "@scamshield/shared-types";
import { engineVersion } from "@scamshield/fraud-engine";
import { useHistory } from "./history-store";
import { ScanCards } from "./ui";
import { scanners } from "./catalog";
import { riskLabels } from "./result";
import { useRuntime } from "./runtime";

export function LocalDashboard({ analytics = false }: { analytics?: boolean }) {
  const history = useHistory();
  const runtime = useRuntime();
  const [days, setDays] = useState("all");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const cutoff = days === "all" ? 0 : now - Number(days) * 86400000;
  const scans = history.scans.filter(
    (scan) => Date.parse(scan.analyzedAt) >= cutoff,
  );
  const risks = (["low", "moderate", "high", "very-high"] as const).map(
    (category) => ({
      name: riskLabels[category],
      count: scans.filter((scan) => scan.category === category).length,
      color: {
        low: "#4ade80",
        moderate: "#fbbf24",
        high: "#fb7185",
        "very-high": "#f87171",
      }[category],
    }),
  );
  const categories = scanTypes.map((type) => ({
    name: scanners[type].title,
    count: scans.filter((scan) => scan.scanType === type).length,
  }));
  return (
    <>
      <p className="intro">
        Your saved scan summaries on this browser.{" "}
        {history.enabled ? "History is enabled." : "History is off."}
      </p>
      {history.error && (
        <p role="alert" className="error">
          {history.error}
        </p>
      )}
      {analytics && (
        <label className="inline-label">
          Show summaries from{" "}
          <select
            value={days}
            onChange={(event) => setDays(event.target.value)}
          >
            <option value="all">All retained history</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
          </select>
        </label>
      )}
      <div className="stats">
        <article className="card stat">
          <h2>Saved scans</h2>
          <strong>{scans.length}</strong>
          <p>Within your retention period.</p>
        </article>
        <article className="card stat">
          <h2>High-risk scans</h2>
          <strong>{scans.filter((scan) => scan.score >= 51).length}</strong>
          <p>Scores of 51–100.</p>
        </article>
        <article className="card stat">
          <h2>Detection engine</h2>
          <strong>{engineVersion}</strong>
          <p>English rules · local processing</p>
        </article>
      </div>
      {!analytics && (
        <section className="scanner-section">
          <h2>Quick scan</h2>
          <p>Choose the content you want to check.</p>
          <ScanCards />
        </section>
      )}
      <div className="chart-grid">
        <section className="card">
          <h2>Risk distribution</h2>
          {scans.length ? (
            <div className="chart" aria-hidden="true">
              <ResponsiveContainer width="100%" height={220} minWidth={0}>
                <BarChart data={risks} accessibilityLayer={false}>
                  <XAxis
                    dataKey="name"
                    stroke="var(--muted)"
                    tick={{ fontSize: 12 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    stroke="var(--muted)"
                    width={25}
                  />
                  <Tooltip
                    contentStyle={{
                      background: "var(--panel)",
                      borderColor: "var(--line)",
                      color: "var(--text)",
                    }}
                  />
                  <Bar dataKey="count" name="Saved scans">
                    {risks.map((risk) => (
                      <Cell key={risk.name} fill={risk.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p>Saved scans will appear here after you enable history.</p>
          )}
          <table>
            <caption className="sr-only">Saved scans by risk category</caption>
            <tbody>
              {risks.map((risk) => (
                <tr key={risk.name}>
                  <th scope="row">{risk.name}</th>
                  <td>{risk.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="card">
          <h2>Scan categories</h2>
          <table>
            <caption className="sr-only">Saved scans by scanner</caption>
            <tbody>
              {categories.map((category) => (
                <tr key={category.name}>
                  <th scope="row">{category.name}</th>
                  <td>{category.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      {!analytics && (
        <section className="card">
          <div className="section-heading">
            <h2>Recent saved scans</h2>
            <Link href="/history">View history</Link>
          </div>
          {scans.length ? (
            <ul className="recent-list">
              {scans.slice(0, 5).map((scan) => (
                <li key={scan.id}>
                  <span>
                    {scanners[scan.scanType].title}
                    <small>{new Date(scan.analyzedAt).toLocaleString()}</small>
                  </span>
                  <span className={"risk-label risk-" + scan.category}>
                    {riskLabels[scan.category]} · {scan.score}/100
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p>
              Your history is empty. Enable summary storage in{" "}
              <Link href="/privacy">Privacy settings</Link> to populate this
              dashboard.
            </p>
          )}
        </section>
      )}
      <aside className="privacy card" aria-labelledby="prevention-tip">
        <div>
          <h2 id="prevention-tip">
            Pause before sharing sensitive information
          </h2>
          <p>
            Verify unexpected requests using independently found contact
            details. Keep passwords, one-time codes and banking credentials
            private.
          </p>
          <p>{runtime.status}</p>
        </div>
      </aside>
    </>
  );
}
