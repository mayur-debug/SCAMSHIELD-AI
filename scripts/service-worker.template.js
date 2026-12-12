/* BUILD_CONFIG */
const CORE_CACHE = CONFIG.cachePrefix + "core-" + CONFIG.version;
const TOOL_CACHE = CONFIG.cachePrefix + "tools-" + CONFIG.version;
const MODEL_CACHE = CONFIG.cachePrefix + "models-" + CONFIG.version;
const coreUrls = new Set(
  CONFIG.core.map((path) => new URL(path, self.location.origin).href),
);
const toolUrls = new Set(
  CONFIG.tools.map((path) => new URL(path, self.location.origin).href),
);
let clearing = false;
const modelUrls = new Set(
  CONFIG.models.map((path) => new URL(path, self.location.origin).href),
);
let toolTask = null;
let toolAbort = null;
let modelTask = null;
let modelAbort = null;
const coreAbort = new AbortController();
async function populate(paths, cacheName, signal, progress) {
  const cache = await caches.open(cacheName);
  for (let index = 0; index < paths.length; index++) {
    if (clearing || signal.aborted) throw new Error("Caching cancelled.");
    const url = new URL(paths[index], self.location.origin).href;
    if (!(await cache.match(url))) {
      const response = await fetch(url, {
        cache: "reload",
        signal,
        credentials: "same-origin",
      });
      if (!response.ok)
        throw new Error("An offline asset could not be loaded.");
      if (clearing || signal.aborted) throw new Error("Caching cancelled.");
      await cache.put(url, response);
    }
    if (progress) progress(index + 1, paths.length);
  }
}
let coreTask = Promise.resolve();
self.addEventListener("install", (event) => {
  coreTask = populate(CONFIG.core, CORE_CACHE, coreAbort.signal);
  event.waitUntil(
    coreTask.catch(async (error) => {
      await caches.delete(CORE_CACHE);
      throw error;
    }),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (
          key.startsWith(CONFIG.cachePrefix) &&
          key !== CORE_CACHE &&
          key !== TOOL_CACHE &&
          key !== MODEL_CACHE
        )
          await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin)
    return;
  const key = new URL(url.pathname, self.location.origin).href;
  const name = coreUrls.has(key)
    ? CORE_CACHE
    : toolUrls.has(key)
      ? TOOL_CACHE
      : modelUrls.has(key)
        ? MODEL_CACHE
        : null;
  if (!name || clearing) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(name);
      const cached = await cache.match(key);
      // A synthetic response preserves the request URL, including worker bootstrap
      // parameters, while cache keys retain only the allowlisted static pathname.
      if (cached)
        return new Response(cached.body, {
          status: cached.status,
          statusText: cached.statusText,
          headers: cached.headers,
        });
      const response = await fetch(key, { credentials: "same-origin" });
      if (response.ok && !clearing) await cache.put(key, response.clone());
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      });
    })(),
  );
});
self.addEventListener("message", (event) => {
  const port = event.ports[0];
  if (!port) return;
  event.waitUntil(
    (async () => {
      try {
        if (event.data === "CACHE_TOOLS") {
          if (clearing)
            throw new Error(
              "Offline data was cleared. Reload to prepare again.",
            );
          if (!toolTask) {
            toolAbort = new AbortController();
            toolTask = populate(
              CONFIG.tools,
              TOOL_CACHE,
              toolAbort.signal,
              (done, total) =>
                port.postMessage({
                  progress: "Preparing file tools " + done + " / " + total,
                }),
            ).finally(() => {
              toolTask = null;
            });
          }
          await toolTask;
        }
        if (event.data === "CACHE_MODELS") {
          if (clearing)
            throw new Error(
              "Offline data was cleared. Reload to prepare again.",
            );
          if (!modelTask) {
            modelAbort = new AbortController();
            modelTask = populate(
              CONFIG.models,
              MODEL_CACHE,
              modelAbort.signal,
              (done, total) =>
                port.postMessage({
                  progress: "Preparing ML assets " + done + " / " + total,
                }),
            ).finally(() => {
              modelTask = null;
            });
          }
          await modelTask;
        }
        if (event.data === "CLEAR") {
          clearing = true;
          coreAbort.abort();
          toolAbort?.abort();
          modelAbort?.abort();
          await Promise.allSettled([coreTask, toolTask, modelTask]);
          for (const key of await caches.keys())
            if (key.startsWith(CONFIG.cachePrefix)) await caches.delete(key);
          port.postMessage({ cleared: true });
          return;
        }
        const cache = await caches.open(TOOL_CACHE);
        const toolsReady = (
          await Promise.all(
            CONFIG.tools.map((path) =>
              cache.match(new URL(path, self.location.origin).href),
            ),
          )
        ).every(Boolean);
        const modelCache = await caches.open(MODEL_CACHE);
        const modelsReady = (
          await Promise.all(
            CONFIG.models.map((path) =>
              modelCache.match(new URL(path, self.location.origin).href),
            ),
          )
        ).every(Boolean);
        port.postMessage({
          ready: true,
          toolsReady,
          toolBytes: CONFIG.toolBytes,
          modelsReady,
          modelBytes: CONFIG.modelBytes,
        });
      } catch {
        port.postMessage({
          error: "Offline preparation did not complete. Reconnect and retry.",
        });
      }
    })(),
  );
});
