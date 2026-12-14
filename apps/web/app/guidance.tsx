"use client";
import { useState, useSyncExternalStore } from "react";
import {
  guidance,
  guidanceContent,
  guidanceTopics,
  languages,
  suggestedTopic,
  type GuidanceTopic,
  type Language,
} from "@scamshield/fraud-engine";
import type { AnalysisResult } from "@scamshield/shared-types";

export const languageKey = "scamshield-guidance-language-v1";
function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener("scamshield-language", listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener("scamshield-language", listener);
  };
}
function snapshot(): Language {
  try {
    const value = localStorage.getItem(languageKey);
    return value === "hi" || value === "gu" ? value : "en";
  } catch {
    return "en";
  }
}
export function useLanguage() {
  return useSyncExternalStore(subscribe, snapshot, () => "en" as Language);
}
export function GuidanceAssistant({ result }: { result?: AnalysisResult }) {
  const language = useLanguage();
  const [topic, setTopic] = useState<GuidanceTopic>(suggestedTopic(result));
  const [status, setStatus] = useState("");
  const labels = guidanceContent(language);
  const card = guidance(language, topic, result);
  return (
    <section
      className="card guidance-assistant"
      aria-label="Offline guidance assistant"
      lang={language}
    >
      <h2>{labels.title}</h2>
      <label htmlFor="guidance-language">
        {labels.languageLabel} / Language
      </label>
      <select
        id="guidance-language"
        value={language}
        onChange={(e) => {
          try {
            localStorage.setItem(languageKey, e.target.value);
            window.dispatchEvent(new Event("scamshield-language"));
            setStatus("");
          } catch {
            setStatus("Language preference could not be saved.");
          }
        }}
      >
        {languages.map((code) => (
          <option value={code} key={code}>
            {guidanceContent(code).name}
          </option>
        ))}
      </select>
      <label htmlFor="guidance-topic">{labels.topicLabel}</label>
      <select
        id="guidance-topic"
        value={topic}
        onChange={(e) => setTopic(e.target.value as GuidanceTopic)}
      >
        {guidanceTopics.map((key) => (
          <option key={key} value={key}>
            {labels.topics[key].title}
          </option>
        ))}
      </select>
      <div role="status" aria-live="polite">
        <h3>{card.title}</h3>
        <h4>{labels.why}</h4>
        <p>{card.why}</p>
        <h4>{labels.verify}</h4>
        <p>{card.verify}</p>
        <h4>{labels.protect}</h4>
        <p>{card.protect}</p>
        {result && (
          <p>
            {card.matchedIndicatorIds.length
              ? card.matchedIndicatorIds.join(" · ")
              : labels.noMatch}
          </p>
        )}
      </div>
      <details>
        <summary>{labels.reportTitle}</summary>
        <p>{card.report}</p>
      </details>
      <p className="hint">{card.disclaimer}</p>
      {status && <p role="status">{status}</p>}
    </section>
  );
}
