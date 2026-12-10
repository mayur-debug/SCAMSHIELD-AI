import { limits } from "./specification";

export type DetectionInput =
  | { scanType: "url"; content: string }
  | { scanType: "message" | "job-offer"; content: string }
  | { scanType: "email"; content: string; sender?: string; replyTo?: string };

export class InputValidationError extends Error {
  constructor(
    public readonly code:
      | "INVALID_INPUT"
      | "INPUT_TOO_LONG"
      | "INVALID_URL"
      | "UNSUPPORTED_SCHEME"
      | "INVALID_EMAIL"
      | "TOO_MANY_LINKS"
      | "TOO_MANY_MAILBOXES"
      | "INVALID_WEIGHTS",
  ) {
    super(
      {
        INVALID_INPUT:
          "Provide a supported scan type and nonempty text with only the documented fields.",
        INPUT_TOO_LONG: "The submitted input exceeds an analysis limit.",
        INVALID_URL:
          "Provide a valid HTTP or HTTPS URL or a bare hostname without whitespace or backslashes.",
        UNSUPPORTED_SCHEME: "Only HTTP and HTTPS destinations are supported.",
        INVALID_EMAIL:
          "Provide one ASCII mailbox, optionally with a display name, for each email field.",
        TOO_MANY_LINKS:
          "The text contains more links than this analysis supports.",
        TOO_MANY_MAILBOXES:
          "The text contains more email addresses than this analysis supports.",
        INVALID_WEIGHTS:
          "Weights must use known indicator IDs and integer values from 0 through 100.",
      }[code],
    );
    this.name = "InputValidationError";
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype ||
      Object.getPrototypeOf(value) === null)
  );
}

export function parseInput(value: unknown): DetectionInput {
  if (!isRecord(value)) throw new InputValidationError("INVALID_INPUT");
  if (!Object.hasOwn(value, "scanType") || !Object.hasOwn(value, "content"))
    throw new InputValidationError("INVALID_INPUT");
  const { scanType, content } = value;
  if (
    scanType !== "url" &&
    scanType !== "message" &&
    scanType !== "email" &&
    scanType !== "job-offer"
  ) {
    throw new InputValidationError("INVALID_INPUT");
  }
  const allowed =
    scanType === "email"
      ? ["scanType", "content", "sender", "replyTo"]
      : ["scanType", "content"];
  if (
    Object.keys(value).some((key) => !allowed.includes(key)) ||
    typeof content !== "string"
  ) {
    throw new InputValidationError("INVALID_INPUT");
  }
  if (
    content.length >
    (scanType === "url" ? limits.urlCharacters : limits.textCharacters)
  ) {
    throw new InputValidationError("INPUT_TOO_LONG");
  }
  if (!content.trim()) throw new InputValidationError("INVALID_INPUT");
  if (scanType !== "email") return { scanType, content };
  for (const field of ["sender", "replyTo"]) {
    if (
      Object.hasOwn(value, field) &&
      (typeof value[field] !== "string" ||
        value[field].length > limits.emailCharacters ||
        !value[field].trim())
    ) {
      throw new InputValidationError("INVALID_EMAIL");
    }
  }
  return {
    scanType,
    content,
    ...(typeof value.sender === "string" ? { sender: value.sender } : {}),
    ...(typeof value.replyTo === "string" ? { replyTo: value.replyTo } : {}),
  };
}

export function parseMailbox(value: string): {
  address: string;
  domain: string;
  displayName: string;
} {
  if (
    value.length > limits.emailCharacters ||
    /[\u0000-\u001f\u007f-\u009f]/u.test(value)
  ) {
    throw new InputValidationError("INVALID_EMAIL");
  }
  const trimmed = value.trim();
  const display = /^([^<>]*)<([^<>]+)>$/u.exec(trimmed);
  const address = (display?.[2] ?? trimmed).trim().toLowerCase();
  const match =
    /^([a-z0-9.!#$%&'*+\/=?^_`{|}~-]+)@([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)$/iu.exec(
      address,
    );
  const local = match?.[1];
  const domain = match?.[2];
  if (
    !local ||
    !domain ||
    local.length > 64 ||
    domain.length > 253 ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..") ||
    !domain.includes(".") ||
    domain
      .split(".")
      .some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/iu.test(label))
  ) {
    throw new InputValidationError("INVALID_EMAIL");
  }
  return {
    address,
    domain,
    displayName: display?.[1]?.trim().toLowerCase() ?? "",
  };
}
