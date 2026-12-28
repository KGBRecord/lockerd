// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any; // server JSON, narrowed where it is used
type Result = { status: number; data: Json };

// The host page does the HTTP call, so cookies and file uploads stay in the browser.
export function call(name: "api" | "post" | "resetPhoto" | "avatar" | "confirm" | "listen" | "unlisten" | "warm", data: unknown): Promise<Json> {
  "background only";
  return new Promise((done) =>
    NativeModules.bridge.call(name, data, (result: Json) => {
      if (name === "post" || name === "avatar") forget(); // uploads change what the lists show
      done(result);
    }),
  );
}

async function request(path: string, body?: unknown): Promise<Json> {
  "background only";
  const result = (await call("api", { path, body })) as Result;
  if (result.status >= 400) throw Object.assign(new Error(result.data?.error ?? `HTTP ${result.status}`), { status: result.status });
  return result.data;
}

// Reads the screens need, fetched ahead so a tab opens with its data.
const PRELOAD = ["/api/me", "/api/friends", "/api/moments", "/api/chat/conversations", "/api/chat/reactions", "/api/moments/note-types", "/api/device"];
const cache = new Map<string, Promise<Json>>();
let refreshed = 0;

export function forget() {
  "background only";
  cache.clear();
  refreshed = 0;
}

function keep(path: string) {
  "background only";
  const job = request(path);
  cache.set(path, job);
  job.catch(() => cache.get(path) === job && cache.delete(path));
  return job;
}

export async function api(path: string, body?: unknown): Promise<Json> {
  "background only";
  if (body !== undefined) {
    const result = await request(path, body);
    forget();
    return result;
  }
  const key = path.replace(/\?$/, "");
  if (!PRELOAD.includes(key)) return request(path);
  return cache.get(key) ?? keep(key);
}

// Called on login and on tab changes, never on a timer: that would keep an idle session alive.
// Old answers stay in place until the new ones arrive.
export function preload() {
  "background only";
  if (Date.now() - refreshed < 60_000) return;
  refreshed = Date.now();
  for (const path of PRELOAD) {
    const old = cache.get(path);
    if (!old) {
      keep(path).then(warm, () => {});
      continue;
    }
    request(path).then((data) => {
      if (cache.get(path) !== old) return; // changed by a write meanwhile
      cache.set(path, Promise.resolve(data));
      warm(data);
    }, () => {});
  }
}

// Lets the browser fetch pictures before a screen shows them.
function warm(data: Json) {
  "background only";
  const urls = JSON.stringify(data ?? null).match(/https:\/\/[^"\\]*(firebasestorage|cdn\.locketcamera)[^"\\]*/g);
  if (urls) call("warm", [...new Set(urls)].filter((u) => !/\.(mp4|mov|webm)/i.test(u)).slice(0, 60));
}

// Conversation messages: show the last copy at once while the fresh one loads.
const threads = new Map<string, Json>();
export const lastThread = (key: string): Json => threads.get(key);
export const saveThread = (key: string, list: Json) => void threads.set(key, list);
export const forgetThreads = () => threads.clear();
