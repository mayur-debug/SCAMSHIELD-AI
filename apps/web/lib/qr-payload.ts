export interface QrPayload {
  kind: "url" | "payment" | "text";
  fields: Array<[string, string]>;
  limitations: string[];
}
export function inspectQr(content: string): QrPayload {
  if (!content.trim() || content.length > 8192)
    throw new Error("The QR payload is empty or exceeds 8192 characters.");
  if (/^https?:\/\//iu.test(content) || /^www\./iu.test(content))
    return { kind: "url", fields: [], limitations: [] };
  if (/^upi:/iu.test(content)) {
    let url: URL;
    try {
      url = new URL(content);
    } catch {
      throw new Error("The UPI payload is malformed.");
    }
    if (
      url.hostname.toLowerCase() !== "pay" ||
      (url.pathname && url.pathname !== "/")
    )
      throw new Error("Only UPI payment-request payloads are supported.");
    const fields: Array<[string, string]> = [
      ["Payee address", url.searchParams.get("pa") ?? "Missing"],
      ["Payee name", url.searchParams.get("pn") ?? "Not supplied"],
      ["Requested amount", url.searchParams.get("am") ?? "Not supplied"],
      ["Currency", url.searchParams.get("cu") ?? "Not supplied"],
    ];
    return {
      kind: "payment",
      fields,
      limitations: [
        "This QR contains a UPI payment request. The recipient, amount and authenticity have not been verified.",
      ],
    };
  }
  return {
    kind: "text",
    fields: [],
    limitations: [
      "QR schemes other than HTTP(S) and UPI are treated as plain text.",
    ],
  };
}
