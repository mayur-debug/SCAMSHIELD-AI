import { z } from "zod";
import {
  preferencesSchema,
  summarySchema,
  maxImportBytes,
  type ExtensionState,
} from "./policy";

export const requestSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("get") }),
  z.strictObject({
    type: z.literal("preferences"),
    patch: preferencesSchema.partial(),
  }),
  z.strictObject({ type: z.literal("save"), summary: summarySchema }),
  z.strictObject({
    type: z.literal("import"),
    text: z.string().max(maxImportBytes),
  }),
  z.strictObject({ type: z.literal("delete"), id: z.string().max(36) }),
  z.strictObject({ type: z.literal("clear") }),
  z.strictObject({ type: z.literal("reset") }),
]);
export type Request = z.infer<typeof requestSchema>;
export type Response =
  { ok: true; state: ExtensionState } | { ok: false; error: string };
export function trustedSender(
  id: string | undefined,
  url: string | undefined,
  ownId: string,
) {
  return (
    id === ownId &&
    ["popup.html", "options.html"].some(
      (page) => url === `chrome-extension://${ownId}/${page}`,
    )
  );
}
