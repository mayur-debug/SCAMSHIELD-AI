"use client";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { assetPath, basePath } from "../lib/paths";
import { clearEvent, useHistory } from "./history-store";

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
}
interface WorkerReply {
  progress?: string;
  error?: string;
  ready?: boolean;
  toolsReady?: boolean;
  toolBytes?: number;
  modelsReady?: boolean;
  modelBytes?: number;
}
const initial = {
  ready: false,
  toolsReady: false,
  toolBytes: 0,
  modelsReady: false,
  modelBytes: 0,
  status: "Preparing offline app…",
};
function message(
  worker: ServiceWorker,
  command: string,
  progress?: (text: string) => void,
): Promise<WorkerReply> {
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timer = setTimeout(() => {
      channel.port1.close();
      reject(new Error("Offline preparation timed out. Reconnect and retry."));
    }, 180000);
    channel.port1.onmessage = (event: MessageEvent<WorkerReply>) => {
      if (event.data.progress) {
        progress?.(event.data.progress);
        return;
      }
      clearTimeout(timer);
      channel.port1.close();
      if (event.data.error) reject(new Error(event.data.error));
      else resolve(event.data);
    };
    worker.postMessage(command, [channel.port2]);
  });
}
const RuntimeContext = createContext({
  ...initial,
  busy: false,
  installAvailable: false,
  prepareTools: async () => {},
  prepareModels: async () => {},
  install: async () => {},
});
export function RuntimeProvider({ children }: { children: ReactNode }) {
  useHistory();
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [installAvailable, setInstallAvailable] = useState(false);
  const installPrompt = useRef<InstallPrompt | null>(null);
  const active = useRef<ServiceWorker | null>(null);
  useEffect(() => {
    let alive = true;
    let cleared = false;
    const onClear = () => {
      cleared = true;
      active.current = null;
      setBusy(false);
      setState({
        ...initial,
        status:
          "Application data cleared. Reload to prepare offline access again.",
      });
    };
    const channel = new BroadcastChannel(clearEvent);
    channel.onmessage = () => window.dispatchEvent(new Event(clearEvent));
    window.addEventListener(clearEvent, onClear);
    const beforeInstall = (event: Event) => {
      event.preventDefault();
      installPrompt.current = event as InstallPrompt;
      setInstallAvailable(true);
    };
    window.addEventListener("beforeinstallprompt", beforeInstall);
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      void navigator.serviceWorker
        .register(assetPath("/sw.js"), {
          scope: assetPath("/"),
          updateViaCache: "none",
        })
        .then(() => navigator.serviceWorker.ready)
        .then(async (registration) => {
          if (!alive || cleared || !registration.active) return;
          active.current = registration.active;
          const reply = await message(registration.active, "STATUS");
          if (alive && !cleared)
            setState({
              ready: true,
              toolsReady: Boolean(reply.toolsReady),
              toolBytes: reply.toolBytes ?? 0,
              modelsReady: Boolean(reply.modelsReady),
              modelBytes: reply.modelBytes ?? 0,
              status: "Offline app ready",
            });
        })
        .catch(() => {
          if (alive && !cleared)
            setState({
              ...initial,
              status:
                "Offline caching is unavailable. Check browser storage or reconnect and reload.",
            });
        });
    } else
      setState({
        ...initial,
        status: "Offline caching is available in production builds.",
      });
    return () => {
      alive = false;
      channel.close();
      window.removeEventListener(clearEvent, onClear);
      window.removeEventListener("beforeinstallprompt", beforeInstall);
    };
  }, []);
  async function prepareTools() {
    if (!active.current) return;
    setBusy(true);
    try {
      const reply = await message(active.current, "CACHE_TOOLS", (status) =>
        setState((previous) => ({ ...previous, status })),
      );
      setState((previous) => ({
        ...previous,
        toolsReady: Boolean(reply.toolsReady),
        status: "Offline file tools ready",
      }));
    } catch (error) {
      setState((previous) => ({
        ...previous,
        status:
          error instanceof Error
            ? error.message
            : "Offline preparation failed.",
      }));
    } finally {
      setBusy(false);
    }
  }
  async function install() {
    await installPrompt.current?.prompt();
    installPrompt.current = null;
    setInstallAvailable(false);
  }
  async function prepareModels() {
    if (!active.current) return;
    setBusy(true);
    try {
      const reply = await message(active.current, "CACHE_MODELS", (status) =>
        setState((previous) => ({ ...previous, status })),
      );
      setState((previous) => ({
        ...previous,
        modelsReady: Boolean(reply.modelsReady),
        status: "Offline ML assets ready",
      }));
    } catch {
      setState((previous) => ({
        ...previous,
        status: "ML preparation did not complete. Reconnect and retry.",
      }));
    } finally {
      setBusy(false);
    }
  }
  return (
    <RuntimeContext.Provider
      value={{
        ...state,
        busy,
        installAvailable,
        prepareTools,
        prepareModels,
        install,
      }}
    >
      {children}
    </RuntimeContext.Provider>
  );
}
export function useRuntime() {
  return useContext(RuntimeContext);
}
function subscribeNetwork(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}
export function OfflineStatus() {
  const online = useSyncExternalStore(
    subscribeNetwork,
    () => navigator.onLine,
    () => true,
  );
  return (
    <span className="network-status" role="status">
      {online ? "Local processing" : "Offline"}
    </span>
  );
}
export async function clearOfflineData() {
  const scope = new URL(assetPath("/"), window.location.origin).href;
  if ("serviceWorker" in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const registration of registrations) {
      if (registration.scope !== scope) continue;
      const worker =
        registration.active ?? registration.waiting ?? registration.installing;
      if (worker) await message(worker, "CLEAR");
      await registration.unregister();
    }
  }
  if ("caches" in window) {
    const prefix = "scamshield-" + encodeURIComponent(basePath || "/") + "-";
    for (const key of await caches.keys())
      if (key.startsWith(prefix)) await caches.delete(key);
  }
}
