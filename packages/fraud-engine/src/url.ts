import { InputValidationError } from "./input";
import { rules, limits, type RuleId } from "./specification";

export interface UrlAssessment {
  indicatorIds: RuleId[];
  assumedScheme: boolean;
}

export function isReferenceDomain(host: string, domains: string[]): boolean {
  return domains.some(
    (domain) => host === domain || host.endsWith("." + domain),
  );
}

export function resemblesBrand(host: string, claimedName = ""): boolean {
  const labels = host.split(/[.-]/u);
  const lookalikes: Record<string, string> = rules.urlFeatures.asciiLookalikes;
  const candidates = labels.map((label) =>
    Array.from(label, (character) => lookalikes[character] ?? character).join(
      "",
    ),
  );
  return rules.urlFeatures.brands.some(
    (brand) =>
      !isReferenceDomain(host, brand.domains) &&
      (candidates.some((label) => label.includes(brand.name)) ||
        claimedName.includes(brand.name)),
  );
}

export function assessUrl(value: string): UrlAssessment {
  if (value.length > limits.urlCharacters)
    throw new InputValidationError("INPUT_TOO_LONG");
  const raw = value.trim();
  if (!raw || /[\s\u0000-\u001f\u007f-\u009f\\]/u.test(raw))
    throw new InputValidationError("INVALID_URL");
  const scheme = /^([a-z][a-z0-9+.-]*):/iu.exec(raw)?.[1]?.toLowerCase();
  const bareHostWithPort =
    /^(?:[^/:?#]+\.[^/:?#]+|localhost|\[[^\]]+\]):\d+(?:[/?#]|$)/iu.test(raw);
  if (scheme && !bareHostWithPort && scheme !== "http" && scheme !== "https") {
    throw new InputValidationError("UNSUPPORTED_SCHEME");
  }
  const hasScheme = /^https?:\/\//iu.test(raw);
  const destination = hasScheme ? raw.slice(raw.indexOf("://") + 3) : raw;
  if (/^[/?#]/u.test(destination))
    throw new InputValidationError("INVALID_URL");
  if (scheme && !bareHostWithPort && !hasScheme)
    throw new InputValidationError("INVALID_URL");
  let url: URL;
  try {
    url = new URL(hasScheme ? raw : "https://" + raw);
  } catch {
    throw new InputValidationError("INVALID_URL");
  }
  const host = url.hostname.toLowerCase().replace(/\.$/u, "");
  const ipHost = /^\d+\.\d+\.\d+\.\d+$/u.test(host) || host.includes(":");
  if (
    !host ||
    host.length > 253 ||
    (!ipHost &&
      host
        .split(".")
        .some(
          (label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/u.test(label),
        ))
  ) {
    throw new InputValidationError("INVALID_URL");
  }
  const authority = raw.replace(/^https?:\/\//iu, "").split(/[/?#]/u)[0] ?? "";
  const originalHost = authority
    .slice(authority.lastIndexOf("@") + 1)
    .replace(/:\d+$/u, "");
  const mixedScript =
    /\p{Script=Latin}/u.test(originalHost) &&
    /[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(originalHost);
  const queryEntries = Array.from(url.searchParams.entries());
  const sensitiveQuery = queryEntries.some(([key]) =>
    rules.urlFeatures.sensitiveQueryKeys.includes(
      key
        .normalize("NFKC")
        .toLowerCase()
        .replace(/[^a-z0-9]/gu, ""),
    ),
  );
  const nestedDestination = queryEntries.some(([, entry]) =>
    /^https?:\/\//iu.test(entry.trim()),
  );
  const ids: RuleId[] = [];
  const checks: Array<[RuleId, boolean]> = [
    ["url-http", url.protocol === "http:"],
    ["url-long", raw.length > rules.urlFeatures.longUrlCharacters],
    [
      "url-many-labels",
      !ipHost && host.split(".").length >= rules.urlFeatures.manyHostLabels,
    ],
    ["url-ip-host", ipHost],
    ["url-punycode", host.split(".").some((label) => label.startsWith("xn--"))],
    ["url-mixed-script", mixedScript],
    ["url-shortener", isReferenceDomain(host, rules.urlFeatures.shorteners)],
    ["url-userinfo", Boolean(url.username || url.password)],
    [
      "url-encoded",
      (raw.match(/%[a-f0-9]{2}/giu)?.length ?? 0) >= 4 ||
        /%(?:25|2f|40|3a|5c)/iu.test(raw),
    ],
    ["url-sensitive-query", sensitiveQuery],
    ["url-nested-destination", nestedDestination],
    ["url-brand-lookalike", resemblesBrand(host)],
    [
      "url-structure",
      (host
        .split(".")
        .filter((label) => !label.startsWith("xn--"))
        .join(".")
        .match(/-/gu)?.length ?? 0) >= rules.urlFeatures.manyHyphens ||
        Boolean(url.port && url.port !== "80" && url.port !== "443"),
    ],
  ];
  for (const [id, matched] of checks) if (matched) ids.push(id);
  return { indicatorIds: ids, assumedScheme: !hasScheme };
}
