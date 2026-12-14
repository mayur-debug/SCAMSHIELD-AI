import {
  acceptRelease,
  activeRulePack,
  bundledRulePack,
  initialUpdateState,
  maxRuleFileBytes,
  parseUpdateState,
  verifyRuleFile,
  type UpdateState,
} from "@scamshield/fraud-engine";
import trusted from "../../../resources/updates/trusted-keys.v1.json";

export const rulesKey = "scamshield-rule-updates-v1";
export const rulesChanged = "scamshield-rules-changed";
function read(): UpdateState {
  const raw = localStorage.getItem(rulesKey);
  if (raw === null) return initialUpdateState();
  if (raw.length > maxRuleFileBytes + 1024)
    throw new Error("Saved rule data exceeds its limit.");
  return parseUpdateState(JSON.parse(raw));
}
async function locked<T>(work: () => Promise<T>): Promise<T> {
  if (!navigator.locks)
    throw new Error("Rule changes require browser Web Locks support.");
  return navigator.locks.request(rulesKey, work);
}
export async function loadRules() {
  try {
    const state = read();
    return {
      pack: await activeRulePack(state, trusted.keys),
      status: state.active
        ? "Verified local update active."
        : "Bundled rules active.",
      sequence: state.highestSequence,
    };
  } catch {
    return {
      pack: bundledRulePack,
      status:
        "Saved rule update is invalid or expired. Bundled rules are being used.",
      sequence: null,
    };
  }
}
export async function importRules(raw: string) {
  if (new TextEncoder().encode(raw).length > maxRuleFileBytes)
    throw new Error("Rule files must be at most 128 KiB.");
  return locked(async () => {
    const verified = await verifyRuleFile(raw, trusted.keys);
    const next = acceptRelease(read(), verified);
    localStorage.setItem(rulesKey, JSON.stringify(next));
    window.dispatchEvent(new Event(rulesChanged));
    return verified.release.pack.version;
  });
}
export async function restoreBundledRules() {
  await locked(async () => {
    const state = read();
    localStorage.setItem(rulesKey, JSON.stringify({ ...state, active: null }));
    window.dispatchEvent(new Event(rulesChanged));
  });
}
export async function clearRulesData() {
  await locked(async () => {
    localStorage.removeItem(rulesKey);
    window.dispatchEvent(new Event(rulesChanged));
  });
}
