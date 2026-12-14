import type { Metadata } from "next";
import { Shell } from "../ui";
import { GuidanceAssistant } from "../guidance";
export const metadata: Metadata = { title: "Fraud awareness" };
const lessons = [
  [
    "Unexpected credential requests",
    "Keep passwords, one-time codes, UPI PINs and banking credentials private. Verify unusual requests through contact details you find independently.",
  ],
  [
    "Recruitment offers",
    "Confirm the vacancy and recruiter using the employer’s own website. Examine fee requests, guaranteed-selection claims and pressure to pay quickly.",
  ],
  [
    "Links and QR codes",
    "Read the actual destination or payee before taking action. HTTPS, recognizable logos and polished pages provide limited evidence of legitimacy.",
  ],
  [
    "Pressure and threats",
    "Pause when a message demands immediate action. Contact a trusted person or the organization through an independent channel before responding.",
  ],
  [
    "Documents and screenshots",
    "OCR can miss characters and amounts. Compare extracted text with your original file. A text scan cannot authenticate a signature, company or document.",
  ],
  [
    "Reporting a suspected scam",
    "Use the reporting option in the affected service and independently find your country’s official cybercrime reporting channel. Keep evidence in a secure place and redact sensitive details before sharing it.",
  ],
];
export default function LearnPage() {
  return (
    <Shell active="learn">
      <h1>Fraud awareness</h1>
      <p className="intro">
        Practical guidance available offline with the app. These are educational
        templates.
      </p>
      <div className="learning-grid">
        <GuidanceAssistant />
        {lessons.map(([title, text]) => (
          <article className="card" key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
          </article>
        ))}
      </div>
    </Shell>
  );
}
