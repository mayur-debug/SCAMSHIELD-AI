import { storageKey } from "./policy";
import { trustedSender, type Response } from "./protocol";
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
chrome.runtime.onMessage.addListener(
  (request: unknown, sender, reply: (response: Response) => void) => {
    if (!trustedSender(sender.id, sender.url, chrome.runtime.id)) {
      reply({ ok: false, error: "Request not allowed." });
      return false;
    }
    void repository.handle(request).then(reply);
    return true;
  },
);
