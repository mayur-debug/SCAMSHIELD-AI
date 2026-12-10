import Link from "next/link";
import {
  ArrowRight,
  Fingerprint,
  HardDrive,
  ScanLine,
  ShieldCheck,
} from "lucide-react";
import { Header } from "./ui";

export default function Landing() {
  return (
    <>
      <Header />
      <main id="main" className="container">
        <section className="hero">
          <div className="hero-copy">
            <p className="eyebrow">
              <span /> Privacy-first fraud prevention
            </p>
            <h1>
              Detect Scams.
              <br />
              <em>Protect Privacy.</em>
              <br />
              Stay Secure.
            </h1>
            <p>
              Check suspicious links, messages and documents using local,
              explainable rules. Keep your content on your device.
            </p>
            <Link className="primary" href="/dashboard">
              Open dashboard <ArrowRight size={17} aria-hidden="true" />
            </Link>
            <p className="phase-note">
              English rule-based analysis · No account required
            </p>
          </div>
          <div className="hero-visual" aria-hidden="true">
            <div className="orbit outer" />
            <div className="orbit middle" />
            <div className="orbit inner" />
            <span className="signal first" />
            <span className="signal second" />
            <div className="hero-shield">
              <ShieldCheck strokeWidth={1.25} size={126} />
            </div>
          </div>
        </section>
        <section className="principles" aria-label="Design principles">
          <article className="card">
            <Fingerprint size={23} aria-hidden="true" />
            <h2>Privacy by design</h2>
            <p>
              Choose what to scan. Optional history stores minimal summaries on
              your own browser.
            </p>
          </article>
          <article className="card">
            <HardDrive size={23} aria-hidden="true" />
            <h2>Built for local processing</h2>
            <p>
              Analyze content on your device. Prepare the app and file tools
              once for offline access.
            </p>
          </article>
          <article className="card">
            <ScanLine size={23} aria-hidden="true" />
            <h2>Explainable warnings</h2>
            <p>
              Review the signals behind each heuristic score and the precautions
              they suggest.
            </p>
          </article>
        </section>
      </main>
      <footer className="container footer">
        ScamShield AI <span>Local, rule-based analysis</span>
      </footer>
    </>
  );
}
