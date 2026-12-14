import {
  acceptRelease,
  activeRulePack,
  bundledRulePack,
  initialUpdateState,
  parseUpdateState,
  verifyRuleFile,
} from "@scamshield/fraud-engine";
import trusted from "../../../resources/updates/trusted-keys.v1.json";
import { defaults, storageKey } from "./policy";
import {
  requestSchema,
  trustedSender,
  type Request,
  type Response,
} from "./protocol";
import { Repository } from "./repository";

const ready = chrome.storage.local.setAccessLevel({
  accessLevel: "TRUSTED_CONTEXTS",
});
const repository = new Repository({
  async read() {
    await ready;
    return (await chrome.storage.local.get(storageKey))[storageKey];
  },
  async write(state) {
    await ready;
    await chrome.storage.local.set({ [storageKey]: state });
  },
});
const ruleKey = "scamshield-extension-rules-v1";
async function handle(action: Request): Promise<Response> {
  await ready;
  if (action.type === "reset") {
    const state = defaults();
    await chrome.storage.local.set({
      [storageKey]: state,
      [ruleKey]: initialUpdateState(),
    });
    return { ok: true, state };
  }
  if (action.type.startsWith("rules-")) {
    const raw = (await chrome.storage.local.get(ruleKey))[ruleKey];
    if (JSON.stringify(raw ?? null).length > 129 * 1024)
      throw new Error("Saved rule data exceeds its limit.");
    if (action.type === "rules-get") {
      try {
        const saved = parseUpdateState(raw);
        return {
          ok: true,
          state: defaults(),
          rules: {
            pack: await activeRulePack(saved, trusted.keys),
            sequence: saved.highestSequence,
            status: saved.active
              ? "Verified local update active."
              : "Bundled rules active.",
          },
        };
      } catch {
        return {
          ok: true,
          state: defaults(),
          rules: {
            pack: bundledRulePack,
            sequence: null,
            status:
              "Saved update is invalid or expired. Bundled rules are being used.",
          },
        };
      }
    }
    const saved = parseUpdateState(raw);
    if (action.type === "rules-import") {
      const verified = await verifyRuleFile(action.text, trusted.keys);
      const next = acceptRelease(saved, verified);
      await chrome.storage.local.set({ [ruleKey]: next });
      return {
        ok: true,
        state: defaults(),
        rules: {
          pack: verified.release.pack,
          sequence: next.highestSequence,
          status: "Verified rule update installed.",
        },
      };
    }
    if (action.type === "rules-restore") {
      await chrome.storage.local.set({ [ruleKey]: { ...saved, active: null } });
      return {
        ok: true,
        state: defaults(),
        rules: {
          pack: bundledRulePack,
          sequence: saved.highestSequence,
          status: "Bundled rules restored. Older releases remain blocked.",
        },
      };
    }
  }
  return repository.handle(action);
}
let queue: Promise<unknown> = Promise.resolve();
chrome.runtime.onMessage.addListener(
  (request: unknown, sender, reply: (response: Response) => void) => {
    if (!trustedSender(sender.id, sender.url, chrome.runtime.id)) {
      reply({ ok: false, error: "Request not allowed." });
      return false;
    }
    const parsed = requestSchema.safeParse(request);
    if (!parsed.success) {
      reply({ ok: false, error: "Invalid extension request." });
      return false;
    }
    queue = queue
      .then(() => handle(parsed.data))
      .then(reply)
      .catch(() => {
        reply({
          ok: false,
          error:
            "The rule file was rejected or local storage could not be updated. Check signature, compatibility, dates and sequence. No change was confirmed.",
        });
      });
    return true;
  },
);
