// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any; // server JSON, narrowed where it is used
type Result = { status: number; data: Json };

// The host page does the HTTP call, so cookies and file uploads stay in the browser.
export function call(name: "api" | "post" | "resetPhoto" | "avatar" | "confirm" | "listen" | "unlisten" | "warm" | "account" | "lang" | "save" | "load" | "store" | "reload" | "look", data: unknown): Promise<Json> {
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

// Every read is kept in memory, so a tap shows what was already fetched.
const cache = new Map<string, Promise<Json>>();
const threads = new Map<string, Json>(); // chat messages: shown at once, then reloaded
let refreshed = 0;
let detailed = 0;
let generation = 0;

export const lastThread = (key: string): Json => threads.get(key);
export const saveThread = (key: string, list: Json) => void threads.set(key, list);

export function forget() {
  "background only";
  generation++;
  cache.clear();
  refreshed = 0;
  detailed = 0;
}
export function forgetAll() {
  "background only";
  forget();
  threads.clear();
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
    // A chat write changes only the chat list. Refetching every tab here made sending slow.
    if (path.startsWith("/api/chat/")) {
      cache.delete("/api/chat/conversations");
      return result;
    }
    if (path === "/api/moments/overlay" || path === "/api/update-check") return result; // changes nothing
    forget();
    if (path !== "/api/logout" && path !== "/api/login") preload();
    return result;
  }
  const key = path.replace(/\?$/, "");
  if (key.startsWith("/api/chat/messages")) return request(key);
  return cache.get(key) ?? keep(key);
}

// Fetch again but keep answering with the old copy until the new one arrives.
async function refresh(path: string): Promise<Json> {
  "background only";
  const old = cache.get(path);
  if (!old) return keep(path);
  const data = await request(path);
  if (cache.get(path) === old) cache.set(path, Promise.resolve(data));
  return data;
}

// Lets the browser fetch pictures before a screen shows them.
function warm(data: Json) {
  "background only";
  const urls = JSON.stringify(data ?? null).match(/https:\/\/[^"\\]*(firebasestorage|cdn\.locketcamera)[^"\\]*/g);
  if (urls) call("warm", [...new Set(urls)].filter((u) => !/\.(mp4|mov|webm)/i.test(u)).slice(0, 60));
}

const LISTS = [
  "/api/me", "/api/friends", "/api/moments", "/api/chat/conversations", "/api/chat/reactions",
  "/api/moments/note-types", "/api/device", "/api/moments/latest",
  "/api/moments/filters", "/api/moments/rollcall", "/api/friends/suggestions", "/api/friends/groups",
];

// Called after login, after a write and on tab changes, never on a timer: that would keep an
// idle session alive.
export function preload() {
  "background only";
  if (Date.now() - refreshed < 60_000) return;
  refreshed = Date.now();
  fill(generation).catch(() => {});
}

async function fill(started: number) {
  "background only";
  const lists = new Map<string, Json>();
  const get = async (path: string) => {
    if (started !== generation) return; // logged out or changed meanwhile
    try {
      const data = await refresh(path);
      lists.set(path, data);
      warm(data);
    } catch {
      // the screen asks again and shows the error
    }
  };
  await Promise.all(LISTS.map(get));
  if (started !== generation) return;

  // What a tap inside a tab would ask for. Many requests, so only every ten minutes.
  if (Date.now() - detailed < 600_000) return;
  detailed = Date.now();
  const me: string = lists.get("/api/me")?.uid ?? "";
  const friends: Json[] = lists.get("/api/friends")?.friends ?? [];
  const history = lists.get("/api/moments");
  const jobs: (() => Promise<void>)[] = [];
  if (history?.nextPageToken) jobs.push(() => get(`/api/moments?page=${encodeURIComponent(history.nextPageToken)}`));
  for (const { uid } of friends) {
    const id = encodeURIComponent(uid);
    jobs.push(() => get(`/api/moments?user=${id}`), () => get(`/api/moments/shared?user=${id}`), () => get(`/api/user?uid=${id}`));
  }
  // ponytail: views for the 20 newest own photos; older ones load when opened.
  for (const m of (history?.moments ?? []).filter((m: Json) => (m.user_uid ?? m.user) === me).slice(0, 20))
    jobs.push(() => get(`/api/moments/views?id=${encodeURIComponent(m.moment_uid ?? m.canonical_uid ?? m.id)}`));
  for (const c of (lists.get("/api/chat/conversations") ?? []) as Json[]) {
    const key: string = c.peer_uid ?? c.conversation_id;
    const query = [c.conversation_id && `conversation=${encodeURIComponent(c.conversation_id)}`, c.peer_uid && `peer=${encodeURIComponent(c.peer_uid)}`].filter(Boolean).join("&");
    jobs.push(async () => {
      if (started !== generation) return;
      const messages = await request(`/api/chat/messages?${query}`).catch(() => null);
      if (messages && started === generation) saveThread(key, messages);
    });
  }
  // Four at a time, so a tap still gets through.
  const worker = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) await job();
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
}
