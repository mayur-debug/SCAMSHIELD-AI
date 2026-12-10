import type { Metadata } from "next";
import { engineVersion } from "@scamshield/fraud-engine";
import { Shell } from "../ui";
export const metadata: Metadata = { title: "About" };
export default function AboutPage() {
  return (
    <Shell active="about">
      <h1>About ScamShield AI</h1>
      <div className="card">
        <h2>Detect Scams. Protect Privacy. Stay Secure.</h2>
        <p>
          ScamShield AI helps you recognize warning signals in suspicious
          digital content using local, explainable rules.
        </p>
        <p>
          Engine {engineVersion} uses English rules and heuristic scores. Its
          current results have no statistical calibration or measured detection
          accuracy.
        </p>
        <p>
          Low risk does not guarantee safety. High scores describe matched
          signals and cannot establish that content is fraudulent.
        </p>
        <p>
          The web app uses local browser storage and optional summary history.
          Native Android, browser extension, trained models and multilingual
          evaluation are scheduled for later phases.
        </p>
      </div>
    </Shell>
  );
}
