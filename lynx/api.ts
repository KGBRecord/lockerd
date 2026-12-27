// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any; // server JSON, narrowed where it is used
type Result = { status: number; data: Json };

// The host page does the HTTP call, so cookies and file uploads stay in the browser.
export function call(name: "api" | "post" | "resetPhoto" | "avatar" | "confirm" | "listen" | "unlisten", data: unknown): Promise<Json> {
  "background only";
  return new Promise((done) => NativeModules.bridge.call(name, data, done));
}

export async function api(path: string, body?: unknown): Promise<Json> {
  "background only";
  const result = (await call("api", { path, body })) as Result;
  if (result.status >= 400) throw Object.assign(new Error(result.data?.error ?? `HTTP ${result.status}`), { status: result.status });
  return result.data;
}
