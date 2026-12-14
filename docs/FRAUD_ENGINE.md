# Fraud engine

Current engine 0.7.0 adds Hindi/Gujarati phrase rules, bounded signed rule packs and fixed educational guidance. The Phase 2 English algorithms and weights described below remain the default baseline. `analyze(input, { rulePack })` accepts a validated bounded pack; results add optional `rulePackVersion`, and per-call explicit weights take precedence over pack weights. Common pack/update types and verification functions are exported from the engine package. See [Phase 7 contracts, limits and fixtures](ADVANCED_FEATURES.md).

Phase 2 provides `@scamshield/fraud-engine` version 0.2.0. It accepts English URL, message, email and job-offer requests and returns an `AnalysisResult`. The synchronous library uses bundled resources and targets Node.js 24 and browsers with WHATWG URL, Unicode normalization and secure-context crypto APIs. Phase 3 integrates it with the web scanners and verifies execution in desktop Edge. File scanners apply the engine to reviewed extracted content and attach processing limitations.

## API

```ts
import { analyze, InputValidationError } from "@scamshield/fraud-engine";

try {
  const result = analyze({
    scanType: "email",
    content: "Please share your OTP immediately.",
    sender: "Example Support <support@example.com>",
    replyTo: "reply@example.com",
  });
  // Present the result as text and let the user review its limitations.
} catch (error) {
  if (error instanceof InputValidationError) {
    // Display a message chosen for error.code.
  } else {
    throw error;
  }
}
```

Every request has `scanType` and `content`. Email requests optionally include `sender` and `replyTo`. Unexpected properties, empty values and unsupported scan types are rejected. Each accepted result gets a fresh UUID, UTC timestamp, rule-engine version, method, score, category, indicators, actions and limitations. Original content, mailboxes, URLs and matched snippets are excluded from the result.

Each indicator supplies a fixed explanation, severity and `weight`. The shared summary contract makes weight optional so summaries created before Phase 2 remain valid.

## Processing and limits

The request shape is specified in `resources/schemas/analysis-input.schema.json`. The engine applies procedural URL and mailbox validation in addition to that shape.

| Input                               | Limit                    |
| ----------------------------------- | ------------------------ |
| Text                                | 20,000 UTF-16 code units |
| URL                                 | 8,192 UTF-16 code units  |
| Supplied mailbox field              | 320 UTF-16 code units    |
| Links extracted from a text request | 20 occurrences           |
| Email-like tokens in a job offer    | 20 occurrences           |

Exceeding a request or occurrence limit raises a typed error. The engine avoids silently truncating a request into a lower-scoring result. A malformed embedded link yields a generic unreadable-link indicator and limitation, while a malformed direct URL request is rejected. User input stays in memory for the duration of processing. The caller controls its later lifetime.

### URL features

URL parsing uses the WHATWG `URL` implementation without navigating. Bare hostnames assume HTTPS for parsing and receive an explicit limitation. HTTP(S) schemes are supported. Whitespace, backslashes, malformed host labels and hosts longer than 253 ASCII characters are rejected.

Features cover length, total hostname label count, IP literals including canonicalized numeric IPv4, Punycode, Latin/Greek or Latin/Cyrillic mixing in the supplied hostname, reference shorteners, userinfo, encoding, sensitive query-field names, nested destinations, brand strings and unusual structure.

Hostname comparisons use exact names or a dot-delimited suffix. For example, `paypal.com.evil.example` falls outside the PayPal reference domain. The reference-domain check affects the brand indicator only. Total label counting uses a conservative heuristic and does not resolve the public suffix.

Internationalized hosts are converted by the URL parser. The `xn--` encoding prefix is excluded from the separate hyphen-count heuristic. Mixed-script checks inspect the originally supplied Unicode hostname. An already encoded Punycode label receives the Punycode warning without a claim that its decoded script was inspected.

### English text rules

Text is NFKC-normalized, lowercased and stripped of a small set of zero-width characters. Curly apostrophes are normalized and hyphens become spaces. Sentences are separated at punctuation and line boundaries, then tokenized into ASCII words with simple apostrophes.

Phrase rules match adjacent token sequences. Request rules look for a configured verb followed by a target within the configured word gap. Negation in the preceding four words or the verb-to-target gap suppresses a match. The complete phrase `one time password` is handled by the OTP rule. The account-password rule excludes that same target.

Rules cover sensitive credential requests, urgency, threats, prizes, guaranteed-return claims, payments, identity documents, attachments and remote access. Only HTTP(S) and www-prefixed links are extracted from text. Link indicators are merged into the same result.

Email analysis accepts a practical ASCII mailbox subset, optionally with a display name. Sender/reply-to comparison uses case-folded full mailboxes. Brand checks consider sender display names, local parts and domains. These fields remain user-supplied claims.

Recruitment rules add fee mentions, selection guarantees, brand-bearing recruiter addresses and explicit INR pay thresholds. Amounts above INR 200,000/month, 50,000/week or 10,000/day trigger the initial salary heuristic. These thresholds require evaluation and can match legitimate offers.

## Scoring

Rules, weights, feature settings, explanation templates and actions live in `resources/fraud-rules/english.v1.json`. Its `indicatorOrder` array defines canonical output order for each runtime.

Each unique indicator contributes once across the entire request. Contributions sum to a score capped at 100. A rule repeated in several links therefore contributes once. Indicator severity is a rule annotation. The aggregate category follows these initial heuristic bands.

| Score  | Category  |
| ------ | --------- |
| 0–25   | Low       |
| 26–50  | Moderate  |
| 51–75  | High      |
| 76–100 | Very high |

Callers can override individual weights with `analyze(input, { weights: { "url-http": 8 } })`. IDs are validated and weights must be integers from 0 to 100. Overrides affect the current call and leave severity annotations intact. An override of zero keeps the explanation visible while contributing zero points.

Scores have no statistical calibration. A low score does not guarantee safety. These synthetic tests establish implementation behavior and provide no estimate of real-world detection accuracy.

## Cross-platform contract

The JSON request shape, result schema, rule specification and accepted/rejected fixtures provide the future Kotlin port's contract. Implement the documented normalization, URL features and token rules in Kotlin, then run every shared vector. Expected indicator IDs, integer scores and categories have zero tolerance. UUIDs and timestamps are validated by shape and omitted from parity comparison.

The Kotlin implementation and device parity tests were added in Phase 4. Phase 5 adds `extractModelFeatures`, `modelTaskFor` and `attachModelAssessment` without changing synchronous `analyze` or its rule scores. The numeric feature contract and ONNX input/output fixtures are shared with Python and Kotlin. Hybrid assessments add optional bounded model metadata; the classifier signal remains separate from the rule score. See [ML preprocessing and evaluation](ML_PIPELINE.md).

## Reference-domain provenance

The initial brand names and root domains were checked against their public security pages on December 10, 2026. This is a small heuristic reference list and does not enumerate all domains used by those organizations or their partners. [PayPal Security Center](https://www.paypal.com/us/security), [Microsoft Security](https://www.microsoft.com/en-us/security), [Google Safety Center](https://safety.google/safety/)
